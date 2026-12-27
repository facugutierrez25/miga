package uy.miga.professionals;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import uy.miga.intake.ProfessionalNutritionTotals;
import uy.miga.plans.PlanRef;
import uy.miga.plans.PlanService;
import uy.miga.plans.ProfessionalPlanProposal;
import uy.miga.registro.ProfessionalMealReader;
import uy.miga.users.ProfessionalIdentityService;
import uy.miga.users.Role;

import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.util.*;

@Service
@ConditionalOnProperty(name="app.professionals.enabled", havingValue="true")
class ProfessionalProposalService {
    private static final int MAX_PER_DAY = 10;
    private final JdbcTemplate jdbc;
    private final ProfessionalAccessService access;
    private final ProfessionalIdentityService identities;
    private final PlanService plans;
    private final ProfessionalMealReader notes;
    private final ProfessionalNutritionTotals entries;
    private final Clock clock;

    ProfessionalProposalService(JdbcTemplate jdbc, ProfessionalAccessService access,
            ProfessionalIdentityService identities, PlanService plans, ProfessionalMealReader notes,
            ProfessionalNutritionTotals entries, Clock clock) {
        this.jdbc=jdbc; this.access=access; this.identities=identities; this.plans=plans;
        this.notes=notes; this.entries=entries; this.clock=clock;
    }

    record Created(long id) {}
    record ProposalSummary(long id, String professionalName, OffsetDateTime createdAt, OffsetDateTime expiresAt) {}
    record ProposalPage(List<ProposalSummary> proposals, Long nextCursor) {}
    // El paciente ve la propuesta inmutable; jamás se devuelve base/version ni información privada a quien propone.
    record ProposalDetail(long id, String professionalName, OffsetDateTime createdAt, OffsetDateTime expiresAt,
                          ProfessionalPlanProposal plan, boolean canAccept, String blockedReason) {}
    private record Row(long id, long consentId, long professionalId, long patientId, PlanRef base,
                       String status, OffsetDateTime createdAt, OffsetDateTime expiresAt) {}
    private record MealRow(int position, String name, LocalTime time, int days) {}

    private static final String ROWS = """
        select p.id,p.consent_id,c.professional_id,c.patient_id,p.base_plan_id,p.base_plan_version,
          p.status,p.created_at,p.expires_at
        from professional_plan_proposals p join professional_consents c on c.id=p.consent_id
        """;
    private static final RowMapper<Row> MAPPER=(rs,n)->new Row(rs.getLong("id"),rs.getLong("consent_id"),
        rs.getLong("professional_id"),rs.getLong("patient_id"),
        new PlanRef(rs.getObject("base_plan_id",Long.class),rs.getObject("base_plan_version",Long.class)),
        rs.getString("status"),rs.getObject("created_at",OffsetDateTime.class),rs.getObject("expires_at",OffsetDateTime.class));

    @Transactional
    Created propose(String email,long patientId,long consentId,ProfessionalPlanProposal proposal) {
        access.requireProposal(email,patientId,consentId);
        // Valida únicamente el contenido propuesto, independientemente de los grupos del paciente.
        plans.validateProfessionalProposal(proposal);
        var now=OffsetDateTime.now(clock);
        jdbc.update("""
            update professional_plan_proposals set status='EXPIRED',decided_at=?
            where consent_id=? and status='PENDING' and expires_at<=?
            """,now,consentId,now);
        long professionalId=actorId(email);
        accreditedName(professionalId);
        Long count=jdbc.queryForObject("""
            select count(*) from professional_plan_proposals p
              join professional_consents c on c.id=p.consent_id
            where c.professional_id=? and p.created_at>?
            """,Long.class,professionalId,now.minusDays(1));
        if (count==null || count>=MAX_PER_DAY || Boolean.TRUE.equals(jdbc.queryForObject("""
            select exists(select 1 from professional_plan_proposals where consent_id=? and status='PENDING')
            """,Boolean.class,consentId))) throw conflict();
        PlanRef base=plans.proposalBase(patientId);
        long id=jdbc.queryForObject("""
            insert into professional_plan_proposals(consent_id,base_plan_id,base_plan_version,status,created_at,expires_at)
              values (?,?,?,'PENDING',?,?) returning id
            """,Long.class,consentId,base.id(),base.version(),now,now.plusDays(7));
        int position=0;
        for (var meal:proposal.meals()) {
            jdbc.update("""
                insert into professional_proposed_meals(proposal_id,position,name,suggested_time,weekdays)
                values (?,?,?,?,?)
                """,id,++position,meal.name().strip(),meal.suggestedTime(),mask(meal.weekdays()));
            for (var part:meal.portions()) {
                jdbc.update("""
                    insert into professional_proposed_portions(proposal_id,position,standard_key,portions)
                    values (?,?,?,?)
                    """,id,position,part.standardKey(),part.portions());
            }
        }
        return new Created(id);
    }

    @Transactional
    ProposalPage list(String email,long after,int limit) {
        if (after<0 || limit<1 || limit>20) throw unavailable();
        long patientId=actorId(email);
        if (identities.lockPair(patientId,patientId).stream().noneMatch(i->i.id()==patientId &&
            i.email().equals(email)&&i.verified()&&i.role()==Role.PATIENT)) throw unavailable();
        // El listado solo entrega metadata propia. La apertura y la decisión validan con
        // locks de ambos usuarios, perfil y consentimiento, sin tomar locks desordenados en la página.
        List<Row> rows=jdbc.query(ROWS+"""
            join professional_profiles f on f.user_id=c.professional_id
            join users u on u.id=c.professional_id
            join professional_accreditations a on a.user_id=c.professional_id and a.status='APPROVED'
            where c.patient_id=? and p.id>? and c.revoked_at is null and c.can_propose_plan
              and p.status='PENDING' and p.expires_at>? and f.status='VERIFIED' and f.verified_at is not null
              and u.role='NUTRITIONIST' and u.email_verified
            order by p.id limit ?
            """,MAPPER,patientId,after,OffsetDateTime.now(clock),limit+1);
        var page=rows.subList(0,Math.min(limit,rows.size()));
        var names=legalNames(page.stream().map(Row::professionalId).toList());
        var summaries=page.stream().filter(r->names.containsKey(r.professionalId()))
            .map(r->new ProposalSummary(r.id(),names.get(r.professionalId()),r.createdAt(),r.expiresAt())).toList();
        return new ProposalPage(summaries,rows.size()>limit?page.getLast().id():null);
    }

    @Transactional
    ProposalDetail preview(String email,long proposalId) {
        Row row=lockPending(email,proposalId);
        ProfessionalPlanProposal proposal=content(row.id());
        String blocked=blocked(row,proposal);
        return new ProposalDetail(row.id(),accreditedName(row.professionalId()),row.createdAt(),row.expiresAt(),proposal,blocked==null,blocked);
    }

    @Transactional
    void accept(String email,long proposalId,boolean confirmed) {
        Row row=lockPending(email,proposalId);
        if (!confirmed) throw unavailable();
        ProfessionalPlanProposal proposal=content(row.id());
        // Serializa también con la escritura normal de notas/alimentos y versión del plan.
        plans.lockProposalBase(row.patientId(),row.base());
        String blocked=blocked(row,proposal);
        if (blocked!=null) throw conflict();
        plans.applyProfessionalProposal(email,row.patientId(),row.base(),proposal);
        close(row.id(),"ACCEPTED");
    }

    @Transactional
    void reject(String email,long proposalId) {
        Row row=lockPending(email,proposalId);
        close(row.id(),"REJECTED");
    }

    private void close(long id,String status) {
        if (jdbc.update("""
            update professional_plan_proposals set status=?,decided_at=?
            where id=? and status='PENDING'
            """,status,OffsetDateTime.now(clock),id)!=1) throw unavailable();
    }

    private String blocked(Row row,ProfessionalPlanProposal proposal) {
        if (!plans.proposalBase(row.patientId()).equals(row.base())) return "PLAN_CHANGED";
        if (!plans.proposalGroupsCompatible(row.patientId(),row.base(),proposal)) return "GROUPS_INCOMPATIBLE";
        LocalDate today=LocalDate.now(clock);
        if (notes.hasAnyRecordOn(row.patientId(),today) ||
            !entries.forRange(row.patientId(),today,today).isEmpty()) return "RECORDED_TODAY";
        return null;
    }

    private Row lockPending(String email,long id) {
        long patientId=actorId(email);
        Row prior=jdbc.query(ROWS+" where p.id=? and c.patient_id=?",MAPPER,id,patientId)
            .stream().findFirst().orElseThrow(ProfessionalProposalService::unavailable);
        var locked=identities.lockPair(prior.professionalId(),patientId);
        if (locked.stream().noneMatch(i->i.id()==patientId && i.email().equals(email) && i.verified() && i.role()==Role.PATIENT)
            || locked.stream().noneMatch(i->i.id()==prior.professionalId() && i.verified() && i.role()==Role.NUTRITIONIST))
            throw unavailable();
        if (jdbc.query("""
            select 1 from professional_profiles where user_id=? and status='VERIFIED' and verified_at is not null for update
            """,(rs,n)->rs.getInt(1),prior.professionalId()).isEmpty()) throw unavailable();
        accreditedName(prior.professionalId());
        if (jdbc.query("""
            select 1 from professional_consents where id=? and professional_id=? and patient_id=?
              and revoked_at is null and can_propose_plan for update
            """,(rs,n)->rs.getInt(1),prior.consentId(),prior.professionalId(),patientId).isEmpty()) throw unavailable();
        return jdbc.query(ROWS+"""
            where p.id=? and p.consent_id=? and p.status='PENDING' and p.expires_at>? for update of p
            """,MAPPER,id,prior.consentId(),OffsetDateTime.now(clock)).stream().findFirst()
            .orElseThrow(ProfessionalProposalService::unavailable);
    }

    private ProfessionalPlanProposal content(long id) {
        var meals=jdbc.query("""
            select position,name,suggested_time,weekdays from professional_proposed_meals
              where proposal_id=? order by position
            """,(rs,n)->new MealRow(rs.getInt(1),rs.getString(2),rs.getObject(3,LocalTime.class),rs.getInt(4)),id);
        if (meals.isEmpty()) throw unavailable();
        return new ProfessionalPlanProposal(meals.stream().map(m->new ProfessionalPlanProposal.Meal(m.name(),m.time(),
            days(m.days()),jdbc.query("""
                select standard_key,portions from professional_proposed_portions where proposal_id=? and position=?
                order by standard_key
                """,(rs,n)->new ProfessionalPlanProposal.Portion(rs.getString(1),rs.getBigDecimal(2)),id,m.position())))
            .toList());
    }

    private long actorId(String email) {
        if (email==null) throw unavailable();
        return identities.findId(email).orElseThrow(ProfessionalProposalService::unavailable);
    }
    // Nombre comprobado administrativamente, nunca el dato editable del perfil.
    private Map<Long,String> legalNames(List<Long> ids) {
        if (ids.isEmpty()) return Map.of();
        String placeholders=String.join(",",Collections.nCopies(ids.size(),"?"));
        Map<Long,String> names=new HashMap<>();
        jdbc.query("select user_id,legal_name from professional_accreditations where status='APPROVED' and user_id in ("+
            placeholders+")",rs->{ names.put(rs.getLong(1),rs.getString(2)); },ids.toArray());
        return Map.copyOf(names);
    }
    private String accreditedName(long id) {
        String name=legalNames(List.of(id)).get(id);
        if (name==null) throw unavailable();
        return name;
    }
    private static int mask(List<Integer> days) {
        if (days==null || days.isEmpty()) return 127;
        int result=0;
        for (int d:days) result|=1<<(d-1);
        return result;
    }
    private static List<Integer> days(int mask) {
        List<Integer> result=new ArrayList<>();
        for(int i=1;i<=7;i++) if((mask&(1<<(i-1)))!=0) result.add(i);
        return List.copyOf(result);
    }
    private static ResponseStatusException unavailable() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND,"Propuesta no disponible.");
    }
    private static ResponseStatusException conflict() {
        return new ResponseStatusException(HttpStatus.CONFLICT,"No se pudo completar la operación.");
    }
}
