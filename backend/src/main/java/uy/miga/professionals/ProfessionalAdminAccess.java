package uy.miga.professionals;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import uy.miga.users.ProfessionalIdentityService.Identity;
import uy.miga.users.Role;

/** Sólo la capacidad operativa; no da acceso a datos clínicos ni altera el rol normal. */
@Service
class ProfessionalAdminAccess {
    private final JdbcTemplate jdbc;
    ProfessionalAdminAccess(JdbcTemplate jdbc) { this.jdbc = jdbc; }
    boolean allowed(Identity identity) {
        if (!identity.verified()) return false;
        if (identity.role() == Role.ADMIN) return true;
        return identity.role() == Role.PATIENT && !jdbc.query("""
            select user_id from professional_admin_capabilities where user_id=? for share
            """, (rs,n)->rs.getLong(1),identity.id()).isEmpty();
    }
    void require(Identity identity) {
        if (!allowed(identity)) throw ProfessionalAccreditationService.unavailable();
    }
}
