package uy.miga.intake;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Map;
import java.util.stream.Collectors;

/** Proyección agregada; no consulta alimento, texto, reglas ni otros campos. */
@Service
@org.springframework.boot.autoconfigure.condition.ConditionalOnProperty(name = "app.professionals.enabled", havingValue = "true")
public class ProfessionalNutritionTotals {
    private final JdbcTemplate jdbc;

    ProfessionalNutritionTotals(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public record DayTotal(LocalDate date, BigDecimal portions) {}

    // Misma suma de porciones persistidas por grupo que Semana; cualquier entrada
    // persistida hace que exista una fila (diferente de un día sin registro).
    @Transactional(propagation = Propagation.MANDATORY)
    public Map<LocalDate, DayTotal> forRange(long userId, LocalDate from, LocalDate to) {
        return jdbc.query("""
            select date, coalesce(sum(porciones) filter (where food_group_id is not null), 0)
            from food_entries where user_id = ? and date between ? and ? group by date
            """, (rs, n) -> new DayTotal(rs.getObject(1, LocalDate.class), rs.getBigDecimal(2)),
            userId, from, to).stream().collect(Collectors.toMap(DayTotal::date, row -> row));
    }
}
