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
import org.springframework.web.context.WebApplicationContext;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.concurrent.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties="app.professionals.enabled=true")
@ActiveProfiles("test")
class ProfessionalProposalIntegrationTest {
    private static final String ROOT="/api/v1/professional";
    private static final String PASS="Segura1234!";
    private static final Instant BASE=Instant.parse("2026-12-27T13:30:00Z");
    private static final String PROPOSAL="""
        {"meals":[{"name":"Desayuno propuesto","suggestedTime":"08:00:00","weekdays":[1,3,5],
          "portions":[{"standardKey":"frutas","portions":1.5},{"standardKey":"lacteos","portions":1}]}]}
        """;
    private static final String PERSONAL_PLAN="""
        {"meals":[{"name":"Desayuno anterior","displayOrder":1,
           "portions":[{"foodGroupAbbr":"FRU","portions":1}]}]}
        """;
    @Autowired ProfessionalAccessService access;
    @Autowired ProfessionalProposalRetention retention;
    @Autowired JdbcTemplate jdbc;
    @Autowired PasswordEncoder encoder;
    @Autowired WebApplicationContext context;
    @Autowired FilterChainProxy security;
    @Autowired ProfessionalAccessIntegrationTest.MutableClock clock;
    private final ObjectMapper json=new ObjectMapper();
    private MockMvc mvc;
    private Account pro,patient,unrelated,other;
    private String proJwt,patientJwt,unrelatedJwt,otherJwt;
    private record Account(long id,String email) {}

    @BeforeEach void setup() throws Exception {
        clock.now.set(BASE);
        mvc=MockMvcBuilders.webAppContextSetup(context).addFilters(security).build();
        pro=account("NUTRITIONIST","Nutri sintético");
        other=account("NUTRITIONIST","Otro profesional");
        patient=account("PATIENT","Paciente sintético");
        unrelated=account("PATIENT","Otra persona");
        for (Account p: List.of(pro,other)) {
            jdbc.update("insert into professional_profiles(user_id,status,verified_at) values (?,'VERIFIED',?)",
                p.id(),OffsetDateTime.now(clock));
            jdbc.update("""
                insert into professional_accreditations(user_id,legal_name,registration_number,status,revision,submitted_at,reviewed_at)
                values (?,? ,?,'APPROVED',2,?,?)
                """,p.id(),"Nutricionista acreditado "+p.id(),"TEST"+p.id(),OffsetDateTime.now(clock),OffsetDateTime.now(clock));
        }
        proJwt=login(pro); otherJwt=login(other); patientJwt=login(patient); unrelatedJwt=login(unrelated);
    }
    private Account account(String role,String name) {
        String email=UUID.randomUUID()+"@example.test";
        long id=jdbc.queryForObject("""
            insert into users(email,password_hash,role,email_verified,first_name,last_name)
              values (?,?,?,true,?,'Apellido sintético') returning id
            """,Long.class,email,encoder.encode(PASS),role,name);
        return new Account(id,email);
    }
    private String login(Account account) throws Exception {
        var response=mvc.perform(post("/api/v1/users/login").contentType(MediaType.APPLICATION_JSON)
            .content(json.writeValueAsString(Map.of("email",account.email(),"password",PASS))))
            .andExpect(status().isOk()).andReturn().getResponse();
        return json.readTree(response.getContentAsString()).path("token").asText();
    }
    private long consent(boolean allowed) {
        var invite=access.issue(pro.email(),patient.email());
        return access.accept(patient.email(),invite.token(),ProfessionalAccessService.CONSENT_VERSION,
            new ProfessionalAccessService.Choices(allowed,false,false,false));
    }
    private String endpoint(long consent) {
        return ROOT+"/patients/"+patient.id()+"/consents/"+consent+"/proposals";
    }
    private String path(long id) {return ROOT+"/proposals/"+id;}
    private ResultActions postJson(String token,String path,String body) throws Exception {
        return mvc.perform(post(path).header(HttpHeaders.AUTHORIZATION,"Bearer "+token)
            .contentType(MediaType.APPLICATION_JSON).content(body));
    }
    private ResultActions read(String token,String path) throws Exception {
        return mvc.perform(get(path).header(HttpHeaders.AUTHORIZATION,"Bearer "+token));
    }
    private long propose(long consent) throws Exception {
        postJson(proJwt,endpoint(consent),PROPOSAL).andExpect(status().isAccepted())
            .andExpect(content().string("")).andExpect(header().string(HttpHeaders.CACHE_CONTROL,containsString("no-store")));
        return jdbc.queryForObject("select id from professional_plan_proposals where consent_id=? and status='PENDING'",Long.class,consent);
    }
    private long current() {
        return jdbc.queryForObject("select id from plans where user_id=? and is_current",Long.class,patient.id());
    }
    private void personalPlan() throws Exception {
        mvc.perform(put("/api/v1/my-plan").header(HttpHeaders.AUTHORIZATION,"Bearer "+patientJwt)
            .contentType(MediaType.APPLICATION_JSON).content(PERSONAL_PLAN)).andExpect(status().isOk());
    }
    private long count(String sql,Object... args) {return jdbc.queryForObject(sql,Long.class,args);}
    private void closed(long id,String status) {
        assertThat(jdbc.queryForObject("select status from professional_plan_proposals where id=?",String.class,id)).isEqualTo(status);
        assertThat(count("select count(*) from professional_proposed_meals where proposal_id=?",id)).isZero();
        assertThat(count("select count(*) from professional_proposed_portions where proposal_id=?",id)).isZero();
        assertThat(count("select count(*) from professional_plan_proposals where id=? and base_plan_id is null and base_plan_version is null",id)).isOne();
    }

    @Test void proposalScopeIsIndependentAndPatientMustExplicitlyAccept() throws Exception {
        personalPlan();
        long old=current();
        jdbc.update("update plans set modo_registro='LIBRE', margen_porciones=1 where id=?",old);
        long group=jdbc.queryForObject("select id from plan_food_groups where plan_id=? and abbreviation='FRU'",Long.class,old);
        UUID uid=jdbc.queryForObject("select uid from plan_food_groups where id=?",UUID.class,group);
        jdbc.update("insert into plan_habits(plan_id,name,habit_type) values (?,'Agua sintética','SI_NO')",old);
        jdbc.update("insert into food_rules(alcance,plan_id,alimento,food_group_id) values ('PLAN',?,'Regla sintética',?)",old,group);
        long meal=jdbc.queryForObject("select id from meals where plan_id=?",Long.class,old);
        LocalDate yesterday=LocalDate.now(clock).minusDays(1);
        jdbc.update("insert into meal_notes(user_id,plan_id,meal_id,fecha,texto) values (?,?,?,?,?)",
            patient.id(),old,meal,yesterday,"Anotación histórica");
        long link=consent(true),id=propose(link);
        assertThat(current()).isEqualTo(old);
        assertThat(count("select count(*) from plans where user_id=?",patient.id())).isOne();
        read(proJwt,ROOT+"/patients/"+patient.id()+"/consents/"+link+"/plan").andExpect(status().isNotFound());
        read(proJwt,ROOT+"/proposals").andExpect(status().isNotFound());
        read(proJwt,path(id)).andExpect(status().isNotFound());
        read(unrelatedJwt,path(id)).andExpect(status().isNotFound());
        read(patientJwt,ROOT+"/proposals").andExpect(status().isOk())
            .andExpect(jsonPath("$.proposals[0].id").value(id)).andExpect(jsonPath("$.proposals[0].plan").doesNotExist());
        read(patientJwt,path(id)).andExpect(status().isOk())
            .andExpect(jsonPath("$.canAccept").value(true))
            .andExpect(jsonPath("$.professionalName").value("Nutricionista acreditado "+pro.id()))
            .andExpect(jsonPath("$.plan.meals[0].name").value("Desayuno propuesto"))
            .andExpect(content().string(not(containsString("basePlan"))))
            .andExpect(content().string(not(containsString("Anotación histórica"))));
        postJson(patientJwt,path(id)+"/accept","{\"confirmed\":false}").andExpect(status().isNotFound());
        postJson(unrelatedJwt,path(id)+"/accept","{\"confirmed\":true}").andExpect(status().isNotFound());
        assertThat(current()).isEqualTo(old);
        postJson(patientJwt,path(id)+"/accept","{\"confirmed\":true}").andExpect(status().isNoContent());
        long next=current();
        assertThat(next).isNotEqualTo(old);
        assertThat(count("select count(*) from plans where user_id=? and not is_current",patient.id())).isOne();
        assertThat(jdbc.queryForObject("select modo_registro from plans where id=?",String.class,next)).isEqualTo("LIBRE");
        assertThat(count("select count(*) from plan_food_groups where plan_id=? and uid=?",next,uid)).isOne();
        assertThat(count("select count(*) from plan_habits where plan_id=? and name='Agua sintética'",next)).isOne();
        assertThat(count("select count(*) from food_rules where plan_id=? and alimento='Regla sintética'",next)).isOne();
        assertThat(count("select count(*) from meal_notes where plan_id=? and texto='Anotación histórica'",old)).isOne();
        assertThat(count("select count(*) from meals where plan_id=? and name='Desayuno propuesto' and weekdays=21",next)).isOne();
        closed(id,"ACCEPTED");
        postJson(patientJwt,path(id)+"/accept","{\"confirmed\":true}").andExpect(status().isNotFound());
        assertThat(current()).isEqualTo(next);
    }
    @Test void noScopeWrongActorInvalidDataAndPendingLimitAreRejected() throws Exception {
        long denied=consent(false);
        postJson(proJwt,endpoint(denied),PROPOSAL).andExpect(status().isNotFound());
        access.revoke(patient.email(),denied);
        // El límite global por destinatario requiere 2 minutos entre invitaciones.
        clock.now.set(BASE.plus(3,ChronoUnit.MINUTES));
        long link=consent(true);
        postJson(otherJwt,endpoint(link),PROPOSAL).andExpect(status().isNotFound());
        postJson(patientJwt,endpoint(link),PROPOSAL).andExpect(status().isNotFound());
        postJson(proJwt,endpoint(link),PROPOSAL.replace("1.5","1.2")).andExpect(status().isBadRequest());
        postJson(proJwt,endpoint(link),PROPOSAL.replace("frutas","grupo_ajeno")).andExpect(status().isBadRequest());
        postJson(proJwt,endpoint(link),PROPOSAL.replace("1.5","10").replace("\"portions\":1}","\"portions\":3}")).andExpect(status().isBadRequest());
        long id=propose(link);
        postJson(proJwt,endpoint(link),PROPOSAL).andExpect(status().isConflict());
        postJson(patientJwt,path(id)+"/reject","{}").andExpect(status().isNoContent());
        closed(id,"REJECTED");
        assertThat(count("select count(*) from plans where user_id=?",patient.id())).isZero();
    }
    @Test void staleVersionAndTodayRecordNeverOverwritePlan() throws Exception {
        personalPlan(); long old=current(); long link=consent(true); long id=propose(link);
        jdbc.update("update plans set version=version+1 where id=?",old);
        read(patientJwt,path(id)).andExpect(status().isOk()).andExpect(jsonPath("$.blockedReason").value("PLAN_CHANGED"));
        postJson(patientJwt,path(id)+"/accept","{\"confirmed\":true}").andExpect(status().isConflict());
        assertThat(current()).isEqualTo(old);
        postJson(patientJwt,path(id)+"/reject","{}").andExpect(status().isNoContent());
        long next=propose(link);
        long meal=jdbc.queryForObject("select id from meals where plan_id=?",Long.class,old);
        jdbc.update("insert into meal_notes(user_id,plan_id,meal_id,fecha,texto) values (?,?,?,?,?)",
            patient.id(),old,meal,LocalDate.now(clock),"Registro de hoy");
        read(patientJwt,path(next)).andExpect(status().isOk()).andExpect(jsonPath("$.blockedReason").value("RECORDED_TODAY"));
        postJson(patientJwt,path(next)+"/accept","{\"confirmed\":true}").andExpect(status().isConflict());
        assertThat(current()).isEqualTo(old);
        clock.now.set(BASE.plus(1,ChronoUnit.DAYS));
        postJson(patientJwt,path(next)+"/accept","{\"confirmed\":true}").andExpect(status().isNoContent());
        assertThat(count("select count(*) from meal_notes where plan_id=? and texto='Registro de hoy'",old)).isOne();
    }
    @Test void revokedSuspendedExpiredAndDeletedContentIsNeverRestored() throws Exception {
        long link=consent(true),id=propose(link);
        jdbc.update("update professional_profiles set status='SUSPENDED' where user_id=?",pro.id());
        closed(id,"CANCELLED");
        jdbc.update("update professional_profiles set status='VERIFIED' where user_id=?",pro.id());
        read(patientJwt,path(id)).andExpect(status().isNotFound());
        long next=propose(link);
        clock.now.set(BASE.plus(7,ChronoUnit.DAYS));
        read(patientJwt,path(next)).andExpect(status().isNotFound());
        retention.purge(); closed(next,"EXPIRED");
        long renewed=propose(link);
        access.revoke(patient.email(),link);
        closed(renewed,"CANCELLED");
        postJson(patientJwt,path(renewed)+"/accept","{\"confirmed\":true}").andExpect(status().isNotFound());
        jdbc.update("delete from professional_consents where id=?",link);
        assertThat(count("select count(*) from professional_plan_proposals where consent_id=?",link)).isZero();
    }
    @Test void concurrentAcceptanceCreatesOnlyOnePlan() throws Exception {
        long link=consent(true); long id=propose(link); var barrier=new CyclicBarrier(2);
        try(var pool=Executors.newFixedThreadPool(2)) {
            Callable<Integer> action=()->{barrier.await(5,TimeUnit.SECONDS);
                return postJson(patientJwt,path(id)+"/accept","{\"confirmed\":true}").andReturn().getResponse().getStatus();};
            var first=pool.submit(action); var second=pool.submit(action);
            assertThat(List.of(first.get(15,TimeUnit.SECONDS),second.get(15,TimeUnit.SECONDS)))
                .containsExactlyInAnyOrder(204,404);
        }
        assertThat(count("select count(*) from plans where user_id=?",patient.id())).isOne();
        closed(id,"ACCEPTED");
    }

    @TestConfiguration static class TimeConfiguration {
        @Bean @Primary ProfessionalAccessIntegrationTest.MutableClock proposalClock() {return new ProfessionalAccessIntegrationTest.MutableClock();}
    }
}
