package uy.miga.users;

import jakarta.validation.Valid;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import jakarta.validation.constraints.*;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

@RestController
@ConditionalOnProperty(name = "app.password-reset.enabled", havingValue = "true")
@RequestMapping("/api/v1/auth")
class PasswordResetController {
    private final PasswordResetService resets;
    private final RateLimiter limiter;
    private final PasswordResetDispatcher dispatcher;

    PasswordResetController(PasswordResetService resets, RateLimiter limiter, PasswordResetDispatcher dispatcher) {
        this.resets = resets;
        this.limiter = limiter;
        this.dispatcher = dispatcher;
    }

    @PostMapping("/request-password-reset")
    @ResponseStatus(HttpStatus.ACCEPTED)
    void request(@Valid @RequestBody Request request) {
        // Do not expose account existence or per-address throttling.
        if (limiter.allowResetEmail(request.email())) dispatcher.submit(request.email());
    }

    @PostMapping("/reset-password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void reset(@Valid @RequestBody Reset request) {
        resets.reset(request.token(), request.password());
    }

    record Request(@NotBlank @Email @Size(max = 320) String email) {}
    record Reset(@NotBlank @Pattern(regexp = "^[A-Za-z0-9_-]{43}$") String token,
                 @NotBlank @Size(max = 72)
                 @Pattern(regexp = "^(?=.*[a-z])(?=.*[A-Z])(?=.*\\d)(?=.*[^a-zA-Z\\d]).{10,}$") String password) {}
}
