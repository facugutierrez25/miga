package uy.miga.professionals;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.util.Map;

@RestController
@RequestMapping("/api/v1/professional/trial")
@ConditionalOnProperty(name = "app.professionals.enabled", havingValue = "true")
class ProfessionalTrialController {
    private final ProfessionalTrialService trials;

    ProfessionalTrialController(ProfessionalTrialService trials) { this.trials = trials; }

    @GetMapping
    ResponseEntity<?> ownTrial(Authentication actor) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(trials.ownTrial(actor.getName()));
    }

    @ExceptionHandler({ResponseStatusException.class, PessimisticLockingFailureException.class})
    ResponseEntity<?> unavailable() {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).cacheControl(CacheControl.noStore())
            .body(Map.of("error", "Estado de cuenta no disponible."));
    }
}
