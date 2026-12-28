package uy.miga.professionals;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import uy.miga.users.ProfessionalIdentityService;
import uy.miga.users.ProfessionalIdentityService.Identity;
import uy.miga.users.ProfessionalInvitationOutbox;
import uy.miga.users.Role;

import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Locale;
import java.util.Objects;

@Service
@ConditionalOnProperty(prefix = "app.professionals", name = {"enabled", "accreditation-enabled"}, havingValue = "true")
class ProfessionalAccreditationService {
    enum Status { NONE, PENDING, APPROVED, DENIED, SUSPENDED, CANCELLED, ADMIN }
    enum Action { APPROVE, DENY, SUSPEND }
    enum Reason { MSP_NOT_CONFIRMED, IDENTITY_NOT_CONFIRMED, ACCOUNT_CONFLICT, ACCESS_REVIEW }
    record Own(Status status, String legalName, String registrationNumber, Long revision, ProfessionalTrialService.Membership membership, boolean admissionEnabled, boolean internalPreview) {
        @Override public String toString() { return "OwnAccreditation[redacted]"; }
    }
    record Review(long subjectId, String legalName, String registrationNumber, String email,
                  Status status, long revision, OffsetDateTime submittedAt, OffsetDateTime reviewedAt) {
        @Override public String toString() { return "AccreditationReview[redacted]"; }
    }
    record Page(List<Review> requests, Long nextCursor) {}
    private record Request(long id, String legalName, String registration, Status status, long revision, OffsetDateTime reviewedAt) {
        @Override public String toString() { return "AccreditationRequest[redacted]"; }
    }

    private final JdbcTemplate jdbc;
    private final ProfessionalIdentityService identities;
    private final ProfessionalInvitationOutbox outbox;
    private final Clock clock;
    private final ProfessionalAdminAccess admins;
    private final ProfessionalBetaAdmissionService beta;
    private final String internalPreviewAccount;
    ProfessionalAccreditationService(JdbcTemplate jdbc, ProfessionalIdentityService identities,
            ProfessionalInvitationOutbox outbox, Clock clock, ProfessionalAdminAccess admins, ProfessionalBetaAdmissionService beta,
            @Value("${app.professionals.internal-preview-account:}") String internalPreviewAccount) {
        this.jdbc = jdbc; this.identities = identities; this.outbox = outbox; this.clock = clock; this.admins=admins; this.beta=beta; this.internalPreviewAccount=internalPreviewAccount;
    }

    @Transactional
    Own own(String email) {
        Identity actor = actor(email);
        if (admins.allowed(actor)) return new Own(Status.ADMIN, null, null, null, ProfessionalTrialService.Membership.FREE, beta.admissionEnabled(), false);
        Request req = find(actor.id());
        if (req == null) {
            if (actor.role() != Role.PATIENT) throw unavailable();
            return new Own(Status.NONE, null, null, null, ProfessionalTrialService.Membership.FREE, beta.admissionEnabled(),
                internalPreviewAllowed(actor, internalPreviewAccount) && !profileExists(actor.id()));
        }
        if (req.status() == Status.APPROVED && (actor.role() != Role.NUTRITIONIST ||
                !profileVerified(actor.id()))) throw unavailable();
        var membership = req.status()==Status.APPROVED
            ? jdbc.query("select grant_kind from professional_trials where professional_id=?",
                (rs,n)->"BETA_INDEFINITE".equals(rs.getString(1)) ? ProfessionalTrialService.Membership.PRO_BETA :
                    ProfessionalTrialService.Membership.PRO_TRIAL, actor.id()).stream().findFirst()
                    .orElseThrow(ProfessionalAccreditationService::unavailable)
            : ProfessionalTrialService.Membership.FREE;
        return new Own(req.status(), req.status()==Status.CANCELLED ? null : req.legalName(), req.status()==Status.CANCELLED ? null : req.registration(), req.revision(), membership, beta.admissionEnabled(), false);
    }

    /** Permiso exclusivamente visual; no se utiliza en ninguna operación clínica ni administrativa. */
    static boolean internalPreviewAllowed(Identity actor, String configuredAccount) {
        return actor.verified() && actor.role() == Role.PATIENT && actor.id() > 0
            && actor.email() != null && !actor.email().isBlank()
            && (actor.id() + ":" + actor.email()).equals(configuredAccount);
    }

    @Transactional
    Own submit(String email, String legalName, String registration, String invitationToken) {
        Identity actor = actor(email);
        if (actor.role() != Role.PATIENT || admins.allowed(actor)) throw unavailable();
        String name = normalizeName(legalName);
        String number = normalizeNumber(registration);
        Request existing = find(actor.id());
        var now = OffsetDateTime.now(clock);
        long revision;
        if (existing == null) {
            // No reutilizar perfiles legados o suspendidos: revisión cerrada.
            if (profileExists(actor.id())) throw unavailable();
            beta.claim(actor, invitationToken);
            revision = 1;
            jdbc.update("""
                insert into professional_accreditations(user_id,legal_name,registration_number,status,revision,submitted_at)
                values (?,?,?,'PENDING',?,?)
                """, actor.id(), name, number, revision, now);
        } else if (existing.status() == Status.PENDING && existing.legalName().equals(name) && existing.registration().equals(number)) {
            if (!beta.claimed(actor)) throw unavailable();
            return new Own(Status.PENDING, name, number, existing.revision(), ProfessionalTrialService.Membership.FREE, beta.admissionEnabled(), false);
        } else if ((existing.status() == Status.DENIED && !existing.reviewedAt().plusHours(24).isAfter(now)) || existing.status() == Status.CANCELLED) {
            beta.claim(actor, invitationToken);
            revision = existing.revision() + 1;
            jdbc.update("""
                update professional_accreditations set legal_name=?,registration_number=?,status='PENDING',
                  revision=?,submitted_at=?,reviewed_at=null where user_id=?
                """, name, number, revision, now, actor.id());
        } else throw unavailable();
        event(actor.id(), actor.id(), revision, "REQUEST", null, false, false, now);
        return new Own(Status.PENDING, name, number, revision, ProfessionalTrialService.Membership.FREE, beta.admissionEnabled(), false);
    }

    @Transactional
    Own cancelOwn(String email) {
        Identity actor=actor(email);
        if(actor.role()!=Role.PATIENT || admins.allowed(actor)) throw unavailable();
        Request req=find(actor.id());
        if(req==null || req.status()!=Status.PENDING) throw unavailable();
        beta.cancelClaim(actor.id());
        var now=OffsetDateTime.now(clock);
        // Retain revision to prevent stale admin decisions against a later
        // request. Clear submitted identity from the withdrawn row.
        changeRequest(req,Status.CANCELLED,now);
        jdbc.update("update professional_accreditations set legal_name='Retirada',registration_number='WITHDRAWN' where user_id=?",actor.id());
        event(actor.id(),actor.id(),req.revision()+1,"CANCEL",null,false,false,now);
        return new Own(Status.CANCELLED,null,null,req.revision()+1,ProfessionalTrialService.Membership.FREE,beta.admissionEnabled(), false);
    }

    @Transactional
    Page list(String email, long after) {
        Identity admin = actor(email);
        admins.require(admin);
        if (after < 0) throw unavailable();
        // Sólo metadatos de acreditación: no planes, registros, ni datos de pacientes.
        List<Review> rows = jdbc.query("""
            select a.user_id,a.legal_name,a.registration_number,u.email,a.status,a.revision,a.submitted_at,a.reviewed_at
            from professional_accreditations a join users u on u.id=a.user_id
            where a.user_id>? and a.status<>'CANCELLED' order by a.user_id limit 21
            """, (rs,n) -> new Review(rs.getLong(1),rs.getString(2),rs.getString(3),rs.getString(4),
                Status.valueOf(rs.getString(5)),rs.getLong(6),rs.getObject(7,OffsetDateTime.class),
                rs.getObject(8,OffsetDateTime.class)), after);
        var page = List.copyOf(rows.subList(0, Math.min(20, rows.size())));
        return new Page(page, rows.size() > 20 ? page.getLast().subjectId() : null);
    }

    @Transactional
    void review(String email, long subjectId, long revision, Action action, Reason reason,
                boolean mspChecked, boolean holderChecked) {
        long adminId = identities.findId(email).orElseThrow(ProfessionalAccreditationService::unavailable);
        if (adminId == subjectId || subjectId <= 0 || revision <= 0 || action == null) throw unavailable();
        var pair = identities.lockPair(adminId, subjectId);
        admins.require(identity(pair, adminId, email));
        Identity target = identity(pair, subjectId, null);
        Request req = find(subjectId);
        if (req == null || req.revision() != revision) throw unavailable();
        var now = OffsetDateTime.now(clock);
        Status next;
        switch (action) {
            case APPROVE -> {
                if (req.status() != Status.PENDING || target.role() != Role.PATIENT ||
                    !mspChecked || !holderChecked || reason != null || profileExists(subjectId) || admins.allowed(target)) throw unavailable();
                // El rol de paciente es necesario para consultar/revocar sus vínculos.
                // No cambiarlo si aún comparte datos con otro profesional.
                if (Boolean.TRUE.equals(jdbc.queryForObject("""
                    select exists(select 1 from professional_consents where patient_id=? and revoked_at is null)
                    """, Boolean.class, subjectId))) throw unavailable();
                // Índice parcial único serializa aprobaciones del mismo registro.
                beta.activate(target);
                next = Status.APPROVED;
                changeRequest(req, next, now);
                jdbc.update("insert into professional_profiles(user_id,status,verified_at) values (?,'VERIFIED',?)", subjectId, now);
                if (!identities.changeProfessionalRole(subjectId, Role.PATIENT, Role.NUTRITIONIST)) throw unavailable();
            }
            case DENY -> {
                if (req.status() != Status.PENDING || target.role() != Role.PATIENT ||
                    reason == null || reason == Reason.ACCESS_REVIEW || mspChecked || holderChecked) throw unavailable();
                beta.deny(subjectId);
                next = Status.DENIED;
                changeRequest(req, next, now);
            }
            case SUSPEND -> {
                if (req.status() != Status.APPROVED || target.role() != Role.NUTRITIONIST ||
                    reason != Reason.ACCESS_REVIEW || mspChecked || holderChecked || !profileVerified(subjectId)) throw unavailable();
                next = Status.SUSPENDED;
                changeRequest(req, next, now);
                jdbc.update("update professional_profiles set status='SUSPENDED' where user_id=?", subjectId);
                if (!identities.changeProfessionalRole(subjectId, Role.NUTRITIONIST, Role.PATIENT)) throw unavailable();
                // El consentimiento previo queda revocable por el paciente y no se
                // reactiva. La suspensión es terminal desde esta herramienta.
                var cancelled = jdbc.query("""
                    update professional_invitations set status='CANCELLED'
                    where professional_id=? and status='PENDING' returning id
                    """, (rs,n) -> rs.getLong(1), subjectId);
                cancelled.forEach(outbox::cancel);
            }
            default -> throw unavailable();
        }
        event(subjectId, adminId, revision + 1, action.name(), reason, mspChecked, holderChecked, now);
    }

    private void changeRequest(Request req, Status next, OffsetDateTime now) {
        try {
            if (jdbc.update("""
                update professional_accreditations set status=?,revision=revision+1,reviewed_at=?
                where user_id=? and revision=?
                """, next.name(), now, req.id(), req.revision()) != 1) throw unavailable();
        } catch (DataIntegrityViolationException conflict) {
            // El índice parcial impide duplicar registro. Toda la transacción revierte.
            throw unavailable();
        }
    }
    private void event(long subject, long actor, long revision, String action, Reason reason,
                       boolean mspChecked, boolean holderChecked, OffsetDateTime now) {
        jdbc.update("""
            insert into professional_accreditation_events(subject_id,actor_id,revision,action,occurred_at,reason,msp_checked,holder_checked)
            values (?,?,?,?,?,?,?,?)
            """, subject, actor, revision, action, now, reason == null ? null : reason.name(), mspChecked, holderChecked);
    }
    private Request find(long id) {
        return jdbc.query("""
            select user_id,legal_name,registration_number,status,revision,reviewed_at
            from professional_accreditations where user_id=? for update
            """, (rs,n) -> new Request(rs.getLong(1),rs.getString(2),rs.getString(3),Status.valueOf(rs.getString(4)),
                rs.getLong(5),rs.getObject(6,OffsetDateTime.class)), id).stream().findFirst().orElse(null);
    }
    private boolean profileExists(long id) {
        return !jdbc.query("select 1 from professional_profiles where user_id=? for update", (rs,n)->rs.getInt(1),id).isEmpty();
    }
    private boolean profileVerified(long id) {
        return !jdbc.query("""
            select 1 from professional_profiles where user_id=? and status='VERIFIED' and verified_at is not null for update
            """,(rs,n)->rs.getInt(1),id).isEmpty();
    }
    private Identity actor(String email) {
        if (email == null) throw unavailable();
        long id = identities.findId(email).orElseThrow(ProfessionalAccreditationService::unavailable);
        return identity(identities.lockPair(id,id),id,email);
    }
    private static Identity identity(List<Identity> locked,long id,String email) {
        return locked.stream().filter(i->i.id()==id && i.verified() && (email==null || Objects.equals(i.email(),email)))
            .findFirst().orElseThrow(ProfessionalAccreditationService::unavailable);
    }
    private static String normalizeName(String value) {
        if (value == null || value.length()>160 || value.codePoints().anyMatch(Character::isISOControl)) throw unavailable();
        String name = value.strip().replaceAll(" +", " ");
        if (name.length()<3 || !name.contains(" ") || !name.matches("[\\p{L}\\p{M} .’'\\-]+")) throw unavailable();
        return name;
    }
    private static String normalizeNumber(String value) {
        if (value==null || value.length()>32 || !value.matches("[A-Za-z0-9 /-]+")) throw unavailable();
        String number=value.toUpperCase(Locale.ROOT).replaceAll("[ /-]","");
        if (!number.matches("[A-Z0-9]{1,32}") || !number.matches(".*[0-9].*")) throw unavailable();
        return number;
    }
    static ResponseStatusException unavailable() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Solicitud profesional no disponible.");
    }
}
