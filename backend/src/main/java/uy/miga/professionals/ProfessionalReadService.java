package uy.miga.professionals;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.annotation.Isolation;
import uy.miga.habitos.ProfessionalWeekReader;
import uy.miga.plans.PlanService;
import uy.miga.plans.ProfessionalPlanView;
import uy.miga.registro.ProfessionalMealReader;

import java.time.LocalDate;
import java.util.List;

@Service
@ConditionalOnProperty(name = "app.professionals.enabled", havingValue = "true")
class ProfessionalReadService {
    private final ProfessionalAccessService access;
    private final PlanService plans;
    private final ProfessionalWeekReader weeks;
    private final ProfessionalMealReader meals;

    ProfessionalReadService(ProfessionalAccessService access, PlanService plans,
                            ProfessionalWeekReader weeks, ProfessionalMealReader meals) {
        this.access = access;
        this.plans = plans;
        this.weeks = weeks;
        this.meals = meals;
    }

    // No usar readOnly=true: la autorización mantiene locks de usuario/perfil/vínculo.
    // Cada reader proyecta los mínimos datos permitidos dentro de esta transacción.
    // Snapshot consistente: una edición simultánea no mezcla texto viejo e ítems nuevos.
    // Si el vínculo cambia mientras se adquieren los locks, PostgreSQL aborta la
    // transacción y el controlador falla cerrado, sin entregar la lectura.
    @Transactional(isolation = Isolation.REPEATABLE_READ)
    ProfessionalAccessService.PatientPage patients(String email, long after, int limit) {
        return access.listLinks(email, after, limit);
    }

    @Transactional(isolation = Isolation.REPEATABLE_READ)
    ProfessionalAccessService.PatientLink patient(String email, long patientId, long consentId) {
        return access.requireLink(email, patientId, consentId);
    }

    record CurrentPlan(ProfessionalPlanView plan) {}

    @Transactional(isolation = Isolation.REPEATABLE_READ)
    CurrentPlan currentPlan(String email, long patientId, long consentId) {
        access.requireCurrentPlan(email, patientId, consentId);
        return new CurrentPlan(plans.professionalCurrentPlan(patientId).orElse(null));
    }

    @Transactional(isolation = Isolation.REPEATABLE_READ)
    List<ProfessionalWeekReader.Day> summary(String email, long patientId, long consentId, LocalDate from, LocalDate to) {
        access.requireSummary(email, patientId, consentId, from, to);
        return weeks.summary(patientId, from, to);
    }

    @Transactional(isolation = Isolation.REPEATABLE_READ)
    List<ProfessionalMealReader.MealRecord> mealRecords(String email, long patientId, long consentId, LocalDate from, LocalDate to) {
        access.requireMealRecords(email, patientId, consentId, from, to);
        return meals.forRange(patientId, from, to);
    }
}
