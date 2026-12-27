package uy.miga.professionals;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import uy.miga.users.ProfessionalIdentityService;
import uy.miga.users.ProfessionalIdentityService.Identity;
import uy.miga.users.Role;

import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.List;

@Service
@ConditionalOnProperty(prefix="app.professionals",name={"enabled","accreditation-enabled"},havingValue="true")
class ProfessionalBetaAdmissionService {
    record Created(long id,String token,OffsetDateTime expiresAt) {
        @Override public String toString() { return "CreatedBetaInvitation[redacted]"; }
    }
    record Item(long id,String status,OffsetDateTime createdAt,OffsetDateTime expiresAt) {}
    record Page(List<Item> invitations, Long nextCursor, boolean admissionEnabled) {}
    private record Invitation(long id,String status,String recipient,OffsetDateTime expiresAt) {}
    private final JdbcTemplate jdbc;
    private final ProfessionalIdentityService identities;
    private final ProfessionalAdminAccess admins;
    private final ProfessionalInvitationTokenCodec codec;
    private final Clock clock;
    private final boolean admissionEnabled;
    ProfessionalBetaAdmissionService(JdbcTemplate jdbc, ProfessionalIdentityService identities, ProfessionalAdminAccess admins,
                                     ProfessionalInvitationTokenCodec codec, Clock clock, @Value("${app.professionals.beta-admission-enabled:false}") boolean admissionEnabled) {
        this.jdbc=jdbc;this.identities=identities;this.admins=admins;this.codec=codec;this.clock=clock;this.admissionEnabled=admissionEnabled;
    }

    boolean admissionEnabled() { return admissionEnabled; }
    // Separate HMAC domain to prevent correlation with clinician-to-person invites.
    private String digest(String email) { return codec.betaRecipient(email); }
    private Identity admin(String email) {
        long id=identities.findId(email).orElseThrow(ProfessionalAccreditationService::unavailable);
        Identity who=identities.lockPair(id,id).stream().filter(i->i.id()==id&&i.email().equals(email)&&i.verified())
            .findFirst().orElseThrow(ProfessionalAccreditationService::unavailable);
        admins.require(who);return who;
    }

    @Transactional
    Created issue(String email,String recipient) {
        Identity admin=admin(email);
        if(recipient==null || recipient.length()>254 || !recipient.matches("[^\\s@]+@[^\\s@]+\\.[^\\s@]+")
            || recipient.equals(admin.email())) throw ProfessionalAccreditationService.unavailable();
        var now=OffsetDateTime.now(clock);
        String digest=digest(recipient);
        // Serialize across administrators for the same exact recipient; no lookup or disclosure of accounts.
        jdbc.query("select pg_advisory_xact_lock(?)",(rs,n)->0,codec.rateLock(digest));
        Long recent=jdbc.queryForObject("""
            select count(*) from professional_beta_invitations where issuer_id=? and created_at>?
            """,Long.class,admin.id(),now.minusDays(1));
        if(recent==null || recent>=50) throw ProfessionalAccreditationService.unavailable();
        jdbc.update("""
            update professional_beta_invitations set status='EXPIRED',closed_at=?
            where recipient_digest=? and status='OPEN' and expires_at<=?
            """, now,digest,now);
        if(Boolean.TRUE.equals(jdbc.queryForObject("""
            select exists(select 1 from professional_beta_invitations where recipient_digest=?
              and status in ('OPEN','CLAIMED','ACTIVATED'))
            """,Boolean.class,digest))) throw ProfessionalAccreditationService.unavailable();
        String token=codec.nonce(); // cryptographically random 32 bytes; returned once, never persisted
        var expires=now.plusDays(7);
        long id=jdbc.queryForObject("""
            insert into professional_beta_invitations(issuer_id,recipient_digest,token_hash,status,created_at,expires_at)
            values (?,?,?,'OPEN',?,?) returning id
            """,Long.class,admin.id(),digest,codec.hash(token),now,expires);
        return new Created(id,token,expires);
    }

    @Transactional
    Page list(String email,long after) {
        admin(email);
        if(after<0) throw ProfessionalAccreditationService.unavailable();
        var now=OffsetDateTime.now(clock);
        var rows=jdbc.query("""
            select id,status,created_at,expires_at from professional_beta_invitations
            where id>? order by id limit 21
            """,(rs,n)->new Item(rs.getLong(1),rs.getString(2).equals("OPEN")&&
                !rs.getObject(4,OffsetDateTime.class).isAfter(now)?"EXPIRED":rs.getString(2),
                rs.getObject(3,OffsetDateTime.class),rs.getObject(4,OffsetDateTime.class)),after);
        var page=List.copyOf(rows.subList(0,Math.min(20,rows.size())));
        return new Page(page,rows.size()>20?page.getLast().id():null,admissionEnabled);
    }

    @Transactional
    void revoke(String email,long id) {
        admin(email);
        if(jdbc.update("""
            update professional_beta_invitations set status='REVOKED',closed_at=? where id=? and status in ('OPEN','CLAIMED')
            """,OffsetDateTime.now(clock),id)!=1) throw ProfessionalAccreditationService.unavailable();
    }

    // Invoked inside accreditation transaction with applicant user already locked.
    void claim(Identity who,String token) {
        if(!admissionEnabled || who.role()!=Role.PATIENT || admins.allowed(who) || token==null || !token.matches("[A-Za-z0-9_-]{43}"))
            throw ProfessionalAccreditationService.unavailable();
        Invitation item=jdbc.query("""
            select id,status,recipient_digest,expires_at from professional_beta_invitations where token_hash=? for update
            """,(rs,n)->new Invitation(rs.getLong(1),rs.getString(2),rs.getString(3),rs.getObject(4,OffsetDateTime.class)),
            codec.hash(token)).stream().findFirst().orElseThrow(ProfessionalAccreditationService::unavailable);
        var now=OffsetDateTime.now(clock);
        if(!item.status().equals("OPEN") || !item.expiresAt().isAfter(now) || !codec.matches(item.recipient(),digest(who.email())))
            throw ProfessionalAccreditationService.unavailable();
        if(jdbc.update("""
            update professional_beta_invitations set status='CLAIMED',claimant_id=?,claimed_at=? where id=? and status='OPEN'
            """,who.id(),now,item.id())!=1) throw ProfessionalAccreditationService.unavailable();
    }

    // Idempotent repeat of the same pending request may omit the original token.
    boolean claimed(Identity who) {
        if(!admissionEnabled) return false;
        return !jdbc.query("""
            select id from professional_beta_invitations where claimant_id=? and recipient_digest=? and status='CLAIMED' for update
            """,(rs,n)->rs.getLong(1),who.id(),digest(who.email())).isEmpty();
    }
    void activate(Identity who) {
        if(!admissionEnabled) throw ProfessionalAccreditationService.unavailable();
        if(jdbc.update("""
            update professional_beta_invitations set status='ACTIVATED',closed_at=?
            where claimant_id=? and recipient_digest=? and status='CLAIMED'
            """,OffsetDateTime.now(clock),who.id(),digest(who.email()))!=1) throw ProfessionalAccreditationService.unavailable();
    }
    void cancelClaim(long user) {
        jdbc.update("update professional_beta_invitations set status='REVOKED',closed_at=? where claimant_id=? and status='CLAIMED'",OffsetDateTime.now(clock),user);
    }
    void deny(long user) {
        jdbc.update("update professional_beta_invitations set status='DENIED',closed_at=? where claimant_id=? and status='CLAIMED'",OffsetDateTime.now(clock),user);
    }
}
