package uy.miga.users;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;
import java.util.HashMap;
import java.util.Collections;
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


    /** Cambio de rol bajo el lock del usuario; nunca asigna ADMIN. La versión
     * evita que una escritura JPA de perfil anterior deshaga la asignación. */
    @Transactional(propagation = Propagation.MANDATORY)
    public boolean changeProfessionalRole(long id, Role expected, Role next) {
        if (!((expected == Role.PATIENT && next == Role.NUTRITIONIST) ||
              (expected == Role.NUTRITIONIST && next == Role.PATIENT))) {
            throw new IllegalArgumentException("Cambio de rol no permitido");
        }
        return jdbc.update("update users set role = ?, version = version + 1 where id = ? and role = ? and email_verified",
            next.name(), id, expected.name()) == 1;
    }

    // Solo nombres de pacientes ya autorizados por el módulo profesional.
    @Transactional(propagation = Propagation.MANDATORY)
    public Map<Long, PatientName> minimumPatientNames(List<Long> patientIds) {
        if (patientIds.isEmpty()) return Map.of();
        if (patientIds.size() > 50) throw new IllegalArgumentException("Demasiados pacientes");
        String placeholders = String.join(",", Collections.nCopies(patientIds.size(), "?"));
        var rows = jdbc.query("select id, first_name from users where role = 'PATIENT' and email_verified "
            + "and id in (" + placeholders + ")",
            (rs, n) -> new PatientName(rs.getLong(1), rs.getString(2)), patientIds.toArray());
        Map<Long, PatientName> names = new HashMap<>();
        rows.forEach(row -> names.put(row.id(), row));
        return Map.copyOf(names);
    }

    public record PatientName(long id, String firstName) {}

    // Identidad del profesional solo después de comprobar invitación/vínculo del destinatario.
    @Transactional(propagation = Propagation.MANDATORY)
    public Map<Long, ProfessionalName> professionalNames(List<Long> ids) {
        if (ids.isEmpty()) return Map.of();
        if (ids.size() > 50) throw new IllegalArgumentException("Demasiados profesionales");
        String placeholders = String.join(",", Collections.nCopies(ids.size(), "?"));
        var rows = jdbc.query("select id, email, role, email_verified from users where id in (" +
            placeholders + ")", (rs, n) -> new ProfessionalName(rs.getLong(1), rs.getString(2),
            "NUTRITIONIST".equals(rs.getString(3)) && rs.getBoolean(4)), ids.toArray());
        Map<Long, ProfessionalName> names = new HashMap<>();
        rows.forEach(row -> names.put(row.id(), row));
        return Map.copyOf(names);
    }

    public record ProfessionalName(long id, String email, boolean identityVerified) {
        @Override public String toString() { return "ProfessionalName[redacted]"; }
    }

    public record Identity(long id, String email, Role role, boolean verified) {
        @Override public String toString() { return "Identity[redacted]"; }
    }
}
