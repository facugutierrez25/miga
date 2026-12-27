package uy.miga.professionals;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.server.ResponseStatusException;

import java.util.Map;

@RestController
@RequestMapping("/api/v1/professional")
@ConditionalOnProperty(name = "app.professionals.enabled", havingValue = "true")
class ProfessionalLinkController {
    private final ProfessionalAccessService access;
    ProfessionalLinkController(ProfessionalAccessService access) { this.access = access; }

    record InviteRequest(@NotBlank @Email @Size(max = 254) String email) {
        @Override public String toString() { return "InviteRequest[redacted]"; }
    }
    record TokenRequest(@NotBlank @Pattern(regexp = "[A-Za-z0-9_-]{43}") String token) {
        @Override public String toString() { return "TokenRequest[redacted]"; }
    }
    record AcceptRequest(@NotBlank @Pattern(regexp = "[A-Za-z0-9_-]{43}") String token,
                         @NotBlank @Size(max = 32) String consentVersion,
                         @NotNull Boolean proposePlan, @NotNull Boolean weekSummary,
                         @NotNull Boolean currentPlan, @NotNull Boolean mealRecords) {
        @Override public String toString() { return "AcceptRequest[redacted]"; }
    }

    @PostMapping("/invitations")
    ResponseEntity<?> invite(Authentication actor, @Valid @RequestBody InviteRequest request) {
        try { access.issue(actor.getName(), request.email()); }
        catch (ResponseStatusException ex) {
            // No revelar si la dirección existe, ya fue invitada, vinculada o
            // alcanzó el límite global. Sin token, ID, nombre ni estado de entrega.
            if (ex.getStatusCode() != HttpStatus.CONFLICT) throw ex;
        }
        return ResponseEntity.accepted().cacheControl(CacheControl.noStore()).build();
    }

    // POST para mantener enlaces/tokens fuera de query strings y logs de URL.
    @PostMapping("/invitations/preview")
    ResponseEntity<?> preview(Authentication actor, @Valid @RequestBody TokenRequest request) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(access.preview(actor.getName(), request.token()));
    }

    @PostMapping("/invitations/accept")
    ResponseEntity<?> accept(Authentication actor, @Valid @RequestBody AcceptRequest request) {
        long id = access.accept(actor.getName(), request.token(), request.consentVersion(),
            new ProfessionalAccessService.Choices(request.proposePlan(), request.weekSummary(),
                request.currentPlan(), request.mealRecords()));
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(Map.of("consentId", id));
    }

    @PostMapping("/invitations/decline")
    ResponseEntity<?> decline(Authentication actor, @Valid @RequestBody TokenRequest request) {
        access.decline(actor.getName(), request.token());
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }

    @GetMapping("/links")
    ResponseEntity<?> myLinks(Authentication actor, @RequestParam(defaultValue = "0") long after,
                              @RequestParam(defaultValue = "20") int limit) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
            .body(access.myProfessionalLinks(actor.getName(), after, limit));
    }

    @DeleteMapping("/links/{consentId}")
    ResponseEntity<?> revoke(Authentication actor, @PathVariable long consentId) {
        access.revoke(actor.getName(), consentId);
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }

    @ExceptionHandler({ResponseStatusException.class, MethodArgumentNotValidException.class,
        HttpMessageNotReadableException.class, MethodArgumentTypeMismatchException.class,
        org.springframework.dao.PessimisticLockingFailureException.class})
    ResponseEntity<?> unavailable() {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).cacheControl(CacheControl.noStore())
            .body(Map.of("error", "No se encontró el vínculo o la invitación."));
    }
}
