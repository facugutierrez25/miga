package uy.miga.professionals;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/professional/accreditation")
@ConditionalOnProperty(prefix = "app.professionals", name = {"enabled", "accreditation-enabled"}, havingValue = "true")
class ProfessionalAccreditationController {
    private final ProfessionalAccreditationService service;
    ProfessionalAccreditationController(ProfessionalAccreditationService service) { this.service = service; }
    record Request(@NotBlank @Size(max=160) String legalName, @NotBlank @Size(max=32) String registrationNumber) {
        @Override public String toString() { return "AccreditationRequest[redacted]"; }
    }
    record Cursor(@NotNull @PositiveOrZero Long after) {}
    record Decision(@Positive long subjectId, @Positive long revision,
                    @NotNull ProfessionalAccreditationService.Action action,
                    ProfessionalAccreditationService.Reason reason,
                    @NotNull Boolean mspChecked, @NotNull Boolean holderChecked) {}
    @GetMapping ResponseEntity<?> own(Authentication actor) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.own(actor.getName()));
    }
    @PostMapping ResponseEntity<?> submit(Authentication actor, @Valid @RequestBody Request request) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
            .body(service.submit(actor.getName(), request.legalName(), request.registrationNumber()));
    }
    // Identificadores/metadatos de revisión no viajan en URL.
    @PostMapping("/admin/list") ResponseEntity<?> list(Authentication actor, @Valid @RequestBody Cursor cursor) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.list(actor.getName(), cursor.after()));
    }
    @PostMapping("/admin/review") ResponseEntity<?> review(Authentication actor, @Valid @RequestBody Decision decision) {
        service.review(actor.getName(), decision.subjectId(), decision.revision(), decision.action(), decision.reason(),
            decision.mspChecked(), decision.holderChecked());
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }
    @ExceptionHandler({ResponseStatusException.class, MethodArgumentNotValidException.class,
        HttpMessageNotReadableException.class, PessimisticLockingFailureException.class, DataIntegrityViolationException.class})
    ResponseEntity<?> unavailable() {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).cacheControl(CacheControl.noStore())
            .body(Map.of("error","Solicitud profesional no disponible."));
    }
}
