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
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.server.ResponseStatusException;
import uy.miga.users.EmailOutboxWorker;
import uy.miga.users.MockEmailService;
import uy.miga.users.ProfessionalInvitationDelivery;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;

@SpringBootTest(properties = "app.professionals.enabled=true")
@ActiveProfiles("test")
class ProfessionalLinkIntegrationTest {
    static final Instant BASE = Instant.parse("2026-12-27T02:30:00Z");
    static final String PATH = "/api/v1/professional";
    static final String PASSWORD = "Segura1234!";
    static final String JOB = "PROFESSIONAL_INVITE";
    @Autowired ProfessionalAccessService access;
    @Autowired ProfessionalInvitationDelivery delivery;
    @Autowired ProfessionalInvitationTokenCodec codec;
    @Autowired EmailOutboxWorker worker;
    @Autowired MockEmailService email;
    @Autowired JdbcTemplate jdbc;
    @Autowired PasswordEncoder encoder;
    @Autowired WebApplicationContext context;
    @Autowired FilterChainProxy security;
    @Autowired TransactionTemplate tx;
    @Autowired ProfessionalAccessIntegrationTest.MutableClock clock;
    private final ObjectMapper json = new ObjectMapper();
    private MockMvc mvc;
    private Account pro;
    private Account otherPro;
    private Account patient;
    private Account stranger;

    record Account(long id, String email, String jwt) {}
    @BeforeEach void setup() throws Exception {
        clock.now.set(BASE);
        email.reset();
        mvc = MockMvcBuilders.webAppContextSetup(context).addFilters(security).build();
        pro = account("NUTRITIONIST", "Lucía", "Profesional");
        otherPro = account("NUTRITIONIST", "Ana", "Otra");
        patient = account("PATIENT", "Paciente", "Uno");
        stranger = account("PATIENT", "Paciente", "Dos");
    }
    private Account account(String role, String first, String last) throws Exception {
        String address = UUID.randomUUID() + "@example.test";
        long id = jdbc.queryForObject("""
            insert into users(email,password_hash,role,email_verified,first_name,last_name)
            values (?,?,?,true,?,?) returning id
            """, Long.class, address, encoder.encode(PASSWORD), role, first, last);
        if ("NUTRITIONIST".equals(role)) {
            jdbc.update("insert into professional_profiles(user_id,status,verified_at) values (?,'VERIFIED',?)", id, OffsetDateTime.now(clock));
            jdbc.update("""
                insert into professional_accreditations(user_id,legal_name,registration_number,status,revision,submitted_at,reviewed_at)
                values (?,?,?,'APPROVED',2,?,?)
                """, id, first + " " + last, "TEST" + id, OffsetDateTime.now(clock), OffsetDateTime.now(clock));
        }
        var result = mvc.perform(post("/api/v1/users/login").contentType(MediaType.APPLICATION_JSON)
            .content(json.writeValueAsString(Map.of("email",address,"password",PASSWORD))))
            .andExpect(status().isOk()).andReturn();
        return new Account(id,address,json.readTree(result.getResponse().getContentAsString()).path("token").asText());
    }
    private ResultActions postAs(Account actor, String route, Object body) throws Exception {
        return mvc.perform(post(PATH + route).header(HttpHeaders.AUTHORIZATION,"Bearer " + actor.jwt())
            .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body)));
    }
    private ResultActions getAs(Account actor, String route) throws Exception {
        return mvc.perform(get(PATH + route).header(HttpHeaders.AUTHORIZATION,"Bearer " + actor.jwt()));
    }
    private void invite(Account issuer, String address) throws Exception {
        postAs(issuer,"/invitations",Map.of("email",address)).andExpect(status().isAccepted())
            .andExpect(content().string("")).andExpect(header().string(HttpHeaders.CACHE_CONTROL,containsString("no-store")));
    }
    private String deliver(Account to) {
        for(int i=0;i<40 && email.invitationToken(to.email()) == null;i++) worker.processJobs();
        String token=email.invitationToken(to.email());
        assertThat(token).isNotBlank().hasSize(43);
        return token;
    }
    private Map<String,Object> choices(String token, boolean all) {
        return Map.of("token",token,"consentVersion",ProfessionalAccessService.CONSENT_VERSION,
            "weekSummary",true,"proposePlan",false,"currentPlan",all,"mealRecords",all);
    }
    private void absent(ResultActions result) throws Exception {
        result.andExpect(status().isNotFound()).andExpect(header().string(HttpHeaders.CACHE_CONTROL,containsString("no-store")))
            .andExpect(jsonPath("$.error").value("No se encontró el vínculo o la invitación."));
    }

    @Test void authenticatedRecipientChoosesFourScopesAndCanRevokeWithoutHistory() throws Exception {
        invite(pro,patient.email());
        // Same generic HTTP result for duplicate or existing/missing recipient.
        invite(pro,patient.email());
        assertThat(jdbc.queryForObject("select count(*) from email_outbox where user_id=? and job_type=?",Long.class,pro.id(),JOB)).isEqualTo(1L);
        String token=deliver(patient);
        var row=jdbc.queryForMap("select nonce,token_hash,recipient_digest from professional_invitations where professional_id=?",pro.id());
        assertThat(row).doesNotContainValue(token).doesNotContainValue(patient.email())
            .containsEntry("token_hash",codec.hash(token));
        assertThat(jdbc.queryForObject("select count(*) from email_outbox where job_type=? and user_id=?",Long.class,JOB,pro.id())).isZero();
        absent(postAs(stranger,"/invitations/preview",Map.of("token",token)));
        absent(postAs(stranger,"/invitations/accept",choices(token,true)));
        postAs(patient,"/invitations/preview",Map.of("token",token)).andExpect(status().isOk())
            .andExpect(jsonPath("$.professionalName").value("Lucía Profesional"))
            .andExpect(jsonPath("$.professionalEmail").value(pro.email()))
            .andExpect(jsonPath("$.recordsFrom").value("2026-12-27"))
            .andExpect(content().string(not(containsString(patient.email()))));
        absent(postAs(patient,"/invitations/accept",Map.of("token",token,"consentVersion",ProfessionalAccessService.CONSENT_VERSION)));
        var result=postAs(patient,"/invitations/accept",choices(token,false)).andExpect(status().isOk()).andReturn();
        long id=json.readTree(result.getResponse().getContentAsString()).path("consentId").asLong();
        postAs(patient,"/invitations/accept",choices(token,false)).andExpect(status().isOk()).andExpect(jsonPath("$.consentId").value(id));
        absent(postAs(patient,"/invitations/accept",choices(token,true)));
        absent(postAs(patient,"/invitations/preview",Map.of("token",token)));
        getAs(patient,"/links").andExpect(status().isOk()).andExpect(jsonPath("$.links.length()").value(1))
            .andExpect(jsonPath("$.links[0].choices.weekSummary").value(true))
            .andExpect(jsonPath("$.links[0].choices.proposePlan").value(false))
            .andExpect(jsonPath("$.links[0].choices.currentPlan").value(false))
            .andExpect(jsonPath("$.links[0].choices.mealRecords").value(false));
        getAs(stranger,"/links").andExpect(status().isOk()).andExpect(jsonPath("$.links.length()").value(0));
        absent(mvc.perform(delete(PATH+"/links/"+id).header(HttpHeaders.AUTHORIZATION,"Bearer "+stranger.jwt())));
        // Suspension never removes patient's ability to revoke.
        jdbc.update("update professional_profiles set status='SUSPENDED' where user_id=?",pro.id());
        getAs(patient,"/links").andExpect(status().isOk()).andExpect(jsonPath("$.links[0].professionalVerified").value(false));
        mvc.perform(delete(PATH+"/links/"+id).header(HttpHeaders.AUTHORIZATION,"Bearer "+patient.jwt()))
            .andExpect(status().isNoContent());
        getAs(patient,"/links").andExpect(status().isOk()).andExpect(jsonPath("$.links.length()").value(0));
        jdbc.update("update professional_profiles set status='VERIFIED' where user_id=?",pro.id());
        absent(getAs(pro,"/patients/"+patient.id()+"/consents/"+id));
        absent(postAs(patient,"/invitations/accept",choices(token,false)));
    }

    @Test void nonProfessionalCannotInviteAndExpiredOrDeclinedTokensDoNotDeliver() throws Exception {
        absent(postAs(patient,"/invitations",Map.of("email",stranger.email())));
        var issued=access.issue(pro.email(),patient.email());
        postAs(patient,"/invitations/decline",Map.of("token",issued.token())).andExpect(status().isNoContent());
        absent(postAs(patient,"/invitations/accept",choices(issued.token(),true)));
        worker.processJobs();
        assertThat(email.invitationToken(patient.email())).isNull();
        assertThat(jdbc.queryForObject("select count(*) from email_outbox where job_type=? and token_id=?",Long.class,JOB,issued.id())).isZero();
        clock.now.set(BASE.plus(3,ChronoUnit.MINUTES));
        var second=access.issue(pro.email(),patient.email());
        clock.now.set(BASE.plus(49,ChronoUnit.HOURS));
        absent(postAs(patient,"/invitations/preview",Map.of("token",second.token())));
        absent(postAs(patient,"/invitations/accept",choices(second.token(),true)));
        worker.processJobs();
        assertThat(email.invitationToken(patient.email())).isNull();
        tx.executeWithoutResult(s->delivery.purge());
        assertThat(jdbc.queryForMap("select token_hash,nonce,recipient_digest from professional_invitations where id=?",second.id()))
            .containsEntry("token_hash",null).containsEntry("nonce",null).containsEntry("recipient_digest",null);
        clock.now.set(BASE.plus(11,ChronoUnit.DAYS));
        tx.executeWithoutResult(s->delivery.purge());
        assertThat(jdbc.queryForObject("select count(*) from professional_invitations where id=?",Long.class,second.id())).isZero();
    }

    @Test void failedDeliveryRetriesSameIdempotencyKeyAndErasesRawRecipient() throws Exception {
        email.failNextInvitation(patient.email());
        var issued=access.issue(pro.email(),patient.email());
        for(int i=0;i<40 && email.invitationAttempts(patient.email()).isEmpty();i++) worker.processJobs();
        assertThat(email.invitationAttempts(patient.email())).hasSize(1);
        assertThat(email.invitationToken(patient.email())).isNull();
        assertThat(jdbc.queryForObject("select attempts from email_outbox where job_type=? and token_id=?",Integer.class,JOB,issued.id())).isEqualTo(1);
        jdbc.update("update email_outbox set next_attempt_at=now()-interval '1 minute' where job_type=? and token_id=?",JOB,issued.id());
        assertThat(deliver(patient)).isEqualTo(issued.token());
        assertThat(email.invitationAttempts(patient.email())).hasSize(2);
        assertThat(email.invitationAttempts(patient.email()).get(0)).isEqualTo(email.invitationAttempts(patient.email()).get(1));
        assertThat(jdbc.queryForObject("select count(*) from email_outbox where job_type=? and token_id=?",Long.class,JOB,issued.id())).isZero();
    }

    @Test void globalRecipientThrottleSerializesConcurrentProfessionalsAndCaseVariants() throws Exception {
        var barrier=new CyclicBarrier(2);
        try(var pool=Executors.newFixedThreadPool(2)) {
            var first=pool.submit(()->raceInvite(pro,patient.email(),barrier));
            var second=pool.submit(()->raceInvite(otherPro,patient.email().toUpperCase(java.util.Locale.ROOT),barrier));
            assertThat(java.util.List.of(first.get(10,TimeUnit.SECONDS),second.get(10,TimeUnit.SECONDS))).containsExactlyInAnyOrder(true,false);
        }
        assertThat(jdbc.queryForObject("select count(*) from professional_invitations where recipient_rate_digest=?",Long.class,codec.rateRecipient(patient.email()))).isEqualTo(1L);
        invite(otherPro,patient.email());
        assertThat(jdbc.queryForObject("select count(*) from professional_invitations where recipient_rate_digest=?",Long.class,codec.rateRecipient(patient.email()))).isEqualTo(1L);
    }
    private boolean raceInvite(Account issuer,String address,CyclicBarrier barrier) throws Exception {
        barrier.await(5,TimeUnit.SECONDS);
        try{ access.issue(issuer.email(),address);return true; }
        catch(ResponseStatusException ex){assertThat(ex.getStatusCode().value()).isEqualTo(409);return false;}
    }

    @Test void accountDeletionRemovesPendingInviteAndOutboxAndAcceptedExpiryScrubsOnlyToken() throws Exception {
        var issued=access.issue(pro.email(),patient.email());
        mvc.perform(delete("/api/v1/users/me").header(HttpHeaders.AUTHORIZATION,"Bearer "+patient.jwt())
            .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(Map.of("password",PASSWORD))))
            .andExpect(status().isNoContent());
        assertThat(jdbc.queryForObject("select count(*) from professional_invitations where id=?",Long.class,issued.id())).isZero();
        assertThat(jdbc.queryForObject("select count(*) from email_outbox where job_type=? and token_id=?",Long.class,JOB,issued.id())).isZero();

        var second=access.issue(pro.email(),stranger.email());
        var reply=postAs(stranger,"/invitations/accept",choices(second.token(),true)).andExpect(status().isOk()).andReturn();
        long consent=json.readTree(reply.getResponse().getContentAsString()).path("consentId").asLong();
        clock.now.set(BASE.plus(49,ChronoUnit.HOURS));
        absent(postAs(stranger,"/invitations/accept",choices(second.token(),true)));
        tx.executeWithoutResult(s->delivery.purge());
        assertThat(jdbc.queryForMap("select nonce,token_hash,recipient_digest from professional_invitations where id=?",second.id()))
            .containsEntry("nonce",null).containsEntry("token_hash",null).containsEntry("recipient_digest",null);
        getAs(stranger,"/links").andExpect(status().isOk()).andExpect(jsonPath("$.links.length()").value(1));
        mvc.perform(delete(PATH+"/links/"+consent).header(HttpHeaders.AUTHORIZATION,"Bearer "+stranger.jwt())).andExpect(status().isNoContent());
        clock.now.set(BASE.plus(34,ChronoUnit.DAYS));
        tx.executeWithoutResult(s->delivery.purge());
        assertThat(jdbc.queryForObject("select count(*) from professional_consents where id=?",Long.class,consent)).isZero();
    }

    @TestConfiguration
    static class TimeConfiguration {
        @Bean @Primary ProfessionalAccessIntegrationTest.MutableClock linkClock() {
            return new ProfessionalAccessIntegrationTest.MutableClock();
        }
    }
}
