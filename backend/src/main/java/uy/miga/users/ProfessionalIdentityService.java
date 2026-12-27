package uy.miga.users;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Optional;

/** Identidad efectiva desde la base; no usa el claim de rol del JWT. */
@Service
public class ProfessionalIdentityService {
    private final JdbcTemplate jdbc;

    ProfessionalIdentityService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public Optional<Long> findId(String authenticatedEmail) {
        return jdbc.query("select id from users where email = ?", (rs, row) -> rs.getLong(1),
            authenticatedEmail).stream().findFirst();
    }

    // Mismo lock de fila que recuperación y borrado. Para dos actores, orden estable por id.
    @Transactional(propagation = Propagation.MANDATORY)
    public List<Identity> lockPair(long firstId, long secondId) {
        return jdbc.query("""
            select id, email, role, email_verified from users
            where id in (?, ?) order by id for update
            """, (rs, row) -> new Identity(rs.getLong("id"), rs.getString("email"),
            Role.valueOf(rs.getString("role")), rs.getBoolean("email_verified")), firstId, secondId);
    }

    public record Identity(long id, String email, Role role, boolean verified) {
        @Override public String toString() { return "Identity[redacted]"; }
    }
}
