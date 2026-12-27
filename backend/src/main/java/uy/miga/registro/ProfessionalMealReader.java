package uy.miga.registro;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import uy.miga.intake.EntryOrigin;
import uy.miga.intake.FoodEntryFacade;
import uy.miga.plans.PlanService;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.*;
import java.util.stream.Collectors;

/** Lectura de registros alimentarios, sin reinterpretar ni escribir. */
@Service
@org.springframework.boot.autoconfigure.condition.ConditionalOnProperty(name = "app.professionals.enabled", havingValue = "true")
public class ProfessionalMealReader {
    private final MealNoteRepository notes;
    private final FoodEntryFacade entries;
    private final PlanService plans;
    private final JdbcTemplate jdbc;

    ProfessionalMealReader(MealNoteRepository notes, FoodEntryFacade entries, PlanService plans, JdbcTemplate jdbc) {
        this.notes = notes;
        this.entries = entries;
        this.plans = plans;
        this.jdbc = jdbc;
    }

    public record MealRecord(LocalDate date, String meal, String noteText, List<ConfirmedItem> items) {}
    public record ConfirmedItem(String food, double quantity, String unit, String group, BigDecimal portions,
                                String origin, String ruleType, boolean userDefined) {}
    private record Key(LocalDate date, Long mealId) {}

    // Solo para la confirmación del propio paciente: no cargar textos de hoy.
    @Transactional(propagation = Propagation.MANDATORY)
    public boolean hasAnyRecordOn(long userId, LocalDate date) {
        return Boolean.TRUE.equals(jdbc.queryForObject(
            "select exists(select 1 from meal_notes where user_id=? and fecha=?)",
            Boolean.class, userId, date));
    }

    // El resumen conoce únicamente si la persona registró una nota. No carga sus textos.
    @Transactional(propagation = Propagation.MANDATORY)
    public Set<LocalDate> recordedDates(long userId, LocalDate from, LocalDate to) {
        return Set.copyOf(jdbc.query("""
            select distinct fecha from meal_notes where user_id = ? and fecha between ? and ?
              and texto ~ '[^[:space:]]'
            """, (rs, n) -> rs.getObject(1, LocalDate.class), userId, from, to));
    }

    // Solo invocar tras validar consentimiento/rango; no invoca al intérprete ni consulta hábitos.
    @Transactional(propagation = Propagation.MANDATORY)
    public List<MealRecord> forRange(long userId, LocalDate from, LocalDate to) {
        var mealNotes = notes.findByUserIdAndDateBetween(userId, from, to);
        var foods = entries.findByUserIdAndDateRange(userId, from, to);
        var byNote = mealNotes.stream().collect(Collectors.toMap(n -> new Key(n.getDate(), n.getMealId()), n -> n));
        var byMeal = foods.stream().collect(Collectors.groupingBy(f -> new Key(f.date(), f.mealId())));
        Set<Key> keys = new HashSet<>(byNote.keySet());
        keys.addAll(byMeal.keySet());
        var mealNames = plans.ownedMealNames(userId, keys.stream().map(Key::mealId).collect(Collectors.toSet()));
        var groupNames = plans.ownedGroupNames(userId, foods.stream().map(FoodEntryFacade.EntryData::foodGroupId)
            .filter(Objects::nonNull).collect(Collectors.toSet()));

        return keys.stream().filter(k -> mealNames.containsKey(k.mealId()))
            .sorted(Comparator.comparing(Key::date).thenComparing(Key::mealId))
            .map(k -> {
                var note = byNote.get(k);
                var confirmed = byMeal.getOrDefault(k, List.of()).stream()
                    .filter(ProfessionalMealReader::confirmed)
                    // Solo grupos propios; si un dato legado apunta afuera, no exponerlo.
                    .filter(f -> f.foodGroupId() == null || groupNames.containsKey(f.foodGroupId()))
                    .map(f -> new ConfirmedItem(f.food(), f.quantity(), f.unit(),
                        f.foodGroupId() == null ? null : groupNames.get(f.foodGroupId()), f.portions(),
                        f.origin(), f.ruleType(), EntryOrigin.USER.equals(f.origin())))
                    .toList();
                return new MealRecord(k.date(), mealNames.get(k.mealId()), note == null ? null : note.getText(), confirmed);
            }).filter(m -> (m.noteText() != null && !m.noteText().isBlank()) || !m.items().isEmpty()).toList();
    }

    private static boolean confirmed(FoodEntryFacade.EntryData item) {
        // Las menciones desconocidas, estimaciones y preguntas pendientes no son
        // ingestas confirmadas; el texto original queda disponible para revisarlas.
        boolean known = item.origin() == null || EntryOrigin.RULE.equals(item.origin()) ||
            EntryOrigin.USER.equals(item.origin()) || EntryOrigin.RESPONSE.equals(item.origin()) ||
            ("IA".equals(item.origin()) && item.resolved());
        return known && !Boolean.TRUE.equals(item.uncertain()) &&
            (!"PREGUNTAR".equals(item.ruleType()) || EntryOrigin.RESPONSE.equals(item.origin()) || EntryOrigin.USER.equals(item.origin()));
    }
}
