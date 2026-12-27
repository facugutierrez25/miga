package uy.miga.professionals;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import uy.miga.users.ProfessionalIdentityService;
import uy.miga.users.ProfessionalInvitationDelivery;
import uy.miga.users.ProfessionalInvitationOutbox;
import uy.miga.users.Role;
import uy.miga.users.UserDeletionRequested;

import java.time.Clock;
import java.time.OffsetDateTime;

/** Revisión de la intención antes de construir el bearer, y purga aunque el flag esté apagado. */
@Service
class ProfessionalInvitationDeliveryService implements ProfessionalInvitationDelivery {
    private final JdbcTemplate jdbc;
    private final ProfessionalIdentityService identities;
    private final ProfessionalInvitationTokenCodec codec;
    private final ProfessionalInvitationOutbox outbox;
    private final Clock clock;
    private final boolean enabled;

    ProfessionalInvitationDeliveryService(JdbcTemplate jdbc, ProfessionalIdentityService identities,
            ProfessionalInvitationTokenCodec codec, ProfessionalInvitationOutbox outbox, Clock clock,
            @Value("${app.professionals.enabled:false}") boolean enabled) {
        this.jdbc = jdbc;
        this.identities = identities;
        this.codec = codec;
        this.outbox = outbox;
        this.clock = clock;
        this.enabled = enabled;
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public String tokenForJob(long professionalId, long invitationId, String recipient) {
        if (!enabled) return null;
        // Usuario -> perfil -> invitación, igual que las operaciones interactivas.
        if (identities.lockPair(professionalId, professionalId).stream()
                .noneMatch(i -> i.verified() && i.role() == Role.NUTRITIONIST)) return null;
        if (jdbc.query("""
            select 1 from professional_profiles where user_id = ? and status = 'VERIFIED'
              and verified_at is not null for update
            """, (rs, n) -> rs.getInt(1), professionalId).isEmpty()) return null;
        return jdbc.query("""
            select recipient_digest, nonce, token_hash from professional_invitations
            where id = ? and professional_id = ? and status = 'PENDING' and expires_at > ? for update
            """, (rs, n) -> {
            if (!codec.matches(rs.getString(1), codec.recipient(recipient))) return null;
            String token = codec.token(rs.getString(2));
            return codec.matches(rs.getString(3), codec.hash(token)) ? token : null;
        }, invitationId, professionalId, OffsetDateTime.now(clock)).stream().filter(java.util.Objects::nonNull)
            .findFirst().orElse(null);
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public void purge() {
        OffsetDateTime now = OffsetDateTime.now(clock);
        // Lotes acotados para no monopolizar el worker. La invitación vencida no
        // funciona aunque todavía no haya sido marcada/purgada.
        var expired = jdbc.query("""
            update professional_invitations set status = 'EXPIRED'
            where id in (select id from professional_invitations where status = 'PENDING'
              and expires_at <= ? order by id limit 500 for update skip locked) returning id
            """, (rs, n) -> rs.getLong(1), now);
        expired.forEach(outbox::cancel);
        // Quitar digest/nonce/token al vencer, incluidos los aceptados que conservan
        // un consentimiento activo. El destinatario ya no es necesario para el vínculo.
        jdbc.update("""
            update professional_invitations set recipient_digest = null, recipient_rate_digest = null,
              nonce = null, token_hash = null
            where id in (select id from professional_invitations where status <> 'PENDING'
              and expires_at <= ? and token_hash is not null order by id limit 500 for update skip locked)
            """, now);
        jdbc.update("""
            delete from professional_invitations where id in (
              select id from professional_invitations where status in ('EXPIRED','CANCELLED','DECLINED')
              and expires_at < ? order by id limit 500 for update skip locked)
            """, now.minusDays(7));
        // Retención mínima del consentimiento revocado (sin contenido sanitario).
        // Eliminamos su invitación, que borra el consentimiento en cascada.
        jdbc.update("""
            delete from professional_invitations where id in (
              select i.id from professional_invitations i join professional_consents c on c.invitation_id = i.id
              where c.revoked_at < ? order by i.id limit 500 for update of i skip locked)
            """, now.minusDays(30));
    }

    @EventListener
    @Transactional(propagation = Propagation.MANDATORY)
    public void deleteRecipient(UserDeletionRequested event) {
        // Borra intenciones pendientes dirigidas a la cuenta y vínculos/metadata
        // asociados. El borrado normal ya posee el lock de usuario.
        identities.lockPair(event.userId(), event.userId()).stream().findFirst().ifPresent(identity -> {
            String email = identity.email();
            jdbc.query("select pg_advisory_xact_lock(?)", rs -> { return null; }, codec.rateLock(codec.rateRecipient(email)));
            // Invitación -> outbox: mismo orden que aceptación/cancelación.
            jdbc.update("delete from professional_invitations where recipient_digest = ? or recipient_user_id = ?",
                codec.recipient(email), identity.id());
            outbox.deleteRecipient(email);
        });
    }
}
