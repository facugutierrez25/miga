package uy.miga.professionals;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import uy.miga.users.ProfessionalIdentityService;
import uy.miga.users.Role;

import java.time.Clock;
import java.time.OffsetDateTime;

/** Estado de cuenta del propio profesional. No otorga ni revoca permisos clínicos. */
@Service
@ConditionalOnProperty(name = "app.professionals.enabled", havingValue = "true")
class ProfessionalTrialService {
    enum State { BETA_INDEFINITE, TRIAL_ACTIVE, TRIAL_ENDED }
    enum Membership { FREE, PRO_BETA, PRO_TRIAL, PRO_PREMIUM }
    record Trial(State state, OffsetDateTime startedAt, OffsetDateTime endsAt, Membership membership) {}

    private final JdbcTemplate jdbc;
    private final ProfessionalIdentityService identities;
    private final Clock clock;

    ProfessionalTrialService(JdbcTemplate jdbc, ProfessionalIdentityService identities, Clock clock) {
        this.jdbc = jdbc;
        this.identities = identities;
        this.clock = clock;
    }

    @Transactional
    Trial ownTrial(String authenticatedEmail) {
        if (authenticatedEmail == null) throw unavailable();
        long id = identities.findId(authenticatedEmail).orElseThrow(ProfessionalTrialService::unavailable);
        // Mismo orden de locks que el módulo profesional: usuario, luego perfil.
        if (identities.lockPair(id, id).stream().noneMatch(identity ->
                identity.id() == id && identity.email().equals(authenticatedEmail)
                    && identity.verified() && identity.role() == Role.NUTRITIONIST)) throw unavailable();

        return jdbc.query("""
            SELECT t.grant_kind, t.started_at, t.ends_at
            FROM professional_profiles p
            JOIN professional_trials t ON t.professional_id = p.user_id
            WHERE p.user_id = ? AND p.status = 'VERIFIED' AND p.verified_at IS NOT NULL
            FOR UPDATE OF p
            """, (rs, row) -> {
                var start = rs.getObject("started_at", OffsetDateTime.class);
                var end = rs.getObject("ends_at", OffsetDateTime.class);
                State state = "BETA_INDEFINITE".equals(rs.getString("grant_kind")) ? State.BETA_INDEFINITE
                    : end.isAfter(OffsetDateTime.now(clock)) ? State.TRIAL_ACTIVE : State.TRIAL_ENDED;
                return new Trial(state, start, end, state == State.BETA_INDEFINITE ? Membership.PRO_BETA : Membership.PRO_TRIAL);
            }, id).stream().findFirst().orElseThrow(ProfessionalTrialService::unavailable);
    }

    private static ResponseStatusException unavailable() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Estado de cuenta no disponible.");
    }
}
