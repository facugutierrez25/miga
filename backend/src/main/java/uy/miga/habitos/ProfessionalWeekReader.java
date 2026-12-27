package uy.miga.habitos;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import uy.miga.intake.ProfessionalNutritionTotals;
import uy.miga.plans.PlanService;
import uy.miga.registro.ProfessionalMealReader;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

/** Resumen exclusivamente alimentario con metas de la versión aplicable a cada día. */
@Service
@org.springframework.boot.autoconfigure.condition.ConditionalOnProperty(name = "app.professionals.enabled", havingValue = "true")
public class ProfessionalWeekReader {
    private final PlanService plans;
    private final ProfessionalNutritionTotals totals;
    private final ProfessionalMealReader meals;

    ProfessionalWeekReader(PlanService plans, ProfessionalNutritionTotals totals, ProfessionalMealReader meals) {
        this.plans = plans;
        this.totals = totals;
        this.meals = meals;
    }

    public record Day(LocalDate date, boolean hasData, boolean hasPlan, BigDecimal totalRecorded, BigDecimal totalGoal) {}

    @Transactional(propagation = Propagation.MANDATORY)
    public List<Day> summary(long userId, LocalDate from, LocalDate to) {
        var historical = plans.getPlansForRange(userId, from, to);
        var recorded = totals.forRange(userId, from, to);
        var datesWithNotes = meals.recordedDates(userId, from, to);
        var result = new ArrayList<Day>();
        for (LocalDate date = from; !date.isAfter(to); date = date.plusDays(1)) {
            var total = recorded.get(date);
            var plan = historical.get(date);
            // No mostrar una meta retroactivamente antes de existir el plan.
            boolean hasPlan = plan != null && !date.isBefore(plan.start());
            boolean hasData = total != null || datesWithNotes.contains(date);
            result.add(new Day(date, hasData, hasPlan,
                total == null ? BigDecimal.ZERO : total.portions(),
                hasPlan ? plan.totalGoal(date.getDayOfWeek()) : null));
        }
        return List.copyOf(result);
    }
}
