package uy.miga.professionals;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import uy.miga.users.ProfessionalIdentityService;
import uy.miga.users.ProfessionalIdentityService.Identity;
import uy.miga.users.Role;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;

// Base privada y autorizaciones. Lecturas detrás del flag; no hay envío ni alta pública.
@Service
@ConditionalOnProperty(name = "app.professionals.enabled", havingValue = "true")
class ProfessionalAccessService {
    static final String CONSENT_VERSION = "miga-professional-v2";
    private static final SecureRandom RANDOM = new SecureRandom();
    private final JdbcTemplate jdbc;
    private final ProfessionalIdentityService identities;
    private final Clock clock;
    private final byte[] key;

    ProfessionalAccessService(JdbcTemplate jdbc, ProfessionalIdentityService identities, Clock clock,
                              @Value("${jwt.secret}") String key) {
        this.jdbc = jdbc;
        this.identities = identities;
        this.clock = clock;
        this.key = key.getBytes(StandardCharsets.UTF_8);
    }

    // Scope elegido por el paciente, no por el emisor. No incorpora datos anteriores.
    record Choices(boolean proposePlan, boolean weekSummary, boolean currentPlan, boolean mealRecords) {
        // Las opciones nuevas no se asumen por permisos anteriores.
        Choices(boolean proposePlan, boolean weekSummary) { this(proposePlan, weekSummary, false, false); }
    }
    record PatientLink(long consentId, long patientId, String firstName, Choices choices, LocalDate recordsFrom) {}
    record PatientPage(List<PatientLink> patients, Long nextCursor) {}
    record IssuedInvitation(long id, String token) {
        @Override public String toString() { return "IssuedInvitation[id=" + id + ", token=redacted]"; }
    }
    private record Invitation(long id, long professionalId, String recipientDigest, String status,
                              OffsetDateTime expiresAt) {}
    private record Consent(long id, long invitationId, long professionalId, long patientId, String version,
                           Choices choices, LocalDate summaryFrom, OffsetDateTime revokedAt) {}

    @Transactional
    IssuedInvitation issue(String authenticatedEmail, String recipientEmail) {
        long actor = actorId(authenticatedEmail);
        Identity professional = identity(identities.lockPair(actor, actor), actor, authenticatedEmail);
        requireProfessional(professional);
        // La identidad actual de Miga distingue mayúsculas/minúsculas: no fusionar cuentas.
        if (recipientEmail == null || recipientEmail.length() > 254 ||
            !recipientEmail.matches("[^\\s@]+@[^\\s@]+\\.[^\\s@]+") ||
            recipientEmail.equals(professional.email())) throw invalid();
        String recipient = recipientDigest(recipientEmail);
        OffsetDateTime now = OffsetDateTime.now(clock);
        jdbc.update("""
            update professional_invitations set status = 'EXPIRED'
            where professional_id = ? and recipient_digest = ? and status = 'PENDING' and expires_at <= ?
            """, actor, recipient, now);
        // Límite duradero, serializado por emisor. Reenvío de invitaciones queda para otra revisión.
        if (Boolean.TRUE.equals(jdbc.queryForObject("""
            select exists(select 1 from professional_invitations where professional_id = ?
              and recipient_digest = ? and (status = 'PENDING' or created_at > ?))
            """, Boolean.class, actor, recipient, now.minusMinutes(2)))) throw conflict();
        Long count = jdbc.queryForObject("""
            select count(*) from professional_invitations where professional_id = ? and created_at > ?
            """, Long.class, actor, now.minusDays(1));
        if (count == null || count >= 10) throw conflict();
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        long id = jdbc.queryForObject("""
            insert into professional_invitations(professional_id, recipient_digest, token_hash, status, created_at, expires_at)
            values (?, ?, ?, 'PENDING', ?, ?) returning id
            """, Long.class, actor, recipient, hash(token), now, now.plusHours(48));
        return new IssuedInvitation(id, token);
    }

    @Transactional
    long accept(String authenticatedEmail, String token, String version, Choices choices) {
        if (!CONSENT_VERSION.equals(version) || choices == null) throw invalid();
        Invitation preliminary = lookupInvitation(token, false);
        long patientId = actorId(authenticatedEmail);
        List<Identity> locked = identities.lockPair(preliminary.professionalId(), patientId);
        Identity patient = identity(locked, patientId, authenticatedEmail);
        Identity professional = identity(locked, preliminary.professionalId(), null);
        requirePatient(patient);
        requireProfessional(professional);
        Invitation invitation = lookupInvitation(token, true);
        // Nunca aceptar cuenta ajena ni confiar en ids de la petición.
        if (invitation.professionalId() != professional.id() || professional.id() == patient.id() ||
            !patientTarget(invitation, patient)) throw invalid();
        if ("ACCEPTED".equals(invitation.status())) {
            Consent prior = findByInvitation(invitation.id());
            // Repetición idéntica devuelve el mismo id, jamás crea/reactiva otro vínculo.
            if (prior.patientId() == patientId && prior.revokedAt() == null &&
                prior.version().equals(version) && prior.choices().equals(choices)) return prior.id();
            throw invalid();
        }
        if (!"PENDING".equals(invitation.status()) || !invitation.expiresAt().isAfter(OffsetDateTime.now(clock))) throw invalid();
        if (activeConsent(professional.id(), patientId)) throw conflict();
        OffsetDateTime acceptedAt = OffsetDateTime.now(clock);
        LocalDate summaryFrom = acceptedAt.atZoneSameInstant(clock.getZone()).toLocalDate().plusDays(1);
        long id = jdbc.queryForObject("""
            insert into professional_consents(invitation_id, professional_id, patient_id, consent_version,
              can_propose_plan, can_share_summary, can_view_plan, can_view_meal_records, accepted_at, summary_from)
            values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) returning id
            """, Long.class, invitation.id(), professional.id(), patientId, version, choices.proposePlan(),
            choices.weekSummary(), choices.currentPlan(), choices.mealRecords(), acceptedAt, summaryFrom);
        jdbc.update("update professional_invitations set status = 'ACCEPTED' where id = ?", invitation.id());
        return id;
    }

    @Transactional
    void decline(String authenticatedEmail, String token) {
        Invitation preliminary = lookupInvitation(token, false);
        long patientId = actorId(authenticatedEmail);
        List<Identity> locked = identities.lockPair(preliminary.professionalId(), patientId);
        Identity patient = identity(locked, patientId, authenticatedEmail);
        requirePatient(patient);
        Invitation invite = lookupInvitation(token, true);
        if (!patientTarget(invite, patient) || !"PENDING".equals(invite.status()) ||
            !invite.expiresAt().isAfter(OffsetDateTime.now(clock))) throw invalid();
        jdbc.update("update professional_invitations set status = 'DECLINED' where id = ?", invite.id());
    }

    @Transactional
    void cancel(String authenticatedEmail, long invitationId) {
        long actor = actorId(authenticatedEmail);
        Identity professional = identity(identities.lockPair(actor, actor), actor, authenticatedEmail);
        requireProfessional(professional);
        if (jdbc.update("""
            update professional_invitations set status = 'CANCELLED'
            where id = ? and professional_id = ? and status = 'PENDING'
            """, invitationId, actor) != 1) throw invalid();
    }

    @Transactional
    void revoke(String authenticatedEmail, long consentId) {
        Consent preliminary = findConsent(consentId, false);
        long actor = actorId(authenticatedEmail);
        if (actor != preliminary.patientId() && actor != preliminary.professionalId()) throw invalid();
        List<Identity> locked = identities.lockPair(preliminary.professionalId(), preliminary.patientId());
        identity(locked, actor, authenticatedEmail);
        Consent consent = findConsent(consentId, true);
        // Permitir retirar consentimiento igualmente si el profesional fue suspendido.
        if (consent.revokedAt() == null) {
            jdbc.update("""
                update professional_consents set revoked_at = greatest(accepted_at, ?)
                where id = ? and revoked_at is null
                """, OffsetDateTime.now(clock), consentId);
        }
    }

    // Estas comprobaciones solamente son válidas dentro de la transacción del caso de uso futuro.
    // No crear un controlador que compruebe permisos y después haga una segunda consulta sin locks.
    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.MANDATORY)
    void requireProposal(String authenticatedEmail, long patientId, long consentId) {
        if (!requireActive(authenticatedEmail, patientId, consentId).choices().proposePlan()) throw invalid();
    }
    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.MANDATORY)
    void requireSummary(String authenticatedEmail, long patientId, long consentId, LocalDate from, LocalDate to) {
        Consent consent = requireActive(authenticatedEmail, patientId, consentId);
        if (!consent.choices().weekSummary()) throw invalid();
        requireAllowedRange(consent, from, to);
    }

    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.MANDATORY)
    void requireCurrentPlan(String email, long patientId, long consentId) {
        if (!requireActive(email, patientId, consentId).choices().currentPlan()) throw invalid();
    }

    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.MANDATORY)
    void requireMealRecords(String email, long patientId, long consentId, LocalDate from, LocalDate to) {
        Consent consent = requireActive(email, patientId, consentId);
        if (!consent.choices().mealRecords()) throw invalid();
        requireAllowedRange(consent, from, to);
    }

    private void requireAllowedRange(Consent consent, LocalDate from, LocalDate to) {
        if (from == null || to == null || from.isBefore(consent.summaryFrom()) ||
            to.isBefore(from) || to.isAfter(LocalDate.now(clock)) ||
            java.time.temporal.ChronoUnit.DAYS.between(from, to) > 6) throw invalid();
    }

    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.MANDATORY)
    PatientLink requireLink(String email, long patientId, long consentId) {
        Consent consent = requireActive(email, patientId, consentId);
        var patient = identities.minimumPatientNames(List.of(patientId)).get(patientId);
        if (patient == null) throw invalid();
        return new PatientLink(consent.id(), patientId, patient.firstName(), consent.choices(), consent.summaryFrom());
    }

    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.MANDATORY)
    PatientPage listLinks(String email, long after, int limit) {
        if (after < 0 || limit < 1 || limit > 50) throw invalid();
        long actor = actorId(email);
        // Lock del emisor para serializar revocación/aceptación. No tomar usuarios
        // pacientes después (rompería el orden de locks); solo proyección mínima.
        requireProfessional(identity(identities.lockPair(actor, actor), actor, email));
        // La página se limita antes de leer nombres. El cursor avanza incluso si un
        // paciente perdió su rol/verificación, sin revelar qué vínculo se filtró.
        List<Consent> rows = jdbc.query("""
            select id, invitation_id, professional_id, patient_id, consent_version,
                   can_propose_plan, can_share_summary, can_view_plan, can_view_meal_records, summary_from, revoked_at
            from professional_consents where professional_id = ? and revoked_at is null and id > ?
            order by id limit ?
            """, (rs, n) -> new Consent(rs.getLong(1), rs.getLong(2), rs.getLong(3), rs.getLong(4), rs.getString(5),
                new Choices(rs.getBoolean(6), rs.getBoolean(7), rs.getBoolean(8), rs.getBoolean(9)),
                rs.getObject(10, LocalDate.class), rs.getObject(11, OffsetDateTime.class)), actor, after, limit + 1);
        boolean more = rows.size() > limit;
        List<Consent> page = rows.subList(0, Math.min(limit, rows.size()));
        var names = identities.minimumPatientNames(page.stream().map(Consent::patientId).toList());
        List<PatientLink> links = page.stream().filter(c -> names.containsKey(c.patientId()))
            .map(c -> new PatientLink(c.id(), c.patientId(), names.get(c.patientId()).firstName(),
                c.choices(), c.summaryFrom())).toList();
        return new PatientPage(links, more ? page.getLast().id() : null);
    }

    private Consent requireActive(String email, long patientId, long consentId) {
        long actor = actorId(email);
        List<Identity> locked = identities.lockPair(actor, patientId);
        requireProfessional(identity(locked, actor, email));
        requirePatient(identity(locked, patientId, null));
        Consent consent = jdbc.query("""
            select id, invitation_id, professional_id, patient_id, consent_version,
                   can_propose_plan, can_share_summary, can_view_plan, can_view_meal_records, summary_from, revoked_at from professional_consents
            where id = ? and professional_id = ? and patient_id = ? and revoked_at is null for update
            """, (rs, n) -> new Consent(rs.getLong(1), rs.getLong(2), rs.getLong(3), rs.getLong(4), rs.getString(5),
                new Choices(rs.getBoolean(6), rs.getBoolean(7), rs.getBoolean(8), rs.getBoolean(9)), rs.getObject(10, LocalDate.class),
                rs.getObject(11, OffsetDateTime.class)), consentId, actor, patientId).stream().findFirst()
            .orElseThrow(ProfessionalAccessService::invalid);
        return consent;
    }

    private long actorId(String email) {
        if (email == null) throw invalid();
        return identities.findId(email).orElseThrow(ProfessionalAccessService::invalid);
    }
    private static Identity identity(List<Identity> locked, long id, String email) {
        return locked.stream().filter(i -> i.id() == id && i.verified() &&
            (email == null || i.email().equals(email))).findFirst().orElseThrow(ProfessionalAccessService::invalid);
    }
    private void requireProfessional(Identity identity) {
        // También bloquea la fila del perfil hasta completar la operación. Una futura
        // verificación o suspensión debe respetar el mismo orden usuario -> perfil.
        if (identity.role() != Role.NUTRITIONIST || jdbc.query("""
            select 1 from professional_profiles where user_id = ? and status = 'VERIFIED'
              and verified_at is not null for update
            """, (rs, n) -> rs.getInt(1), identity.id()).isEmpty()) throw invalid();
    }
    private static void requirePatient(Identity identity) {
        if (identity.role() != Role.PATIENT) throw invalid();
    }
    private boolean patientTarget(Invitation invite, Identity patient) {
        return MessageDigest.isEqual(invite.recipientDigest().getBytes(StandardCharsets.US_ASCII),
            recipientDigest(patient.email()).getBytes(StandardCharsets.US_ASCII));
    }
    private boolean activeConsent(long professionalId, long patientId) {
        return Boolean.TRUE.equals(jdbc.queryForObject("""
            select exists(select 1 from professional_consents where professional_id = ? and patient_id = ? and revoked_at is null)
            """, Boolean.class, professionalId, patientId));
    }
    private Invitation lookupInvitation(String token, boolean lock) {
        if (token == null || !token.matches("[A-Za-z0-9_-]{43}")) throw invalid();
        return jdbc.query("""
            select id, professional_id, recipient_digest, status, expires_at from professional_invitations
            where token_hash = ?
            """ + (lock ? " for update" : ""),
            (rs, n) -> new Invitation(rs.getLong(1), rs.getLong(2), rs.getString(3), rs.getString(4),
                rs.getObject(5, OffsetDateTime.class)), hash(token)).stream().findFirst()
            .orElseThrow(ProfessionalAccessService::invalid);
    }
    private Consent findConsent(long id, boolean lock) {
        return queryConsent("id", id, lock);
    }
    private Consent findByInvitation(long id) {
        return queryConsent("invitation_id", id, true);
    }
    private Consent queryConsent(String column, long id, boolean lock) {
        // column solo recibe constantes internas, nunca inputs.
        return jdbc.query("""
            select id, invitation_id, professional_id, patient_id, consent_version,
                   can_propose_plan, can_share_summary, can_view_plan, can_view_meal_records, summary_from, revoked_at from professional_consents
            where
            """ + " " + column + " = ?" + (lock ? " for update" : ""),
            (rs, n) -> new Consent(rs.getLong(1), rs.getLong(2), rs.getLong(3), rs.getLong(4), rs.getString(5),
                new Choices(rs.getBoolean(6), rs.getBoolean(7), rs.getBoolean(8), rs.getBoolean(9)), rs.getObject(10, LocalDate.class),
                rs.getObject(11, OffsetDateTime.class)), id).stream().findFirst()
            .orElseThrow(ProfessionalAccessService::invalid);
    }
    private String recipientDigest(String email) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key, "HmacSHA256"));
            return HexFormat.of().formatHex(mac.doFinal(("miga/professional-invitation-recipient/v1:" + email)
                .getBytes(StandardCharsets.UTF_8)));
        } catch (GeneralSecurityException e) { throw new IllegalStateException("No se pudo proteger el destinatario", e); }
    }
    private static String hash(String token) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.US_ASCII)));
        } catch (GeneralSecurityException e) { throw new IllegalStateException("No se pudo proteger el token", e); }
    }
    private static ResponseStatusException invalid() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "No se encontró el vínculo o la invitación.");
    }
    private static ResponseStatusException conflict() {
        return new ResponseStatusException(HttpStatus.CONFLICT, "No se pudo completar la operación.");
    }
}
