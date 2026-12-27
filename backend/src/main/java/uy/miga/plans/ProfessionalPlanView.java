package uy.miga.plans;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;

/** Solo estructura alimentaria del plan vigente; sin hábitos, reglas privadas ni historia. */
public record ProfessionalPlanView(LocalDate createdAt, String mode, List<Meal> meals) {
    public record Meal(String name, LocalTime suggestedTime, List<Integer> weekdays, List<Portion> portions) {}
    public record Portion(String group, BigDecimal portions) {}
}
