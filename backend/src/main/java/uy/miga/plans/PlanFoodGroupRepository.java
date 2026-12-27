package uy.miga.plans;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

interface PlanFoodGroupRepository extends JpaRepository<PlanFoodGroup, Long> {
    @org.springframework.data.jpa.repository.Query("select g.id, g.name from PlanFoodGroup g where g.plan.userId = :userId and g.id in :ids")
    List<Object[]> findNamesForOwner(@org.springframework.data.repository.query.Param("userId") Long userId,
        @org.springframework.data.repository.query.Param("ids") java.util.Collection<Long> ids);

    List<PlanFoodGroup> findByPlanIdOrderByDisplayOrderAsc(Long planId);
    Optional<PlanFoodGroup> findByPlanIdAndAbbreviation(Long planId, String abbreviation);
    Optional<PlanFoodGroup> findByPlanIdAndStandardKey(Long planId, String standardKey);
}
