package uy.miga.professionals;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.server.ResponseStatusException;

import java.util.UUID;
import static org.assertj.core.api.Assertions.*;

@SpringBootTest(properties={"app.professionals.enabled=true","app.professionals.accreditation-enabled=true","app.professionals.beta-admission-enabled=false"})
@ActiveProfiles("test")
class ProfessionalBetaAdmissionDisabledTest {
    @Autowired JdbcTemplate jdbc;
    @Autowired ProfessionalBetaAdmissionService beta;
    @Autowired ProfessionalAccreditationService accreditation;

    @Test void adminCanPrepareButRecipientCannotSubmitWhileClosed() {
        String admin=UUID.randomUUID()+"@example.test", person=UUID.randomUUID()+"@example.test";
        long adminId=jdbc.queryForObject("insert into users(email,password_hash,role,email_verified) values (?,'synthetic','PATIENT',true) returning id",Long.class,admin);
        long personId=jdbc.queryForObject("insert into users(email,password_hash,role,email_verified) values (?,'synthetic','PATIENT',true) returning id",Long.class,person);
        jdbc.update("insert into professional_admin_capabilities(user_id) values (?)",adminId);
        var link=beta.issue(admin,person);
        assertThat(beta.list(admin,0).admissionEnabled()).isFalse();
        assertThat(accreditation.own(person).admissionEnabled()).isFalse();
        assertThatExceptionOfType(ResponseStatusException.class).isThrownBy(()->accreditation.submit(person,"Nombre Sintetico","TEST1",link.token()));
        assertThat(jdbc.queryForObject("select count(*) from professional_accreditations where user_id=?",Long.class,personId)).isZero();
        assertThat(jdbc.queryForObject("select status from professional_beta_invitations where id=?",String.class,link.id())).isEqualTo("OPEN");
        beta.revoke(admin,link.id());
        assertThat(jdbc.queryForObject("select status from professional_beta_invitations where id=?",String.class,link.id())).isEqualTo("REVOKED");
    }
}
