package uy.miga.plans;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.LocalTime;
import java.util.List;

/** Propuesta de comidas en grupos estándar; no contiene configuración ni grupos privados del paciente. */
public record ProfessionalPlanProposal(@NotEmpty @Size(max=12) List<@NotNull @Valid Meal> meals) {
    public record Meal(
        @NotBlank @Size(max=100) String name,
        LocalTime suggestedTime,
        @Size(max=7) List<@NotNull @Min(1) @Max(7) Integer> weekdays,
        @NotEmpty @Size(max=6) List<@NotNull @Valid Portion> portions
    ) {}
    public record Portion(
        @NotBlank @Pattern(regexp="proteinas|cereales_tuberculos|frutas|lacteos|aceites_grasas|verduras") String standardKey,
        @NotNull @DecimalMin("0.0") @DecimalMax("10.0") @Digits(integer=2,fraction=1) BigDecimal portions
    ) {}
}
