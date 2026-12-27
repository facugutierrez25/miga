package uy.miga.plans;

import org.springframework.stereotype.Service;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.transaction.annotation.Transactional;
import uy.miga.users.UserService;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import jakarta.persistence.EntityManager;
import java.text.Normalizer;
import java.time.Clock;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

@Service
public class PlanService {

    private static final List<Object[]> DEFAULT_GROUPS = List.of(
        new Object[]{"Proteínas", "PRO", 1, "proteinas"},
        new Object[]{"Cereales",  "CER", 2, "cereales_tuberculos"},
        new Object[]{"Frutas",    "FRU", 3, "frutas"},
        new Object[]{"Lácteos",   "LAC", 4, "lacteos"},
        new Object[]{"Grasas",    "GRA", 5, "aceites_grasas"},
        new Object[]{"Verduras",  "VER", 6, "verduras"}
    );

    static final Map<String, String> ABBR_TO_STANDARD_KEY = Map.of(
        "PRO", "proteinas",
        "CER", "cereales_tuberculos",
        "PAN", "panificados",
        "VER", "verduras",
        "FRU", "frutas",
        "LAC", "lacteos",
        "HUE", "huevos",
        "GRA", "aceites_grasas",
        "DUL", "dulces"
    );

    private final EntityManager entityManager;

    private final PlansRepository plansRepository;
    private final PlanFoodGroupRepository groupRepository;
    private final MealRepository mealRepository;
    private final UserService userService;
    private final ApplicationEventPublisher events;
    private final Clock clock;

    PlanService(PlansRepository plansRepository,
                PlanFoodGroupRepository groupRepository,
                MealRepository mealRepository,
                UserService userService, ApplicationEventPublisher events, EntityManager entityManager, Clock clock) {
        this.clock = clock;
        this.entityManager = entityManager;
        this.events = events;
        this.plansRepository = plansRepository;
        this.groupRepository = groupRepository;
        this.mealRepository = mealRepository;
        this.userService = userService;
    }

    @Transactional(readOnly = true)
    public Long getCurrentPlanId(String email) {
        Long userId = userService.findUserIdByEmail(email);
        return plansRepository.findByUserIdAndCurrentTrue(userId)
            .map(Plan::getId)
            .orElseThrow(PlanNotFoundException::new);
    }

    @Transactional(readOnly = true, noRollbackFor = PlanNotFoundException.class)
    public Long getPlanIdForDate(Long userId, LocalDate date) {
        return plansRepository.findActiveOnDate(userId, date, clock.getZone().getId())
            .or(() -> plansRepository.findOldestByUserId(userId))
            .map(Plan::getId)
            .orElseThrow(PlanNotFoundException::new);
    }

    @Transactional(readOnly = true)
    PlanDto getMyPlan(String email) {
        Long userId = userService.findUserIdByEmail(email);
        Plan plan = plansRepository.findByUserIdAndCurrentTrue(userId)
            .orElseThrow(PlanNotFoundException::new);
        return toDto(plan);
    }

    @Transactional(readOnly = true)
    PlanDto getMyPlanForDate(String email, LocalDate date) {
        Long userId = userService.findUserIdByEmail(email);
        Long planId = getPlanIdForDate(userId, date);
        return toDto(plansRepository.findById(planId).orElseThrow(PlanNotFoundException::new));
    }

    @Transactional
    PlanDto saveMyPlan(String email, PlanSaveDto dto) {
        validatePortions(dto);
        Long userId = userService.findUserIdByEmail(email);

        var existing = plansRepository.lockCurrentByUserId(userId)
            .or(() -> plansRepository.lockCurrentByUserId(userId));
        // Con un plan vigente, la versión es obligatoria: sin ella el cliente cree que está
        // creando el primer plan y otro ya lo creó. Sin plan vigente, una versión indica un
        // cliente desactualizado. La creación concurrente la frena el índice único de V23.
        if (existing.isEmpty() && dto.clientVersion() != null) {
            throw new PlanConflictException();
        }
        if (existing.isPresent()) {
            Plan old = existing.get();
            if (!old.getVersion().equals(dto.clientVersion())) {
                throw new PlanConflictException();
            }
            if (!planChanged(old, dto)) {
                return toDto(old);
            }
            old.setCurrent(false);
            old.setSupersededAt(OffsetDateTime.now());
            plansRepository.save(old);
            plansRepository.flush();
        }

        Plan savedPlan = copyPlan(userId, existing);

        Map<String, Long> abbrToId = savedPlan.getFoodGroups().stream()
            .collect(Collectors.toMap(PlanFoodGroup::getAbbreviation, PlanFoodGroup::getId));

        buildMeals(savedPlan, dto, abbrToId);
        plansRepository.flush();
        if (existing.isPresent()) {
            completeVersion(existing.get(), savedPlan);
        }
        return toDto(savedPlan);
    }

    @Transactional(readOnly = true)
    List<PlanSummaryDto> getPlanHistory(String email) {
        Long userId = userService.findUserIdByEmail(email);
        var versions = plansRepository.findHistoryWithGroups(userId);
        plansRepository.fetchHistoryMeals(userId);
        mealRepository.fetchHistoryPortions(userId);
        return PlanHistory.collapse(versions, clock.getZone());
    }

    private Plan copyPlan(Long userId, Optional<Plan> existing) {
        Plan plan = new Plan();
        plan.setUserId(userId);
        if (existing.isPresent()) {
            Plan old = existing.get();
            plan.setLoggingMode(old.getLoggingMode());
            plan.setPortionMargin(old.getPortionMargin());
            for (PlanFoodGroup source : old.getFoodGroups()) {
                PlanFoodGroup group = new PlanFoodGroup(plan, source.getName(),
                    source.getAbbreviation(), (short) source.getDisplayOrder());
                group.setUid(source.getUid());
                group.setStandardKey(source.getStandardKey());
                group.setColor(source.getColor());
                group.setAskIfMissing(source.isAskIfMissing());
                group.setOptional(source.isOptional());
                plan.getFoodGroups().add(group);
            }
        } else {
            createDefaultFoodGroups(plan);
        }
        Plan savedPlan = plansRepository.saveAndFlush(plan);

        return savedPlan;
    }

    private void createDefaultFoodGroups(Plan plan) {
        for (Object[] g : DEFAULT_GROUPS) {
            PlanFoodGroup group = new PlanFoodGroup(plan, (String) g[0], (String) g[1], (short)(int) g[2]);
            group.setStandardKey((String) g[3]);
            group.setColor(GroupColors.forKey((String) g[3]));
            plan.getFoodGroups().add(group);
        }
    }

    private void buildMeals(Plan plan, PlanSaveDto dto, Map<String, Long> abbrToId) {
        for (MealSaveDto mealDto : dto.meals()) {
            Meal meal = new Meal();
            meal.setPlan(plan);
            meal.setName(mealDto.name());
            meal.setSuggestedTime(mealDto.suggestedTime());
            meal.setDisplayOrder(mealDto.displayOrder());
            meal.setWeekdays(Weekdays.toMask(mealDto.weekdays()));
            for (MealPortionInput input : mealDto.portions()) {
                Long groupId = abbrToId.get(input.foodGroupAbbr());
                if (groupId == null) throw new InvalidPortionsException();
                MealPortion portion = new MealPortion();
                portion.setMeal(meal);
                portion.setFoodGroupId(groupId);
                portion.setPortions(input.portions());
                meal.getPortions().add(portion);
            }
            plan.getMeals().add(meal);
        }
    }

    private boolean planChanged(Plan current, PlanSaveDto dto) {
        Map<Long, String> idToAbbr = current.getFoodGroups().stream()
            .collect(Collectors.toMap(PlanFoodGroup::getId, PlanFoodGroup::getAbbreviation));

        List<Meal> currentMeals = current.getMeals().stream()
            .sorted(Comparator.comparingInt(Meal::getDisplayOrder))
            .toList();
        List<MealSaveDto> newMeals = dto.meals().stream()
            .sorted(Comparator.comparingInt(MealSaveDto::displayOrder))
            .toList();

        if (currentMeals.size() != newMeals.size()) return true;

        for (int i = 0; i < currentMeals.size(); i++) {
            Meal cm = currentMeals.get(i);
            MealSaveDto nm = newMeals.get(i);
            if (!cm.getName().equals(nm.name())) return true;
            if (!Objects.equals(cm.getSuggestedTime(), nm.suggestedTime())) return true;
            if (!Objects.equals(cm.getWeekdays(), Weekdays.toMask(nm.weekdays()))) return true;

            var currentPortions = cm.getPortions().stream()
                .sorted(Comparator.comparing(p -> idToAbbr.getOrDefault(p.getFoodGroupId(), "")))
                .toList();
            var newPortions = nm.portions().stream()
                .sorted(Comparator.comparing(MealPortionInput::foodGroupAbbr))
                .toList();

            if (currentPortions.size() != newPortions.size()) return true;
            for (int j = 0; j < currentPortions.size(); j++) {
                String currAbbr = idToAbbr.getOrDefault(currentPortions.get(j).getFoodGroupId(), "");
                if (!currAbbr.equals(newPortions.get(j).foodGroupAbbr())) return true;
                if (currentPortions.get(j).getPortions().compareTo(newPortions.get(j).portions()) != 0) return true;
            }
        }
        return false;
    }

    private void validatePortions(PlanSaveDto dto) {
        for (MealSaveDto meal : dto.meals()) {
            for (MealPortionInput portion : meal.portions()) {
                BigDecimal remainder = portion.portions().remainder(new BigDecimal("0.5"));
                if (remainder.compareTo(BigDecimal.ZERO) != 0) {
                    throw new InvalidPortionsException();
                }
            }
        }
    }

    private PlanDto toDto(Plan plan) {
        List<PlanFoodGroupDto> groups = toGroupDtos(plan.getFoodGroups());
        var meals = mealRepository.findWithPortionsByPlanId(plan.getId()).stream().map(meal -> {
            var portions = meal.getPortions().stream()
                .map(p -> new MealPortionDto(p.getFoodGroupId(), p.getPortions()))
                .toList();
            return new MealDto(meal.getId(), meal.getName(), meal.getSuggestedTime(), meal.getDisplayOrder(), portions,
                Weekdays.toList(meal.getWeekdays()));
        }).toList();
        return new PlanDto(groups, meals, plan.getVersion(), plan.getCreatedAt().atZoneSameInstant(clock.getZone()).toLocalDate());
    }

    // ── API pública para módulos externos ─────────────────────────────────────

    // Proponer no implica leer el plan: solo se guarda una referencia opaca en el servidor.
    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.MANDATORY)
    public PlanRef proposalBase(Long userId) {
        return plansRepository.findByUserIdAndCurrentTrue(userId)
            .map(p -> new PlanRef(p.getId(), p.getVersion())).orElse(new PlanRef(null, null));
    }

    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.MANDATORY)
    public void validateProfessionalProposal(ProfessionalPlanProposal proposal) {
        var keys = java.util.Arrays.stream(DEFAULT_GROUPS).map(g -> (String) g[3]).collect(Collectors.toSet());
        Set<String> mealNames = new HashSet<>();
        List<MealSaveDto> meals = new java.util.ArrayList<>();
        if (proposal == null || proposal.meals() == null || proposal.meals().isEmpty() || proposal.meals().size() > 12)
            throw new IllegalArgumentException("Propuesta inválida.");
        for (var meal : proposal.meals()) {
            if (meal == null || meal.name() == null || meal.name().isBlank() || meal.name().length() > 100 ||
                !mealNames.add(meal.name().strip().toLowerCase(Locale.ROOT)) ||
                meal.portions() == null || meal.portions().isEmpty() || meal.portions().size() > 6)
                throw new IllegalArgumentException("Propuesta inválida.");
            Set<String> portionKeys = new HashSet<>();
            List<MealPortionInput> portions = new java.util.ArrayList<>();
            for (var portion : meal.portions()) {
                if (portion == null || !keys.contains(portion.standardKey()) || !portionKeys.add(portion.standardKey()) ||
                    portion.portions() == null || portion.portions().signum() < 0 ||
                    portion.portions().compareTo(BigDecimal.TEN) > 0)
                    throw new IllegalArgumentException("Propuesta inválida.");
                portions.add(new MealPortionInput(portion.standardKey(), portion.portions()));
            }
            int visualSlots = portions.stream().mapToInt(p -> p.portions().setScale(0, java.math.RoundingMode.CEILING).intValueExact()).sum();
            if (visualSlots > 12) throw new IllegalArgumentException("Propuesta inválida.");
            if (meal.weekdays() != null && (meal.weekdays().size() > 7 ||
                new HashSet<>(meal.weekdays()).size() != meal.weekdays().size()))
                throw new IllegalArgumentException("Propuesta inválida.");
            Weekdays.toMask(meal.weekdays());
            meals.add(new MealSaveDto(meal.name().strip(), meal.suggestedTime(), meals.size()+1, portions, meal.weekdays()));
        }
        validatePortions(new PlanSaveDto(meals, null));
    }

    /** Solo el paciente puede ejecutar estas operaciones tras confirmar su vínculo.
     * Lock del plan serializa la comprobación con ediciones y registros de hoy. */
    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.MANDATORY)
    public void lockProposalBase(Long userId, PlanRef expected) {
        var actual = plansRepository.lockCurrentByUserId(userId).or(() -> plansRepository.lockCurrentByUserId(userId))
            .map(p -> new PlanRef(p.getId(), p.getVersion())).orElse(new PlanRef(null, null));
        if (!actual.equals(expected)) throw new PlanConflictException();
    }

    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.MANDATORY)
    public boolean proposalGroupsCompatible(Long userId, PlanRef expected, ProfessionalPlanProposal proposal) {
        return proposalBase(userId).equals(expected) &&
            mappedProposal(userId, expected, proposal).isPresent();
    }

    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.MANDATORY)
    public void applyProfessionalProposal(String patientEmail, Long userId, PlanRef expected, ProfessionalPlanProposal proposal) {
        if (!userService.findUserIdByEmail(patientEmail).equals(userId)) throw new PlanConflictException();
        lockProposalBase(userId, expected);
        validateProfessionalProposal(proposal);
        var dto = mappedProposal(userId, expected, proposal).orElseThrow(PlanConflictException::new);
        // Camino normal: nueva versión, conservación de grupos/ajustes y eventos de hábitos/reglas.
        saveMyPlan(patientEmail, dto);
    }

    private Optional<PlanSaveDto> mappedProposal(Long userId, PlanRef expected, ProfessionalPlanProposal proposal) {
        Map<String, String> mapping = new HashMap<>();
        Set<String> ambiguous = new HashSet<>();
        if (expected.id() == null) {
            for (Object[] group : DEFAULT_GROUPS) mapping.put((String) group[3], (String) group[1]);
        } else {
            var plan = plansRepository.findByUserIdAndCurrentTrue(userId);
            if (plan.isEmpty() || !plan.get().getId().equals(expected.id())) return Optional.empty();
            for (PlanFoodGroup group : plan.get().getFoodGroups()) {
                if (group.getStandardKey() != null && mapping.putIfAbsent(group.getStandardKey(), group.getAbbreviation()) != null)
                    ambiguous.add(group.getStandardKey());
            }
        }
        List<MealSaveDto> meals = new java.util.ArrayList<>();
        for (var meal : proposal.meals()) {
            List<MealPortionInput> portions = new java.util.ArrayList<>();
            for (var portion : meal.portions()) {
                if (!mapping.containsKey(portion.standardKey()) || ambiguous.contains(portion.standardKey())) {
                    // Una porción cero no agrega un grupo nuevo ni modifica su configuración.
                    if (portion.portions().signum() == 0) continue;
                    return Optional.empty();
                }
                portions.add(new MealPortionInput(mapping.get(portion.standardKey()), portion.portions()));
            }
            // No convertir una comida a un conjunto ambiguo/vacío.
            if (portions.isEmpty()) return Optional.empty();
            meals.add(new MealSaveDto(meal.name().strip(), meal.suggestedTime(), meals.size()+1, portions, meal.weekdays()));
        }
        return Optional.of(new PlanSaveDto(meals, expected.version()));
    }

    // Solo invocar después de autorización de lectura del plan, dentro de la misma transacción.
    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.MANDATORY)
    public Optional<ProfessionalPlanView> professionalCurrentPlan(Long userId) {
        return plansRepository.findByUserIdAndCurrentTrue(userId).map(plan -> {
            PlanDto dto = toDto(plan);
            Map<Long, String> names = dto.foodGroups().stream()
                .collect(Collectors.toMap(PlanFoodGroupDto::id, PlanFoodGroupDto::name));
            return new ProfessionalPlanView(dto.createdAt(), plan.getLoggingMode(),
                dto.meals().stream().map(meal -> new ProfessionalPlanView.Meal(meal.name(), meal.suggestedTime(),
                    meal.weekdays(), meal.portions().stream().filter(portion -> names.containsKey(portion.foodGroupId()))
                    .map(portion -> new ProfessionalPlanView.Portion(names.get(portion.foodGroupId()), portion.portions()))
                    .toList())).toList());
        });
    }

    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.MANDATORY)
    public Map<Long, String> ownedMealNames(Long userId, Collection<Long> ids) {
        if (ids.isEmpty()) return Map.of();
        return mealRepository.findNamesForOwner(userId, ids).stream()
            .collect(Collectors.toMap(row -> (Long) row[0], row -> (String) row[1]));
    }

    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.MANDATORY)
    public Map<Long, String> ownedGroupNames(Long userId, Collection<Long> ids) {
        if (ids.isEmpty()) return Map.of();
        return groupRepository.findNamesForOwner(userId, ids).stream()
            .collect(Collectors.toMap(row -> (Long) row[0], row -> (String) row[1]));
    }


    @Transactional(readOnly = true)
    public List<PlanFoodGroupDto> getPlanFoodGroups(Long planId) {
        return toGroupDtos(groupRepository.findByPlanIdOrderByDisplayOrderAsc(planId));
    }

    @Transactional(readOnly = true)
    public List<MealPortionSummary> getMealPortions(Long mealId) {
        return mealRepository.findById(mealId)
            .map(meal -> meal.getPortions().stream()
                .map(p -> new MealPortionSummary(p.getFoodGroupId(), p.getPortions()))
                .toList())
            .orElse(List.of());
    }

    @Transactional(readOnly = true)
    public String getLoggingMode(Long planId) {
        return plansRepository.findById(planId)
            .map(Plan::getLoggingMode)
            .orElse("PORCIONES");
    }

    @Transactional(readOnly = true)
    public BigDecimal getPortionMargin(Long planId) {
        return plansRepository.findById(planId)
            .map(Plan::getPortionMargin)
            .orElse(new BigDecimal("0.5"));
    }

    @Transactional(readOnly = true)
    public boolean mealBelongsToUser(Long mealId, Long userId) {
        return mealRepository.findByIdAndPlan_UserId(mealId, userId).isPresent();
    }

    @Transactional(readOnly = true)
    public List<Long> getMealIds(Long planId) {
        return mealRepository.findByPlanIdOrderByDisplayOrderAsc(planId)
            .stream().map(Meal::getId).toList();
    }

    @Transactional(readOnly = true)
    public Long findGroupIdByStandardKey(Long planId, String standardKey) {
        if (standardKey == null) return null;
        return groupRepository.findByPlanIdAndStandardKey(planId, standardKey)
            .map(PlanFoodGroup::getId)
            .orElse(null);
    }

    @Transactional(readOnly = true)
    public List<MealRef> getMeals(Long planId) {
        return mealRepository.findByPlanIdOrderByDisplayOrderAsc(planId).stream()
            .map(m -> new MealRef(m.getId(), m.getName())).toList();
    }

    public record MealRef(Long id, String name) {}

    @Transactional(readOnly = true)
    public Map<Long, String> getMealNames(Collection<Long> mealIds) {
        if (mealIds.isEmpty()) return Map.of();
        return mealRepository.findAllById(mealIds).stream().collect(Collectors.toMap(Meal::getId, Meal::getName));
    }

    @Transactional(readOnly = true)
    public Map<LocalDate, PlanReadData> getPlansForRange(Long userId, LocalDate start, LocalDate end) {
        var candidates = plansRepository.findForRange(userId, start, end, clock.getZone().getId());
        var result = new LinkedHashMap<LocalDate, PlanReadData>();
        var loaded = new HashMap<Long, PlanReadData>();
        for (LocalDate date = start; !date.isAfter(end); date = date.plusDays(1)) {
            LocalDate day = date;
            // Mismo orden y extremos inclusivos que findActiveOnDate; el ultimo es el mas antiguo.
            Plan selected = candidates.stream().filter(p -> !p.getCreatedAt().atZoneSameInstant(clock.getZone()).toLocalDate().isAfter(day)
                && (p.getSupersededAt() == null || !p.getSupersededAt().atZoneSameInstant(clock.getZone()).toLocalDate().isBefore(day)))
                .findFirst().orElse(candidates.isEmpty() ? null : candidates.getLast());
            if (selected != null) result.put(date, loaded.computeIfAbsent(selected.getId(), id -> readData(selected)));
        }
        return result;
    }

    @Transactional(readOnly = true)
    public PlanReadData getReadData(Long planId) {
        return readData(plansRepository.findById(planId).orElseThrow(PlanNotFoundException::new));
    }

    private PlanReadData readData(Plan plan) {
        var meals = mealRepository.findWithPortionsByPlanId(plan.getId()).stream()
            .map(m -> new PlanReadData.MealData(m.getId(), m.getName(), m.getPortions().stream()
                .map(p -> new MealPortionSummary(p.getFoodGroupId(), p.getPortions())).toList(),
                Weekdays.toList(m.getWeekdays()))).toList();
        return new PlanReadData(plan.getId(), plan.getCreatedAt().atZoneSameInstant(clock.getZone()).toLocalDate(),
            plan.getSupersededAt() == null ? null : plan.getSupersededAt().atZoneSameInstant(clock.getZone()).toLocalDate(),
            plan.getLoggingMode(), plan.getPortionMargin(), getPlanFoodGroups(plan.getId()), meals);
    }

    // ── privados ──────────────────────────────────────────────────────────────

    private List<PlanFoodGroupDto> toGroupDtos(List<PlanFoodGroup> groups) {
        return groups.stream().map(PlanService::toGroupDto).toList();
    }

    static PlanFoodGroupDto toGroupDto(PlanFoodGroup group) {
        return new PlanFoodGroupDto(group.getId(), group.getName(), group.getAbbreviation(), group.getDisplayOrder(),
            group.getColor(), group.getStandardKey(), group.isAskIfMissing(), group.isOptional(), group.getUid());
    }

    @Transactional(readOnly = true)
    public PlanRef currentPlanRef(Long userId) {
        Plan plan = plansRepository.findByUserIdAndCurrentTrue(userId).orElseThrow(PlanNotFoundException::new);
        return new PlanRef(plan.getId(), plan.getVersion());
    }

    @Transactional
    public void checkAndBumpVersion(Long planId, Long expectedVersion) {
        entityManager.flush();
        int changed = entityManager.createNativeQuery(
                "UPDATE plans SET version = version + 1 WHERE id = :id AND version = :version AND is_current = true")
            .setParameter("id", planId)
            .setParameter("version", expectedVersion)
            .executeUpdate();
        if (changed != 1) throw new PlanVersionConflictException();
        entityManager.refresh(entityManager.find(Plan.class, planId));
    }

    @Transactional
    public Long forkCurrentPlan(Long userId) {
        Plan old = plansRepository.lockCurrentByUserId(userId)
            .or(() -> plansRepository.lockCurrentByUserId(userId))
            .orElseThrow(PlanNotFoundException::new);
        old.setCurrent(false);
        old.setSupersededAt(OffsetDateTime.now());
        plansRepository.flush();
        Plan copy = copyPlan(userId, Optional.of(old));
        Map<Long, String> abbreviations = old.getFoodGroups().stream()
            .collect(Collectors.toMap(PlanFoodGroup::getId, PlanFoodGroup::getAbbreviation));
        var meals = old.getMeals().stream()
            .map(meal -> new MealSaveDto(meal.getName(), meal.getSuggestedTime(), meal.getDisplayOrder(),
                meal.getPortions().stream()
                    .map(portion -> new MealPortionInput(abbreviations.get(portion.getFoodGroupId()), portion.getPortions()))
                    .toList(),
                Weekdays.toList(meal.getWeekdays())))
            .toList();
        buildMeals(copy, new PlanSaveDto(meals, null), copy.getFoodGroups().stream()
            .collect(Collectors.toMap(PlanFoodGroup::getAbbreviation, PlanFoodGroup::getId)));
        plansRepository.flush();
        completeVersion(old, copy);
        return copy.getId();
    }

    private void completeVersion(Plan old, Plan copy) {
        entityManager.createNativeQuery("UPDATE plans SET version = :version WHERE id = :id")
            .setParameter("id", copy.getId())
            .setParameter("version", Math.max(copy.getVersion(), old.getVersion()) + 1)
            .executeUpdate();
        entityManager.refresh(copy);
        Map<Long, Long> groupIdMap = equivalentGroupIds(old.getFoodGroups(), copy.getFoodGroups());
        // Empareja comidas por nombre; si se renombró, por posición.
        Map<Long, Long> mealIdMap = new HashMap<>();
        Set<Long> taken = new HashSet<>();
        for (Meal source : old.getMeals()) {
            copy.getMeals().stream()
                .filter(m -> m.getName().equals(source.getName()) && !taken.contains(m.getId()))
                .findFirst()
                .ifPresent(m -> { mealIdMap.put(source.getId(), m.getId()); taken.add(m.getId()); });
        }
        for (Meal source : old.getMeals()) {
            if (mealIdMap.containsKey(source.getId())) continue;
            copy.getMeals().stream()
                .filter(m -> m.getDisplayOrder() == source.getDisplayOrder() && !taken.contains(m.getId()))
                .findFirst()
                .ifPresent(m -> { mealIdMap.put(source.getId(), m.getId()); taken.add(m.getId()); });
        }
        events.publishEvent(new PlanVersionCreated(old.getUserId(), old.getId(), copy.getId(),
            Map.copyOf(groupIdMap), Map.copyOf(mealIdMap), LocalDate.now(clock)));
    }

    @Transactional(noRollbackFor = PlanNotFoundException.class)
    public Long lockCurrentPlan(Long userId) {
        return plansRepository.lockCurrentByUserId(userId)
            .or(() -> plansRepository.lockCurrentByUserId(userId))
            .map(Plan::getId)
            .orElseThrow(PlanNotFoundException::new);
    }

    @Transactional
    public void bumpVersion(Long planId) {
        entityManager.flush();
        int changed = entityManager.createNativeQuery("UPDATE plans SET version = version + 1 WHERE id = :id AND is_current = true")
            .setParameter("id", planId)
            .executeUpdate();
        if (changed != 1) {
            throw new PlanVersionConflictException();
        }
        entityManager.refresh(entityManager.find(Plan.class, planId));
    }

    private PlanFoodGroup group(Long planId, UUID uid) {
        return groupRepository.findByPlanIdOrderByDisplayOrderAsc(planId).stream().filter(g -> g.getUid().equals(uid))
            .findFirst().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Grupo no encontrado."));
    }

    @Transactional(readOnly = true)
    public Long findGroupIdByUid(Long planId, UUID uid) { return group(planId, uid).getId(); }

    // Los grupos conservan su uid entre versiones del plan: así se encuentra el mismo grupo en otra versión.
    @Transactional(readOnly = true)
    public Optional<Long> findEquivalentGroupId(Long groupId, Long sourcePlanId, Long targetPlanId) {
        var source = groupRepository.findByPlanIdOrderByDisplayOrderAsc(sourcePlanId);
        var target = groupRepository.findByPlanIdOrderByDisplayOrderAsc(targetPlanId);
        return Optional.ofNullable(equivalentGroupIds(source, target).get(groupId));
    }

    private static Map<Long, Long> equivalentGroupIds(List<PlanFoodGroup> source, List<PlanFoodGroup> target) {
        Map<UUID, Long> targetByUid = target.stream()
            .collect(Collectors.toMap(PlanFoodGroup::getUid, PlanFoodGroup::getId));
        Map<Long, Long> result = new HashMap<>();
        source.forEach(group -> result.put(group.getId(), targetByUid.get(group.getUid())));
        return result;
    }

    @Transactional
    public PlanFoodGroupDto createGroup(Long planId, GroupInput in) {
        Plan plan = plansRepository.findById(planId).orElseThrow(PlanNotFoundException::new);
        int lastOrder = getPlanFoodGroups(planId).stream().mapToInt(PlanFoodGroupDto::displayOrder).max().orElse(0);
        PlanFoodGroup group = new PlanFoodGroup(plan, in.name(), "", (short) (lastOrder + 1));
        applyGroup(group, in, true);
        plan.getFoodGroups().add(group);
        groupRepository.saveAndFlush(group);
        return toGroupDtos(List.of(group)).getFirst();
    }

    @Transactional
    public PlanFoodGroupDto updateGroup(Long planId, UUID uid, GroupInput in) {
        PlanFoodGroup group = group(planId, uid);
        applyGroup(group, in, false);
        return toGroupDtos(List.of(group)).getFirst();
    }

    private void applyGroup(PlanFoodGroup group, GroupInput in, boolean creating) {
        if (in.name() == null || in.name().isBlank() || in.name().length() > 60) {
            throw new IllegalArgumentException("Nombre o color de grupo inválido.");
        }
        var others = groupRepository.findByPlanIdOrderByDisplayOrderAsc(group.getPlan().getId()).stream()
            .filter(g -> !g.getUid().equals(group.getUid())).toList();
        String abbr = in.abbreviation();
        if (abbr == null || abbr.isBlank()) {
            String base = Normalizer.normalize(in.name().strip(), Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "").toUpperCase(Locale.ROOT);
            base = base.substring(0, Math.min(3, base.length()));
            abbr = base;
            int suffix = 1;
            while (hasAbbreviation(others, abbr)) abbr = base + suffix++;
        }
        if (abbr.length() > 10 || (in.standardKey() != null && in.standardKey().length() > 50)) {
            throw new IllegalArgumentException("Abreviatura o clave demasiado larga.");
        }
        boolean duplicateKey = in.standardKey() != null && others.stream().anyMatch(g -> in.standardKey().equals(g.getStandardKey()));
        if (hasAbbreviation(others, abbr) || duplicateKey) throw new DuplicateGroupException();
        group.setName(in.name().strip());
        group.setAbbreviation(abbr);
        group.setStandardKey(in.standardKey());
        // Al editar sin indicar color, el grupo conserva el suyo.
        String color = !creating && in.color() == null ? group.getColor() : in.color();
        if (creating && !GroupColors.contains(color)) {
            color = GroupColors.next(others.stream().map(PlanFoodGroup::getColor).toList());
        } else if (!creating && !GroupColors.contains(color) && !Objects.equals(color, group.getColor())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                "Elegí un color de la paleta de grupos.");
        }
        group.setColor(color);
        group.setAskIfMissing(in.askIfMissing()); group.setOptional(in.optional());
    }

    private boolean hasAbbreviation(List<PlanFoodGroup> groups, String abbreviation) {
        return groups.stream().anyMatch(g -> abbreviation.equals(g.getAbbreviation()));
    }

    @Transactional
    public void reorderGroups(Long planId, List<UUID> uids) {
        var groups = groupRepository.findByPlanIdOrderByDisplayOrderAsc(planId);
        if (uids == null || uids.size() != groups.size() || new HashSet<>(uids).size() != groups.size()
            || !new HashSet<>(uids).equals(groups.stream().map(PlanFoodGroup::getUid).collect(Collectors.toSet())))
            throw new IllegalArgumentException("Indicá todos los grupos del plan una sola vez.");
        for (int i = 0; i < uids.size(); i++) group(planId, uids.get(i)).setDisplayOrder((short)(i + 1));
    }

    @Transactional
    public void deleteGroup(Long planId, UUID uid) {
        PlanFoodGroup group = group(planId, uid);
        for (Meal meal : mealRepository.findByPlanIdOrderByDisplayOrderAsc(planId)) {
            meal.getPortions().removeIf(portion -> portion.getFoodGroupId().equals(group.getId())
                && portion.getPortions().signum() == 0);
        }
        mealRepository.flush();
        group.getPlan().getFoodGroups().remove(group);
        groupRepository.flush();
    }

    @Transactional(readOnly = true)
    public int countMealPortions(Long planId, Long groupId) {
        return (int)mealRepository.findByPlanIdOrderByDisplayOrderAsc(planId).stream()
            .filter(m -> m.getPortions().stream().anyMatch(portion -> portion.getFoodGroupId().equals(groupId)
                && portion.getPortions().signum() > 0)).count();
    }
}
