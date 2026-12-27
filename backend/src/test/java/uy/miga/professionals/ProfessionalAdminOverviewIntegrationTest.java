package uy.miga.professionals;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.FilterChainProxy;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.Map;
import java.util.UUID;
import static org.assertj.core.api.Assertions.*;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties={"app.professionals.enabled=true","app.professionals.accreditation-enabled=true","app.activity-metrics.enabled=true"})
@ActiveProfiles("test")
@Transactional
class ProfessionalAdminOverviewIntegrationTest {
    private static final Instant BASE=Instant.parse("2026-12-27T02:30:00Z"); // 26 Dec in Uruguay
    private static final LocalDate DAY=LocalDate.of(2026,12,26);
    private static final String URL="/api/v1/professional/admin/overview";
    @Autowired JdbcTemplate jdbc;
    @Autowired AppActivityService activity;
    @Autowired AppActivityRetention retention;
    @Autowired ProfessionalAdminOverviewService metrics;
    @Autowired ProfessionalAccessIntegrationTest.MutableClock clock;
    @Autowired PasswordEncoder encoder;
    @Autowired WebApplicationContext context;
    @Autowired FilterChainProxy filters;
    private final ObjectMapper json=new ObjectMapper();
    private MockMvc mvc;
    private record Account(long id,String email){}
    @BeforeEach void setup(){
        clock.now.set(BASE);
        mvc=MockMvcBuilders.webAppContextSetup(context).addFilters(filters).build();
    }
    private Account account(String role,boolean verified,LocalDate created){
        String email=UUID.randomUUID()+"@example.test";
        long id=jdbc.queryForObject("""
            insert into users(email,password_hash,role,email_verified,created_at) values (?,?,?,?,?) returning id
            """,Long.class,email,encoder.encode("Synthetic123!"),role,verified,created.atStartOfDay(AppActivityService.ZONE).toOffsetDateTime());
        return new Account(id,email);
    }
    private Account admin(){
        var a=account("PATIENT",true,DAY.minusDays(40));
        jdbc.update("insert into professional_admin_capabilities(user_id) values (?)",a.id());return a;
    }
    private Account pro(){
        var a=account("NUTRITIONIST",true,DAY.minusDays(2));
        jdbc.update("insert into professional_accreditations(user_id,legal_name,registration_number,status,revision,submitted_at,reviewed_at) values (?,'Persona Ficticia',?,'APPROVED',2,now(),now())",a.id(),"TEST"+a.id());
        jdbc.update("insert into professional_profiles(user_id,status,verified_at) values (?,'VERIFIED',now())",a.id());return a;
    }
    private void link(Account pro,Account person){
        long invitation=jdbc.queryForObject("""
            insert into professional_invitations(professional_id,status,created_at,expires_at) values (?,'ACCEPTED',now(),now()+interval '2 days') returning id
            """,Long.class,pro.id());
        jdbc.update("""
            insert into professional_consents(invitation_id,professional_id,patient_id,consent_version,can_propose_plan,can_share_summary,
                can_view_plan,can_view_meal_records,accepted_at,summary_from)
            values (?,?,?,'synthetic',false,false,false,false,now(),?)
            """,invitation,pro.id(),person.id(),DAY);
    }
    private String jwt(Account a) throws Exception {
        String result=mvc.perform(post("/api/v1/users/login").contentType(MediaType.APPLICATION_JSON)
            .content(json.writeValueAsString(Map.of("email",a.email(),"password","Synthetic123!"))))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return json.readTree(result).path("token").asText();
    }
    private void historical(Account a,LocalDate...days){
        jdbc.update("insert into app_activity_consents(user_id,opted_in_at,consent_version) values (?,?,'miga-activity-v1')",a.id(),DAY.minusDays(100).atStartOfDay(AppActivityService.ZONE).toOffsetDateTime());
        for(var day:days)jdbc.update("insert into app_activity_days(user_id,activity_day) values (?,?)",a.id(),day);
    }
    @Test void aggregateEffectiveCountsAndUsageCohortBoundariesAndApiAuth() throws Exception {
        var admin=admin();
        var before=metrics.overview(admin.email());
        var person=account("PATIENT",true,DAY.minusDays(6));
        var unverified=account("PATIENT",false,DAY.minusDays(7));
        var a=pro();var b=pro();
        link(a,person);link(b,person); // distinct people, not duplicate links
        var suspended=pro();
        link(suspended,account("PATIENT",true,DAY.minusDays(31)));
        jdbc.update("update professional_profiles set status='SUSPENDED' where user_id=?",suspended.id());

        // Five people active D-14..D-8, three also during D-7..D-1.
        for(int i=0;i<5;i++){
            var p=account("PATIENT",true,DAY.minusDays(45));
            if(i<3)historical(p,DAY.minusDays(14),DAY.minusDays(7),DAY.minusDays(1));
            else historical(p,DAY.minusDays(8));
        }
        historical(account("PATIENT",true,DAY.minusDays(50)),DAY.minusDays(30),DAY.minusDays(89));
        historical(person,DAY);
        // Mature beta cohort boundaries: D-30 and D-8 included; D-7 excluded.
        jdbc.update("""
            insert into professional_beta_invitations(issuer_id,recipient_digest,token_hash,status,created_at,expires_at,claimant_id,claimed_at)
            values (?,?,?,'CLAIMED',?,?,?,?)
            """,admin.id(),"a".repeat(64),"b".repeat(64),DAY.minusDays(30).atStartOfDay(AppActivityService.ZONE).toOffsetDateTime(),
            DAY.minusDays(23).atStartOfDay(AppActivityService.ZONE).toOffsetDateTime(),person.id(),
            DAY.minusDays(29).atStartOfDay(AppActivityService.ZONE).toOffsetDateTime());
        for(int days:new int[]{8,7}){
            var created=DAY.minusDays(days).atStartOfDay(AppActivityService.ZONE).toOffsetDateTime();
            jdbc.update("""
                insert into professional_beta_invitations(issuer_id,recipient_digest,token_hash,status,created_at,expires_at)
                values (?,?,?,'OPEN',?,?)
                """,admin.id(),(days==8?"c":"d").repeat(64),(days==8?"e":"f").repeat(64),created,created.plusDays(7));
        }
        historical(admin,DAY); // intentionally ignored, even if historic marks exist
        var result=metrics.overview(admin.email());
        assertThat(result.date()).isEqualTo(DAY);
        assertThat(result.accounts().total()-before.accounts().total()).isEqualTo(12);
        assertThat(result.accounts().verified()-before.accounts().verified()).isEqualTo(11);
        assertThat(result.accounts().new7()-before.accounts().new7()).isEqualTo(4);
        assertThat(result.accounts().new30()-before.accounts().new30()).isEqualTo(5);
        assertThat(result.accounts().professionals()-before.accounts().professionals()).isEqualTo(2);
        assertThat(result.accounts().linkedPeople()-before.accounts().linkedPeople()).isEqualTo(1);
        assertThat(result.memberships().premiumAvailable()).isFalse();
        assertThat(result.memberships().free()+result.memberships().beta()+result.memberships().trialActive()+
            result.memberships().trialEnded()+result.memberships().unknown()).isEqualTo(result.accounts().total());
        assertThat(result.usage().status()).isEqualTo("AVAILABLE");
        assertThat(result.usage().dau()).isEqualTo(1);
        assertThat(result.usage().wau()).isEqualTo(4);
        assertThat(result.usage().mau()).isEqualTo(6);
        assertThat(result.usage().inactive14()).isEqualTo(1);
        assertThat(result.usage().inactive30()).isEqualTo(1);
        assertThat(result.usage().complete7()).isTrue();
        assertThat(result.usage().complete30()).isTrue();
        assertThat(result.conversion().claimed().denominator()-before.conversion().claimed().denominator()).isEqualTo(2);
        assertThat(result.conversion().claimed().numerator()-before.conversion().claimed().numerator()).isEqualTo(1);
        assertThat(result.conversion().claimed().percent()).isNull();
        assertThat(result.usage().return7().denominator()).isEqualTo(5);
        assertThat(result.usage().return7().percent()).isEqualTo(60.0);
        assertThat(result.registrations()).hasSize(4);
        String adminJwt=jwt(admin);
        mvc.perform(get(URL).header(HttpHeaders.AUTHORIZATION,"Bearer "+adminJwt))
            .andExpect(status().isOk()).andExpect(header().string(HttpHeaders.CACHE_CONTROL,containsString("no-store")))
            .andExpect(jsonPath("$.accounts.linkedPeople").isNumber())
            .andExpect(jsonPath("$.users").doesNotExist());
        mvc.perform(get(URL).header(HttpHeaders.AUTHORIZATION,"Bearer "+jwt(person))).andExpect(status().isNotFound());
        mvc.perform(get(URL).header(HttpHeaders.AUTHORIZATION,"Bearer "+jwt(a))).andExpect(status().isNotFound());
        mvc.perform(get(URL)).andExpect(status().isUnauthorized());
        jdbc.update("delete from professional_admin_capabilities where user_id=?",admin.id());
        mvc.perform(get(URL).header(HttpHeaders.AUTHORIZATION,"Bearer "+adminJwt)).andExpect(status().isNotFound());
        assertThat(unverified.id()).isPositive();
    }
    @Test void consentDayDeduplicationOptOutAndRetention(){
        var person=account("PATIENT",true,DAY);
        var admin=admin();
        activity.mark(person.email());
        assertThat(count(person)).isZero();
        assertThatExceptionOfType(ResponseStatusException.class).isThrownBy(()->activity.setPreference(admin.email(),true,AppActivityService.CONSENT_VERSION));
        assertThatExceptionOfType(ResponseStatusException.class).isThrownBy(()->activity.setPreference(person.email(),true,"wrong-version"));
        activity.setPreference(person.email(),true,AppActivityService.CONSENT_VERSION);
        activity.mark(person.email());activity.mark(person.email());
        assertThat(count(person)).isEqualTo(1);
        var fresh=metrics.overview(admin.email()).usage();
        assertThat(fresh.observedFrom()).isEqualTo(DAY);
        assertThat(fresh.complete7()).isFalse();
        assertThat(fresh.complete30()).isFalse();
        assertThat(fresh.inactive14()).isNull();
        assertThat(fresh.inactive30()).isNull();
        assertThat(jdbc.queryForObject("select activity_day from app_activity_days where user_id=?",LocalDate.class,person.id())).isEqualTo(DAY);
        clock.now.set(BASE.plusSeconds(3600)); // local midnight
        activity.mark(person.email());
        assertThat(count(person)).isEqualTo(2);
        jdbc.update("insert into app_activity_days(user_id,activity_day) values (?,?)",person.id(),DAY.minusDays(100));
        retention.purge();
        assertThat(count(person)).isEqualTo(2);
        activity.setPreference(person.email(),false,null);
        assertThat(count(person)).isZero();
        activity.mark(person.email());assertThat(count(person)).isZero();
        activity.setPreference(person.email(),true,AppActivityService.CONSENT_VERSION);activity.mark(person.email());
        jdbc.update("delete from users where id=?",person.id());
        assertThat(count(person)).isZero();
    }
    private long count(Account a){return jdbc.queryForObject("select count(*) from app_activity_days where user_id=?",Long.class,a.id());}
    @TestConfiguration static class TimeConfiguration{
        @Bean @Primary ProfessionalAccessIntegrationTest.MutableClock metricsClock(){return new ProfessionalAccessIntegrationTest.MutableClock();}
    }
}
