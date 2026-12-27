package uy.miga;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

import javax.sql.DataSource;
import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.*;

@SpringBootTest
@ActiveProfiles("test")
class ProfessionalAdminOperatorIntegrationTest {
    @Autowired JdbcTemplate jdbc;
    @Autowired DataSource source;
    record Account(long id, String email) {}

    private Account account(String role, boolean verified) {
        String email = UUID.randomUUID() + "@example.test";
        long id = jdbc.queryForObject("""
            insert into users(email,password_hash,role,email_verified)
            values (?, ?, ?, ?) returning id
            """, Long.class, email, "not-a-real-password", role, verified);
        return new Account(id, email);
    }
    private long count(Account account) {
        return jdbc.queryForObject("select count(*) from professional_admin_capabilities where user_id=?",
            Long.class, account.id());
    }
    private ProfessionalAdminOperator.Result apply(ProfessionalAdminOperator.Action action, Account account) throws Exception {
        try (var connection = source.getConnection()) {
            return ProfessionalAdminOperator.apply(connection, action, account.id(), account.email());
        }
    }

    @Test void verifiedPersonalAccountKeepsRoleAndVersionAndCanBeRevoked() throws Exception {
        Account a = account("PATIENT", true);
        var before = jdbc.queryForMap("select role, version from users where id=?", a.id());
        try {
            assertThat(apply(ProfessionalAdminOperator.Action.GRANT, a)).isEqualTo(ProfessionalAdminOperator.Result.CHANGED);
            assertThat(apply(ProfessionalAdminOperator.Action.GRANT, a)).isEqualTo(ProfessionalAdminOperator.Result.UNCHANGED);
            assertThat(count(a)).isEqualTo(1);
            assertThat(jdbc.queryForMap("select role, version from users where id=?", a.id())).isEqualTo(before);
            assertThat(apply(ProfessionalAdminOperator.Action.REVOKE, a)).isEqualTo(ProfessionalAdminOperator.Result.CHANGED);
            assertThat(apply(ProfessionalAdminOperator.Action.REVOKE, a)).isEqualTo(ProfessionalAdminOperator.Result.UNCHANGED);
            assertThat(count(a)).isZero();
        } finally { jdbc.update("delete from users where id=?", a.id()); }
    }

    @Test void exactEmailUnverifiedAndWrongRoleCannotGrant() throws Exception {
        Account a = account("PATIENT", true);
        Account b = account("PATIENT", false);
        Account c = account("NUTRITIONIST", true);
        try {
            assertThatThrownBy(() -> apply(ProfessionalAdminOperator.Action.GRANT, new Account(a.id(), b.email())))
                .isInstanceOf(IllegalStateException.class);
            assertThatThrownBy(() -> apply(ProfessionalAdminOperator.Action.GRANT, b)).isInstanceOf(IllegalStateException.class);
            assertThatThrownBy(() -> apply(ProfessionalAdminOperator.Action.GRANT, c)).isInstanceOf(IllegalStateException.class);
            assertThat(count(a) + count(b) + count(c)).isZero();
        } finally { jdbc.update("delete from users where id in (?, ?, ?)", a.id(), b.id(), c.id()); }
    }

    @Test void noDatabaseConnectionWithoutAllExplicitArgumentsAndConfiguration() {
        var output = new ByteArrayOutputStream();
        try (var out = new PrintStream(output)) {
            assertThat(ProfessionalAdminOperator.run(new String[]{"--professional-admin", "grant", "1", "a@example.test"}, Map.of(), out)).isEqualTo(2);
            assertThat(ProfessionalAdminOperator.run(new String[]{"--professional-admin", "grant", "1", "a@example.test", "--confirm"}, Map.of(), out)).isEqualTo(3);
        }
        assertThat(output.toString()).doesNotContain("a@example.test");
    }
}
