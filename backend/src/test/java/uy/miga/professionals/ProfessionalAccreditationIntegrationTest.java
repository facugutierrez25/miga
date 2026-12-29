package uy.miga.professionals;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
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

import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {"app.professionals.enabled=true","app.professionals.accreditation-enabled=true","app.professionals.beta-admission-enabled=true","app.professionals.internal-preview-account=999999999:internal-preview@example.test"})
@ActiveProfiles("test")
class ProfessionalAccreditationIntegrationTest {
    private static final String PATH = "/api/v1/professional/accreditation";
    private static final String PASSWORD = "Test1234!";
    @Autowired JdbcTemplate jdbc;
    @Autowired PasswordEncoder encoder;
    @Autowired WebApplicationContext context;
    @Autowired FilterChainProxy security;
    private final ObjectMapper json = new ObjectMapper();
    private MockMvc mvc;
    private final java.util.Map<Long,String> invitations = new java.util.HashMap<>();
    record Account(long id,String email,String jwt) {}

    @BeforeEach void setup() {
        mvc = MockMvcBuilders.webAppContextSetup(context).addFilters(security).build();
    }
    private Account account(String role) throws Exception {
        String email = UUID.randomUUID()+"@example.test";
        long id = jdbc.queryForObject("""
            insert into users(email,password_hash,role,email_verified,first_name,last_name)
            values (?,?,?,true,'Perfil','Editable') returning id
            """,Long.class,email,encoder.encode(PASSWORD),role);
        String response=mvc.perform(post("/api/v1/users/login").contentType(MediaType.APPLICATION_JSON)
            .content(json.writeValueAsString(Map.of("email",email,"password",PASSWORD))))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return new Account(id,email,json.readTree(response).path("token").asText());
    }
    private ResultActions getAs(Account who,String path) throws Exception {
        return mvc.perform(get(path).header(HttpHeaders.AUTHORIZATION,"Bearer "+who.jwt()));
    }
    private ResultActions postAs(Account who,String path,Object body) throws Exception {
        return mvc.perform(post(path).header(HttpHeaders.AUTHORIZATION,"Bearer "+who.jwt())
            .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body)));
    }
    private ResultActions submit(Account who,String number) throws Exception {
        String token=invitations.get(who.id());
        String state=jdbc.queryForObject("select coalesce((select status from professional_accreditations where user_id=?),'NONE')",String.class,who.id());
        if(token==null || "DENIED".equals(state)) {
            if("DENIED".equals(state) && Boolean.TRUE.equals(jdbc.queryForObject(
                "select reviewed_at <= now()-interval '24 hours' from professional_accreditations where user_id=?",Boolean.class,who.id()))) {
                token=null;
            }
            if(token==null) {
                token=issue(account("ADMIN"),who.email());
                invitations.put(who.id(),token);
            }
        }
        return postAs(who,PATH,Map.of("legalName","Nombre Acreditado","registrationNumber",number,"invitationToken",token));
    }
    private String issue(Account admin,String email) throws Exception {
        return json.readTree(postAs(admin,PATH+"/admin/beta/issue",Map.of("email",email))
            .andExpect(status().isOk()).andExpect(header().string(HttpHeaders.CACHE_CONTROL,containsString("no-store")))
            .andReturn().getResponse().getContentAsString()).path("token").asText();
    }
    private Map<String,Object> approve(Account target,long revision,boolean msp,boolean holder) {
        return Map.of("subjectId",target.id(),"revision",revision,"action","APPROVE","mspChecked",msp,"holderChecked",holder);
    }
    private String role(Account account) {
        return jdbc.queryForObject("select role from users where id=?",String.class,account.id());
    }
    private void absent(ResultActions response) throws Exception {
        response.andExpect(status().isNotFound()).andExpect(header().string(HttpHeaders.CACHE_CONTROL,containsString("no-store")))
            .andExpect(jsonPath("$.error").value("Solicitud profesional no disponible."));
    }
    @Test void internalPreviewDoesNotGrantAnyProfessionalOrAdministrativePermission() throws Exception {
        long id=999999999L;
        String email="internal-preview@example.test";
        jdbc.update("""
            insert into users(id,email,password_hash,role,email_verified,first_name,last_name)
            overriding system value values (?,?,?,'PATIENT',true,'Ejemplo','Interno')
            """,id,email,encoder.encode(PASSWORD));
        try {
            String response=mvc.perform(post("/api/v1/users/login").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("email",email,"password",PASSWORD))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
            Account internal=new Account(id,email,json.readTree(response).path("token").asText());
            getAs(internal,PATH).andExpect(status().isOk()).andExpect(jsonPath("$.internalPreview").value(true))
                .andExpect(jsonPath("$.status").value("NONE")).andExpect(jsonPath("$.membership").value("FREE"));
            getAs(account("PATIENT"),PATH).andExpect(jsonPath("$.internalPreview").value(false));
            getAs(internal,"/api/v1/professional/patients").andExpect(status().isNotFound());
            getAs(internal,"/api/v1/professional/trial").andExpect(status().isNotFound());
            absent(postAs(internal,PATH+"/admin/beta/list",Map.of("after",0)));
            absent(postAs(internal,PATH,Map.of("legalName","Nombre Interno","registrationNumber","TEST123")));
            assertThat(role(internal)).isEqualTo("PATIENT");
            assertThat(jdbc.queryForObject("select count(*) from professional_profiles where user_id=?",Long.class,id)).isZero();
        } finally {
            jdbc.update("delete from users where id=?",id);
        }
    }

    @Test void demoWorkspaceOnlyInternalAccountOrEffectiveAdminCanReadAndEdit() throws Exception {
        String path="/api/v1/professional/demo";
        long id=999999999L;
        String email="internal-preview@example.test";
        jdbc.update("insert into users(id,email,password_hash,role,email_verified) overriding system value values (?,?,?,'PATIENT',true)",
            id,email,encoder.encode(PASSWORD));
        try {
            String response=mvc.perform(post("/api/v1/users/login").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("email",email,"password",PASSWORD))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
            var internal=new Account(id,email,json.readTree(response).path("token").asText());
            var person=account("PATIENT");
            var operator=account("PATIENT");
            jdbc.update("insert into professional_admin_capabilities(user_id) values (?)",operator.id());
            long revision=jdbc.queryForObject("select revision from professional_demo_workspace where id=1",Long.class);
            var payload=Map.of("people",java.util.List.of(Map.of("name","Persona Ficticia",
                "meals",java.util.List.of(Map.of("name","Desayuno","time","08:00","portions",java.util.List.of(Map.of("group","Frutas","portions",1)))),
                "records",java.util.List.of(Map.of("dayAgo",0,"mealIndex",0,"note","Ejemplo","items",java.util.List.of(Map.of("food","Manzana","quantity",1,"unit","u","group","Frutas","portions",1)))))),
                "metrics",Map.of("accounts",20,"verified",15,"professionals",2,"linked",5,"weekly",java.util.List.of(1,2,3,4)));
            String body=json.writeValueAsString(Map.of("revision",revision,"data",payload));
            mvc.perform(get(path)).andExpect(status().isUnauthorized());
            getAs(person,path).andExpect(status().isNotFound());
            mvc.perform(put(path).header(HttpHeaders.AUTHORIZATION,"Bearer "+person.jwt()).contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isNotFound());
            getAs(internal,path).andExpect(status().isOk()).andExpect(header().string(HttpHeaders.CACHE_CONTROL,containsString("no-store")));
            getAs(operator,path).andExpect(status().isOk());
            mvc.perform(put(path).header(HttpHeaders.AUTHORIZATION,"Bearer "+internal.jwt()).contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isOk()).andExpect(jsonPath("$.revision").value(revision+1));
            getAs(operator,path).andExpect(jsonPath("$.data.people[0].name").value("Persona Ficticia"));
            mvc.perform(put(path).header(HttpHeaders.AUTHORIZATION,"Bearer "+operator.jwt()).contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isConflict());
            mvc.perform(put(path).header(HttpHeaders.AUTHORIZATION,"Bearer "+operator.jwt()).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("revision",revision+1,"data",Map.of("people",java.util.List.of(),"metrics",payload.get("metrics"))))))
                .andExpect(status().isBadRequest());
            assertThat(jdbc.queryForObject("select revision from professional_demo_workspace where id=1",Long.class)).isEqualTo(revision+1);
            getAs(internal,"/api/v1/professional/admin/overview").andExpect(status().isNotFound());
            getAs(internal,"/api/v1/professional/patients").andExpect(status().isNotFound());
            assertThat(role(internal)).isEqualTo("PATIENT");
            jdbc.update("update users set email_verified=false where id=?",id);
            getAs(internal,path).andExpect(status().is4xxClientError());
        } finally {
            jdbc.update("update professional_demo_workspace set revision=0,payload=null where id=1");
            jdbc.update("delete from users where id=?",id);
        }
    }

    @Test void closedAdmissionRequiresValidEmailBoundLinkAndDelegatedAdminRemainsFree() throws Exception {
        Account applicant=account("PATIENT"), wrong=account("PATIENT"), operator=account("PATIENT");
        Map<String,Object> data=Map.of("legalName","Nombre Acreditado","registrationNumber","TEST"+applicant.id());
        absent(postAs(applicant,PATH,data));
        absent(postAs(operator,PATH+"/admin/beta/issue",Map.of("email",applicant.email())));
        jdbc.update("insert into professional_admin_capabilities(user_id) values (?)",operator.id());
        assertThat(role(operator)).isEqualTo("PATIENT");
        getAs(operator,PATH).andExpect(jsonPath("$.status").value("ADMIN")).andExpect(jsonPath("$.membership").value("FREE"));
        getAs(operator,"/api/v1/professional/patients").andExpect(status().isNotFound());
        String first=issue(operator,applicant.email());
        var claim=Map.of("legalName","Nombre Acreditado","registrationNumber","TEST"+applicant.id(),"invitationToken",first);
        absent(postAs(wrong,PATH,claim));
        long id=jdbc.queryForObject("select id from professional_beta_invitations where token_hash=?",Long.class,
            context.getBean(ProfessionalInvitationTokenCodec.class).hash(first));
        jdbc.update("update professional_beta_invitations set created_at=now()-interval '9 days',expires_at=now()-interval '1 day' where id=?",id);
        absent(postAs(applicant,PATH,claim));
        String next=issue(operator,applicant.email());
        var valid=Map.of("legalName","Nombre Acreditado","registrationNumber","TEST"+applicant.id(),"invitationToken",next);
        postAs(applicant,PATH,valid).andExpect(status().isOk()).andExpect(jsonPath("$.membership").value("FREE"));
        assertThat(role(applicant)).isEqualTo("PATIENT");
        assertThat(jdbc.queryForObject("select count(*) from professional_trials where professional_id=?",Long.class,applicant.id())).isZero();
        long nextId=jdbc.queryForObject("select id from professional_beta_invitations where claimant_id=? and status='CLAIMED'",Long.class,applicant.id());
        absent(postAs(wrong,PATH,valid));
        postAs(operator,PATH+"/admin/beta/revoke",Map.of("id",nextId)).andExpect(status().isNoContent());
        absent(postAs(operator,PATH+"/admin/review",approve(applicant,1,true,true)));
        absent(postAs(applicant,PATH,valid));
        jdbc.update("update users set email_verified=false where id=?",operator.id());
        assertThat(jdbc.queryForObject("select count(*) from professional_admin_capabilities where user_id=?",Long.class,operator.id())).isZero();
        jdbc.update("update users set email_verified=true where id=?",operator.id());
        absent(postAs(operator,PATH+"/admin/beta/list",Map.of("after",0)));
        assertThat(role(operator)).isEqualTo("PATIENT");
    }
    @Test void applicantCancellationConsumesLinkAndCannotBeApproved() throws Exception {
        Account applicant=account("PATIENT"), admin=account("ADMIN");
        String link=issue(admin,applicant.email());
        var data=Map.of("legalName","Nombre Acreditado","registrationNumber","TEST"+applicant.id(),"invitationToken",link);
        postAs(applicant,PATH,data).andExpect(status().isOk());
        postAs(applicant,PATH+"/cancel",Map.of()).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("CANCELLED"));
        absent(postAs(admin,PATH+"/admin/review",approve(applicant,1,true,true)));
        absent(postAs(applicant,PATH,data));
        String fresh=issue(admin,applicant.email());
        postAs(applicant,PATH,Map.of("legalName","Nombre Nuevo","registrationNumber","TEST9","invitationToken",fresh))
            .andExpect(status().isOk()).andExpect(jsonPath("$.revision").value(3));
        absent(postAs(admin,PATH+"/admin/review",approve(applicant,1,true,true)));
        assertThat(role(applicant)).isEqualTo("PATIENT");
    }
    @Test void requestDoesNotPromoteAndOnlyEffectiveAdminCanApproveWithBothChecks() throws Exception {
        Account applicant=account("PATIENT"), admin=account("ADMIN"), stranger=account("PATIENT");
        mvc.perform(get(PATH)).andExpect(status().isUnauthorized());
        getAs(applicant,PATH).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("NONE"));
        submit(applicant,"TEST-"+applicant.id()).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("PENDING"))
            .andExpect(jsonPath("$.revision").value(1)).andExpect(header().string(HttpHeaders.CACHE_CONTROL,containsString("no-store")));
        submit(applicant,"TEST-"+applicant.id()).andExpect(status().isOk()).andExpect(jsonPath("$.revision").value(1));
        assertThat(role(applicant)).isEqualTo("PATIENT");
        getAs(stranger,PATH).andExpect(jsonPath("$.status").value("NONE"));
        absent(postAs(applicant,PATH+"/admin/review",approve(applicant,1,true,true)));
        absent(postAs(stranger,PATH+"/admin/list",Map.of("after",0)));
        absent(postAs(admin,PATH+"/admin/review",approve(applicant,1,false,true)));
        absent(postAs(admin,PATH+"/admin/review",approve(applicant,1,true,false)));
        jdbc.update("update users set role='PATIENT' where id=?",admin.id());
        absent(postAs(admin,PATH+"/admin/review",approve(applicant,1,true,true)));
        jdbc.update("update users set role='ADMIN' where id=?",admin.id());
        getAs(admin,PATH).andExpect(jsonPath("$.status").value("ADMIN"));
        postAs(admin,PATH+"/admin/review",approve(applicant,1,true,true)).andExpect(status().isNoContent());
        absent(postAs(admin,PATH+"/admin/review",approve(applicant,1,true,true)));
        assertThat(role(applicant)).isEqualTo("NUTRITIONIST");
        assertThat(jdbc.queryForObject("select count(*) from professional_trials where professional_id=?",Long.class,applicant.id())).isEqualTo(1);
        assertThat(jdbc.queryForObject("select grant_kind from professional_trials where professional_id=?",String.class,applicant.id())).isEqualTo("BETA_INDEFINITE");
        getAs(applicant,PATH).andExpect(jsonPath("$.status").value("APPROVED")).andExpect(jsonPath("$.legalName").value("Nombre Acreditado"));
        jdbc.update("update users set first_name='Otro',last_name='Nombre' where id=?",applicant.id());
        getAs(applicant,PATH).andExpect(jsonPath("$.legalName").value("Nombre Acreditado"));
        // El nombre publicado en invitación no depende del perfil editable.
        Account patient=account("PATIENT");
        postAs(applicant,"/api/v1/professional/invitations",Map.of("email",patient.email())).andExpect(status().isAccepted());
        String invitation=jdbc.queryForObject("select nonce from professional_invitations where professional_id=?",String.class,applicant.id());
        ProfessionalInvitationTokenCodec codec=context.getBean(ProfessionalInvitationTokenCodec.class);
        postAs(patient,"/api/v1/professional/invitations/preview",Map.of("token",codec.token(invitation)))
            .andExpect(status().isOk()).andExpect(jsonPath("$.professionalName").value("Nombre Acreditado"));
        postAs(admin,PATH+"/admin/review",Map.of("subjectId",applicant.id(),"revision",2,"action","SUSPEND",
            "reason","ACCESS_REVIEW","mspChecked",false,"holderChecked",false)).andExpect(status().isNoContent());
        assertThat(role(applicant)).isEqualTo("PATIENT");
        getAs(applicant,PATH).andExpect(jsonPath("$.status").value("SUSPENDED"));
        assertThat(jdbc.queryForObject("select status from professional_invitations where professional_id=?",String.class,applicant.id())).isEqualTo("CANCELLED");
        assertThat(jdbc.queryForObject("select count(*) from email_outbox where user_id=? and job_type='PROFESSIONAL_INVITE'",Long.class,applicant.id())).isZero();
        getAs(applicant,"/api/v1/professional/patients").andExpect(status().isNotFound());
        getAs(applicant,"/api/v1/users/me").andExpect(status().isOk()).andExpect(jsonPath("$.firstName").value("Otro"));
        absent(submit(applicant,"TEST"+applicant.id()));
        assertThat(jdbc.queryForList("select action from professional_accreditation_events where subject_id=? order by revision",String.class,applicant.id()))
            .containsExactly("REQUEST","APPROVE","SUSPEND");
    }
    @Test void deniedRequestCanOnlyBeResubmittedAfterCooldownAndDecisionsAreVersioned() throws Exception {
        Account applicant=account("PATIENT"), admin=account("ADMIN");
        submit(applicant,"TEST"+applicant.id()).andExpect(status().isOk());
        postAs(admin,PATH+"/admin/review",Map.of("subjectId",applicant.id(),"revision",1,"action","DENY",
            "reason","MSP_NOT_CONFIRMED","mspChecked",false,"holderChecked",false)).andExpect(status().isNoContent());
        assertThat(role(applicant)).isEqualTo("PATIENT");
        getAs(applicant,PATH).andExpect(jsonPath("$.status").value("DENIED"));
        absent(submit(applicant,"TEST"+applicant.id()));
        jdbc.update("update professional_accreditations set reviewed_at=now()-interval '2 days' where user_id=?",applicant.id());
        submit(applicant,"TEST"+applicant.id()).andExpect(status().isOk()).andExpect(jsonPath("$.revision").value(3));
        absent(postAs(admin,PATH+"/admin/review",approve(applicant,1,true,true)));
        postAs(admin,PATH+"/admin/review",approve(applicant,3,true,true)).andExpect(status().isNoContent());
    }
    @Test void duplicatePublicRegistrationCannotBeApprovedConcurrently() throws Exception {
        Account first=account("PATIENT"), second=account("PATIENT"), admin1=account("ADMIN"), admin2=account("ADMIN");
        String number="TEST"+first.id();
        submit(first,number).andExpect(status().isOk());
        submit(second,number).andExpect(status().isOk());
        var barrier=new CyclicBarrier(2);
        try(var exec=Executors.newVirtualThreadPerTaskExecutor()) {
            var a=exec.submit(()->{barrier.await(5,TimeUnit.SECONDS);return postAs(admin1,PATH+"/admin/review",approve(first,1,true,true)).andReturn().getResponse().getStatus();});
            var b=exec.submit(()->{barrier.await(5,TimeUnit.SECONDS);return postAs(admin2,PATH+"/admin/review",approve(second,1,true,true)).andReturn().getResponse().getStatus();});
            assertThat(java.util.List.of(a.get(10,TimeUnit.SECONDS),b.get(10,TimeUnit.SECONDS))).containsExactlyInAnyOrder(204,404);
        }
        assertThat(jdbc.queryForObject("select count(*) from professional_accreditations where registration_number=? and status='APPROVED'",Long.class,number)).isEqualTo(1);
    }
    @Test void unverifiedAccountsAndAccountWithActivePatientLinkCannotBeApproved() throws Exception {
        Account applicant=account("PATIENT"), admin=account("ADMIN"), pro=account("PATIENT");
        submit(pro,"TEST"+pro.id()).andExpect(status().isOk());
        postAs(admin,PATH+"/admin/review",approve(pro,1,true,true)).andExpect(status().isNoContent());
        postAs(pro,"/api/v1/professional/invitations",Map.of("email",applicant.email())).andExpect(status().isAccepted());
        String nonce=jdbc.queryForObject("select nonce from professional_invitations where professional_id=?",String.class,pro.id());
        String token=context.getBean(ProfessionalInvitationTokenCodec.class).token(nonce);
        postAs(applicant,"/api/v1/professional/invitations/accept",Map.of("token",token,"consentVersion",ProfessionalAccessService.CONSENT_VERSION,
            "proposePlan",false,"weekSummary",false,"mealRecords",false,"currentPlan",false)).andExpect(status().isOk());
        submit(applicant,"TEST"+applicant.id()).andExpect(status().isOk());
        absent(postAs(admin,PATH+"/admin/review",approve(applicant,1,true,true)));
        jdbc.update("update users set email_verified=false where id=?",applicant.id());
        absent(getAs(applicant,PATH));
        assertThat(role(applicant)).isEqualTo("PATIENT");
        assertThat(jdbc.queryForObject("select count(*) from professional_consents where patient_id=? and revoked_at is null",Long.class,applicant.id())).isEqualTo(1);
    }
}
