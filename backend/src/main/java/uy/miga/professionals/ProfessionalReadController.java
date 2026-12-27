package uy.miga.professionals;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/professional/patients")
@ConditionalOnProperty(name = "app.professionals.enabled", havingValue = "true")
class ProfessionalReadController {
    private final ProfessionalReadService reads;
    ProfessionalReadController(ProfessionalReadService reads) { this.reads = reads; }

    @GetMapping
    ResponseEntity<?> patients(Authentication actor, @RequestParam(defaultValue = "0") long after,
                               @RequestParam(defaultValue = "20") int limit) {
        return privateResponse(reads.patients(actor.getName(), after, limit));
    }

    @GetMapping("/{patientId}/consents/{consentId}")
    ResponseEntity<?> patient(Authentication actor, @PathVariable long patientId, @PathVariable long consentId) {
        return privateResponse(reads.patient(actor.getName(), patientId, consentId));
    }

    @GetMapping("/{patientId}/consents/{consentId}/plan")
    ResponseEntity<?> currentPlan(Authentication actor, @PathVariable long patientId, @PathVariable long consentId) {
        return privateResponse(reads.currentPlan(actor.getName(), patientId, consentId));
    }

    @GetMapping("/{patientId}/consents/{consentId}/summary")
    ResponseEntity<?> summary(Authentication actor, @PathVariable long patientId, @PathVariable long consentId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return privateResponse(reads.summary(actor.getName(), patientId, consentId, from, to));
    }

    @GetMapping("/{patientId}/consents/{consentId}/meal-records")
    ResponseEntity<?> mealRecords(Authentication actor, @PathVariable long patientId, @PathVariable long consentId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return privateResponse(reads.mealRecords(actor.getName(), patientId, consentId, from, to));
    }

    private static ResponseEntity<?> privateResponse(Object body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }

    // ID inexistente, vínculo ajeno/revocado, rol o alcance ausente y rango no permitido
    // tienen la misma respuesta. No devolver razones internas ni datos en errores.
    @ExceptionHandler({ ResponseStatusException.class, MissingServletRequestParameterException.class,
                        MethodArgumentTypeMismatchException.class, org.springframework.dao.PessimisticLockingFailureException.class })
    ResponseEntity<?> notAvailable() {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).cacheControl(CacheControl.noStore())
            .body(Map.of("error", "No se encontró el vínculo o la invitación."));
    }
}
