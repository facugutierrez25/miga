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

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatExceptionOfType;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;

@SpringBootTest(properties = "app.professionals.enabled=true")
@ActiveProfiles("test")
class ProfessionalReadIntegrationTest {
    private static final Instant BASE = Instant.parse("2026-12-27T02:30:00Z");
    private static final LocalDate FIRST = LocalDate.of(2026, 12, 27);
    private static final String BASE_PATH = "/api/v1/professional/patients";
    private static final String PASSWORD = "Segura1234!";

    @Autowired ProfessionalAccessService access;
    @Autowired JdbcTemplate jdbc;
    @Autowired PasswordEncoder encoder;
    @Autowired WebApplicationContext context;
    @Autowired FilterChainProxy security;
    @Autowired ProfessionalAccessIntegrationTest.MutableClock clock;

    private final ObjectMapper json = new ObjectMapper();
    private MockMvc mvc;
    private Account professional;
    private Account otherProfessional;
    private Account patient;
    private Account unrelated;
    private String professionalJwt;
    private String otherJwt;

    private record Account(long id, String email) {}
    private record PlanFixture(long plan, long meal, long group) {}

    @BeforeEach void setup() throws Exception {
        clock.now.set(BASE);
        mvc = MockMvcBuilders.webAppContextSetup(context).addFilters(security).build();
        professional = account("NUTRITIONIST", "Profesional A");
        otherProfessional = account("NUTRITIONIST", "Profesional B");
        patient = account("PATIENT", "Paciente A");
        unrelated = account("PATIENT", "Paciente B");
        for (Account a : new Account[]{professional, otherProfessional}) {
            jdbc.update("insert into professional_profiles(user_id,status,verified_at) values (?,'VERIFIED',?)",
                a.id(), OffsetDateTime.now(clock));
        }
        professionalJwt = login(professional);
        otherJwt = login(otherProfessional);
    }

    private Account account(String role, String name) {
        String email = UUID.randomUUID() + "@example.test";
        long id = jdbc.queryForObject("""
            insert into users(email,password_hash,role,email_verified,first_name,last_name,birth_date)
            values (?,?,?,true,?,'NoCompartirApellido',date '1999-01-01') returning id
            """, Long.class, email, encoder.encode(PASSWORD), role, name);
        return new Account(id, email);
    }

    private String login(Account a) throws Exception {
        var result = mvc.perform(post("/api/v1/users/login").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("email", a.email(), "password", PASSWORD))))
            .andExpect(status().isOk()).andReturn();
        return json.readTree(result.getResponse().getContentAsString()).path("token").asText();
    }

    private long consent(Account pro, Account recipient, boolean propose, boolean summary, boolean plan, boolean records) {
        var issued = access.issue(pro.email(), recipient.email());
        return access.accept(recipient.email(), issued.token(), ProfessionalAccessService.CONSENT_VERSION,
            new ProfessionalAccessService.Choices(propose, summary, plan, records));
    }

    private PlanFixture plan(Account owner, String label, int goal, boolean current, LocalDate created, LocalDate superseded) {
        OffsetDateTime startAt = created.atTime(12, 0).atZone(clock.getZone()).toOffsetDateTime();
        OffsetDateTime endAt = superseded == null ? null : superseded.atTime(12, 0).atZone(clock.getZone()).toOffsetDateTime();
        long plan = jdbc.queryForObject("""
            insert into plans(user_id,created_at,updated_at,is_current,superseded_at)
            values (?,?,?,?,?) returning id
            """, Long.class, owner.id(), startAt, startAt, current, endAt);
        long group = jdbc.queryForObject("""
            insert into plan_food_groups(plan_id,name,abbreviation,display_order)
            values (?, 'Frutas', 'FRU', 1) returning id
            """, Long.class, plan);
        long meal = jdbc.queryForObject("insert into meals(plan_id,name,display_order) values (?,?,1) returning id",
            Long.class, plan, label);
        jdbc.update("insert into meal_portions(meal_id,food_group_id,portions) values (?,?,?)", meal, group, BigDecimal.valueOf(goal));
        return new PlanFixture(plan, meal, group);
    }

    private void note(Account owner, PlanFixture p, LocalDate date, String text, int portions) {
        long note = jdbc.queryForObject("insert into meal_notes(user_id,plan_id,meal_id,fecha,texto) values (?,?,?,?,?) returning id",
            Long.class, owner.id(), p.plan(), p.meal(), date, text);
        jdbc.update("""
            insert into food_entries(user_id,user_email,meal_id,date,food,quantity,unit,food_group_id,
              porciones,meal_note_id,origen,supuesto,rule_type,rule_source)
            values (?,?,?,?,'Manzana corregida',2,'u',?,?,?,'USUARIO',false,'NORMAL','USUARIO')
            """, owner.id(), owner.email(), p.meal(), date, p.group(), BigDecimal.valueOf(portions), note);
        jdbc.update("""
            insert into food_entries(user_id,user_email,meal_id,date,food,quantity,meal_note_id,origen,supuesto)
            values (?,?,?,?,'Propuesta sin confirmar',1,?,'UNKNOWN',true)
            """, owner.id(), owner.email(), p.meal(), date, note);
    }

    private String link(Account p, long id) { return BASE_PATH + "/" + p.id() + "/consents/" + id; }
    private String range(LocalDate from, LocalDate to) { return "?from=" + from + "&to=" + to; }

    private ResultActions read(String jwt, String route) throws Exception {
        return mvc.perform(get(route).header(HttpHeaders.AUTHORIZATION, "Bearer " + jwt));
    }
    private void absent(String jwt, String route) throws Exception {
        read(jwt, route).andExpect(status().isNotFound())
            .andExpect(header().string(HttpHeaders.CACHE_CONTROL, containsString("no-store")))
            .andExpect(jsonPath("$.error").value("No se encontró el vínculo o la invitación."));
    }

    @Test void patientListAndFichaAreMinimalAndOnlyOwnActiveLinks() throws Exception {
        long a = consent(professional, patient, false, false, false, false);
        consent(otherProfessional, unrelated, false, false, false, false);
        read(professionalJwt, BASE_PATH).andExpect(status().isOk())
            .andExpect(header().string(HttpHeaders.CACHE_CONTROL, containsString("no-store")))
            .andExpect(jsonPath("$.patients.length()").value(1))
            .andExpect(jsonPath("$.patients[0].patientId").value(patient.id()))
            .andExpect(jsonPath("$.patients[0].firstName").value("Paciente A"))
            .andExpect(content().string(not(containsString("NoCompartirApellido"))))
            .andExpect(content().string(not(containsString(patient.email()))))
            .andExpect(content().string(not(containsString("1999-01-01"))));
        read(professionalJwt, link(patient, a)).andExpect(status().isOk())
            .andExpect(jsonPath("$.choices.currentPlan").value(false))
            .andExpect(jsonPath("$.choices.mealRecords").value(false));
        absent(otherJwt, link(patient, a));
        absent(professionalJwt, link(unrelated, a));
        absent(professionalJwt, link(patient, Long.MAX_VALUE));
        absent(login(patient), BASE_PATH);
        mvc.perform(get(BASE_PATH)).andExpect(status().isUnauthorized());
        access.revoke(patient.email(), a);
        read(professionalJwt, BASE_PATH).andExpect(status().isOk()).andExpect(jsonPath("$.patients.length()").value(0));
        absent(professionalJwt, link(patient, a));
    }

    @Test void proposalDoesNotGrantPlanOrRecordsAndReplayCannotEscalate() throws Exception {
        var token = access.issue(professional.email(), patient.email()).token();
        var choice = new ProfessionalAccessService.Choices(true, false, false, false);
        long id = access.accept(patient.email(), token, ProfessionalAccessService.CONSENT_VERSION, choice);
        clock.now.set(BASE.plus(1, ChronoUnit.DAYS));
        absent(professionalJwt, link(patient, id) + "/plan");
        absent(professionalJwt, link(patient, id) + "/summary" + range(FIRST, FIRST));
        absent(professionalJwt, link(patient, id) + "/meal-records" + range(FIRST, FIRST));
        assertThatExceptionOfType(org.springframework.web.server.ResponseStatusException.class)
            .isThrownBy(() -> access.accept(patient.email(), token, ProfessionalAccessService.CONSENT_VERSION,
                new ProfessionalAccessService.Choices(true, true, true, true)));
        assertThat(access.accept(patient.email(), token, ProfessionalAccessService.CONSENT_VERSION, choice)).isEqualTo(id);
    }

    @Test void summaryOnlyUsesHistoricalGoalsAndNeverReturnsTextOrPlan() throws Exception {
        long id = consent(professional, patient, false, true, false, false);
        PlanFixture old = plan(patient, "Comida anterior", 1, false, FIRST.minusDays(1), FIRST.plusDays(1));
        plan(patient, "Comida vigente", 3, true, FIRST.plusDays(1), null);
        note(patient, old, FIRST.minusDays(1), "Nota anterior no autorizada", 7);
        note(patient, old, FIRST, "Texto privado de la comida", 2);
        clock.now.set(BASE.plus(4, ChronoUnit.DAYS));
        read(professionalJwt, link(patient, id) + "/summary" + range(FIRST, FIRST.plusDays(2)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].date").value(FIRST.toString()))
            .andExpect(jsonPath("$[0].hasData").value(true))
            .andExpect(jsonPath("$[0].totalRecorded").value(2))
            .andExpect(jsonPath("$[0].totalGoal").value(1))
            .andExpect(jsonPath("$[1].totalGoal").value(3))
            .andExpect(jsonPath("$[1].hasData").value(false))
            .andExpect(jsonPath("$[2].hasData").value(false))
            .andExpect(content().string(not(containsString("Texto privado"))))
            .andExpect(content().string(not(containsString("noteText"))))
            .andExpect(content().string(not(containsString("habit"))))
            .andExpect(content().string(not(containsString("Comida vigente"))));
        absent(professionalJwt, link(patient, id) + "/plan");
        absent(professionalJwt, link(patient, id) + "/meal-records" + range(FIRST, FIRST));
        absent(professionalJwt, link(patient, id) + "/summary" + range(FIRST.minusDays(1), FIRST));
        absent(professionalJwt, link(patient, id) + "/summary" + range(FIRST, FIRST.plusDays(9)));
        absent(professionalJwt, link(patient, id) + "/summary" + range(FIRST.plusDays(1), FIRST));
    }

    @Test void explicitPlanAndRecordsExposeOnlyCorrectedFoodRecordsInAllowedRange() throws Exception {
        long id = consent(professional, patient, false, false, true, true);
        PlanFixture p = plan(patient, "Desayuno", 2, true, FIRST.minusDays(1), null);
        note(patient, p, FIRST.minusDays(1), "Secreto anterior", 8);
        note(patient, p, FIRST, "Anotación original: dos manzanas", 2);
        PlanFixture q = plan(unrelated, "Otro paciente", 9, true, FIRST.minusDays(1), null);
        note(unrelated, q, FIRST, "Texto ajeno", 9);
        clock.now.set(BASE.plus(3, ChronoUnit.DAYS));
        read(professionalJwt, link(patient, id) + "/plan")
            .andExpect(status().isOk()).andExpect(jsonPath("$.plan.meals[0].name").value("Desayuno"))
            .andExpect(jsonPath("$.plan.meals[0].portions[0].portions").value(2))
            .andExpect(content().string(not(containsString("noteText"))));
        read(professionalJwt, link(patient, id) + "/meal-records" + range(FIRST, FIRST.plusDays(1)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].noteText").value("Anotación original: dos manzanas"))
            .andExpect(jsonPath("$[0].items.length()").value(1))
            .andExpect(jsonPath("$[0].items[0].food").value("Manzana corregida"))
            .andExpect(jsonPath("$[0].items[0].portions").value(2))
            .andExpect(jsonPath("$[0].items[0].userDefined").value(true))
            .andExpect(content().string(not(containsString("Secreto anterior"))))
            .andExpect(content().string(not(containsString("Texto ajeno"))))
            .andExpect(content().string(not(containsString("Propuesta sin confirmar"))));
        absent(professionalJwt, link(patient, id) + "/summary" + range(FIRST, FIRST));
        absent(otherJwt, link(patient, id) + "/meal-records" + range(FIRST, FIRST));
        absent(professionalJwt, link(unrelated, id) + "/meal-records" + range(FIRST, FIRST));
        absent(professionalJwt, link(patient, id) + "/meal-records" + range(FIRST.minusDays(1), FIRST));
        access.revoke(patient.email(), id);
        absent(professionalJwt, link(patient, id) + "/plan");
        absent(professionalJwt, link(patient, id) + "/meal-records" + range(FIRST, FIRST));
    }

    @Test void emptyAuthorizedPatientIsNotConfusedWithDeniedAccessAndSuspensionTakesEffect() throws Exception {
        long id = consent(professional, patient, false, true, true, true);
        clock.now.set(BASE.plus(2, ChronoUnit.DAYS));
        read(professionalJwt, link(patient, id) + "/plan").andExpect(status().isOk()).andExpect(jsonPath("$.plan").value(org.hamcrest.Matchers.nullValue()));
        read(professionalJwt, link(patient, id) + "/meal-records" + range(FIRST, FIRST)).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(0));
        read(professionalJwt, link(patient, id) + "/summary" + range(FIRST, FIRST)).andExpect(status().isOk())
            .andExpect(jsonPath("$[0].hasData").value(false)).andExpect(jsonPath("$[0].hasPlan").value(false));
        jdbc.update("update professional_profiles set status='SUSPENDED' where user_id=?", professional.id());
        absent(professionalJwt, BASE_PATH);
        absent(professionalJwt, link(patient, id) + "/plan");
    }

    @TestConfiguration
    static class TimeConfiguration {
        @Bean @Primary ProfessionalAccessIntegrationTest.MutableClock readClock() {
            return new ProfessionalAccessIntegrationTest.MutableClock();
        }
    }
}
