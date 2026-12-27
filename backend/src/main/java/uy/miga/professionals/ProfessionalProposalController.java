package uy.miga.professionals;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.*;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.server.ResponseStatusException;
import uy.miga.plans.*;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/professional")
@ConditionalOnProperty(name="app.professionals.enabled",havingValue="true")
class ProfessionalProposalController {
    private final ProfessionalProposalService service;
    ProfessionalProposalController(ProfessionalProposalService service) { this.service=service; }
    record Confirmation(@NotNull Boolean confirmed) {}

    @PostMapping("/patients/{patientId}/consents/{consentId}/proposals")
    ResponseEntity<?> propose(Authentication actor,@PathVariable long patientId,@PathVariable long consentId,
                              @Valid @RequestBody ProfessionalPlanProposal body) {
        service.propose(actor.getName(),patientId,consentId,body);
        return ResponseEntity.accepted().cacheControl(CacheControl.noStore()).build();
    }
    @GetMapping("/proposals")
    ResponseEntity<?> proposals(Authentication actor,@RequestParam(defaultValue="0") long after,
                                @RequestParam(defaultValue="20") int limit) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.list(actor.getName(),after,limit));
    }
    @GetMapping("/proposals/{id}")
    ResponseEntity<?> preview(Authentication actor,@PathVariable long id) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.preview(actor.getName(),id));
    }
    @PostMapping("/proposals/{id}/accept")
    ResponseEntity<?> accept(Authentication actor,@PathVariable long id,@Valid @RequestBody Confirmation body) {
        service.accept(actor.getName(),id,Boolean.TRUE.equals(body.confirmed()));
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }
    @PostMapping("/proposals/{id}/reject")
    ResponseEntity<?> reject(Authentication actor,@PathVariable long id) {
        service.reject(actor.getName(),id);
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }

    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<?> status(ResponseStatusException error) {
        return error.getStatusCode()==HttpStatus.CONFLICT? conflict(): unavailable();
    }
    @ExceptionHandler({PlanConflictException.class,PlanVersionConflictException.class,
        org.springframework.dao.DataIntegrityViolationException.class,
        org.springframework.dao.PessimisticLockingFailureException.class,
        org.springframework.orm.ObjectOptimisticLockingFailureException.class})
    ResponseEntity<?> conflict() {
        return ResponseEntity.status(HttpStatus.CONFLICT).cacheControl(CacheControl.noStore())
            .body(Map.of("error","No se pudo completar la operación. Volvé a consultar la propuesta."));
    }
    @ExceptionHandler({MethodArgumentTypeMismatchException.class})
    ResponseEntity<?> unavailable() {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).cacheControl(CacheControl.noStore())
            .body(Map.of("error","Propuesta no disponible."));
    }
    @ExceptionHandler({MethodArgumentNotValidException.class,HttpMessageNotReadableException.class,
        IllegalArgumentException.class,InvalidPortionsException.class})
    ResponseEntity<?> invalid() {
        return ResponseEntity.badRequest().cacheControl(CacheControl.noStore())
            .body(Map.of("error","Revisá los horarios, comidas y porciones."));
    }
}
