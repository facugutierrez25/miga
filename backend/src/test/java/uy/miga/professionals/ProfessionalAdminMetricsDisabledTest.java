package uy.miga.professionals;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import java.util.UUID;
import static org.assertj.core.api.Assertions.*;

@SpringBootTest(properties={"app.professionals.enabled=true","app.professionals.accreditation-enabled=true","app.activity-metrics.enabled=false"})
@ActiveProfiles("test")
@Transactional
class ProfessionalAdminMetricsDisabledTest {
    @Autowired JdbcTemplate jdbc;
    @Autowired AppActivityService activity;
    @Autowired ProfessionalAdminOverviewService metrics;
    @Test void dashboardAvailableWithoutTrackingAndOptOutStillWorks(){
        String email=UUID.randomUUID()+"@example.test";
        long id=jdbc.queryForObject("insert into users(email,password_hash,role,email_verified) values (?,'synthetic','PATIENT',true) returning id",Long.class,email);
        assertThat(activity.preference(email).enabled()).isFalse();
        assertThatExceptionOfType(ResponseStatusException.class).isThrownBy(()->activity.setPreference(email,true,AppActivityService.CONSENT_VERSION));
        jdbc.update("insert into app_activity_consents(user_id,opted_in_at,consent_version) values (?,now(),'miga-activity-v1')",id);
        activity.mark(email);
        assertThat(jdbc.queryForObject("select count(*) from app_activity_days where user_id=?",Long.class,id)).isZero();
        activity.setPreference(email,false,null);
        assertThat(activity.preference(email).optedIn()).isFalse();
        jdbc.update("insert into professional_admin_capabilities(user_id) values (?)",id);
        var data=metrics.overview(email);
        assertThat(data.usage().status()).isEqualTo("DISABLED");
        assertThat(data.usage().dau()).isNull();
        assertThat(data.accounts().total()).isPositive();
        assertThat(data.registrations()).hasSize(4);
    }
}
