package uy.miga.professionals;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.FilterChainProxy;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.*;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = "app.professionals.enabled=true")
@ActiveProfiles("test")
class ProfessionalTrialIntegrationTest {
    private static final String URL = "/api/v1/professional/trial";
    private static final String PASSWORD = "Segura1234!";
    private static final Instant START = Instant.parse("2026-01-31T20:00:00Z");
    private static final Instant END = Instant.parse("2026-04-30T20:00:00Z");

    @Autowired JdbcTemplate jdbc;
    @Autowired ProfessionalTrialService trials;
    @Autowired ProfessionalAccessService access;
    @Autowired TransactionTemplate tx;
    @Autowired ProfessionalAccessIntegrationTest.MutableClock clock;
    @Autowired PasswordEncoder encoder;
    @Autowired WebApplicationContext context;
    @Autowired FilterChainProxy security;
    private final ObjectMapper json = new ObjectMapper();
    private MockMvc mvc;

    private record Account(long id, String email) {}

    @BeforeEach void setup() {
        mvc = MockMvcBuilders.webAppContextSetup(context).addFilters(security).build();
        clock.now.set(START);
        policy(null);
    }

    @AfterEach void restoreDefault() {
        policy(null);
    }

    private void policy(Integer months) {
        jdbc.update("update professional_trial_policy set duration_months=? where singleton=true", months);
    }

    private Account account(String role, boolean verified) {
        String email = UUID.randomUUID() + "@example.test";
        long id = jdbc.queryForObject("""
            insert into users(email,password_hash,role,email_verified)
            values (?,?,?,?) returning id
            """, Long.class, email, encoder.encode(PASSWORD), role, verified);
        return new Account(id, email);
    }

    private Account professional() {
        Account p = account("NUTRITIONIST", true);
        jdbc.update("insert into professional_profiles(user_id,status,verified_at) values (?,'VERIFIED',?)",
            p.id(), OffsetDateTime.now(clock));
        return p;
    }

    private String login(Account account) throws Exception {
        return json.readTree(mvc.perform(post("/api/v1/users/login").contentType(MediaType.APPLICATION_JSON)
            .content(json.writeValueAsString(Map.of("email", account.email(), "password", PASSWORD))))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).path("token").asText();
    }

    @Test void betaIsFreeIndefinitelyAndPolicyChangesOnlyAffectNewAccounts() {
        Account beta = professional();
        assertThat(trials.ownTrial(beta.email()).state()).isEqualTo(ProfessionalTrialService.State.BETA_INDEFINITE);
        assertThat(trials.ownTrial(beta.email()).startedAt().toInstant()).isEqualTo(START);
        assertThat(trials.ownTrial(beta.email()).endsAt()).isNull();

        policy(3);
        Account next = professional();
        assertThat(trials.ownTrial(next.email()).state()).isEqualTo(ProfessionalTrialService.State.TRIAL_ACTIVE);
        assertThat(trials.ownTrial(next.email()).endsAt().toInstant()).isEqualTo(END);
        assertThat(trials.ownTrial(beta.email()).endsAt()).isNull();

        policy(1);
        assertThat(trials.ownTrial(next.email()).endsAt().toInstant()).isEqualTo(END);
        clock.now.set(END.minusNanos(1));
        assertThat(trials.ownTrial(next.email()).state()).isEqualTo(ProfessionalTrialService.State.TRIAL_ACTIVE);
        clock.now.set(END);
        assertThat(trials.ownTrial(next.email()).state()).isEqualTo(ProfessionalTrialService.State.TRIAL_ENDED);
        assertThat(trials.ownTrial(beta.email()).state()).isEqualTo(ProfessionalTrialService.State.BETA_INDEFINITE);
    }

    @Test void pendingStartsOnlyOnVerificationAndReverificationDoesNotResetIt() {
        Account p = account("NUTRITIONIST", true);
        jdbc.update("insert into professional_profiles(user_id,status) values (?,'PENDING')", p.id());
        assertThat(jdbc.queryForObject("select count(*) from professional_trials where professional_id=?", Long.class, p.id()))
            .isZero();
        policy(3);
        jdbc.update("update professional_profiles set status='VERIFIED', verified_at=? where user_id=?", OffsetDateTime.now(clock), p.id());
        assertThat(trials.ownTrial(p.email()).startedAt().toInstant()).isEqualTo(START);
        jdbc.update("update professional_profiles set status='SUSPENDED' where user_id=?", p.id());
        assertThatExceptionOfType(ResponseStatusException.class).isThrownBy(() -> trials.ownTrial(p.email()));
        clock.now.set(END);
        policy(null);
        jdbc.update("update professional_profiles set status='VERIFIED', verified_at=? where user_id=?", OffsetDateTime.now(clock), p.id());
        var grant = trials.ownTrial(p.email());
        assertThat(grant.startedAt().toInstant()).isEqualTo(START);
        assertThat(grant.endsAt().toInstant()).isEqualTo(END);
        assertThat(grant.state()).isEqualTo(ProfessionalTrialService.State.TRIAL_ENDED);
    }

    @Test void endpointReadsOnlyOwnGrantAndUsesEffectiveRoleAndNoStore() throws Exception {
        Account beta = professional();
        policy(3);
        Account fixed = professional();
        Account patient = account("PATIENT", true);
        String betaJwt = login(beta);
        String fixedJwt = login(fixed);
        // No existe parámetro de actor ni endpoint de escritura.
        mvc.perform(get(URL).param("professionalId", String.valueOf(fixed.id()))
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + betaJwt))
            .andExpect(status().isOk()).andExpect(header().string(HttpHeaders.CACHE_CONTROL, containsString("no-store")))
            .andExpect(jsonPath("$.state").value("BETA_INDEFINITE"))
            .andExpect(jsonPath("$.endsAt").value(nullValue()))
            .andExpect(jsonPath("$.professionalId").doesNotExist());
        mvc.perform(get(URL).header(HttpHeaders.AUTHORIZATION, "Bearer " + fixedJwt))
            .andExpect(status().isOk()).andExpect(jsonPath("$.state").value("TRIAL_ACTIVE"));
        mvc.perform(get(URL).header(HttpHeaders.AUTHORIZATION, "Bearer " + login(patient)))
            .andExpect(status().isNotFound()).andExpect(header().string(HttpHeaders.CACHE_CONTROL, containsString("no-store")));
        mvc.perform(get(URL)).andExpect(status().isUnauthorized());
        jdbc.update("update users set role='PATIENT' where id=?", beta.id());
        mvc.perform(get(URL).header(HttpHeaders.AUTHORIZATION, "Bearer " + betaJwt))
            .andExpect(status().isNotFound());
        jdbc.update("update users set email_verified=false where id=?", fixed.id());
        assertThatExceptionOfType(ResponseStatusException.class).isThrownBy(() -> trials.ownTrial(fixed.email()));
    }

    @Test void expirationDoesNotGateExistingPatientListAndDeletionCascades() {
        policy(3);
        Account p = professional();
        clock.now.set(END);
        assertThat(trials.ownTrial(p.email()).state()).isEqualTo(ProfessionalTrialService.State.TRIAL_ENDED);
        ProfessionalAccessService.PatientPage page = tx.execute(status -> access.listLinks(p.email(), 0, 20));
        assertThat(page).isNotNull();
        jdbc.update("delete from users where id=?", p.id());
        assertThat(jdbc.queryForObject("select count(*) from professional_trials where professional_id=?", Long.class, p.id()))
            .isZero();
    }

    @Test void invalidConfigurationIsRejected() {
        assertThatExceptionOfType(DataIntegrityViolationException.class).isThrownBy(() -> policy(0));
        assertThatExceptionOfType(DataIntegrityViolationException.class).isThrownBy(() -> policy(25));
    }

    @TestConfiguration
    static class TimeConfiguration {
        @Bean @Primary ProfessionalAccessIntegrationTest.MutableClock trialClock() {
            return new ProfessionalAccessIntegrationTest.MutableClock();
        }
    }
}
