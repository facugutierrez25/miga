package uy.miga.professionals;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.dao.DataAccessException;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/activity-metrics")
class AppActivityController {
    record Decision(@NotNull Boolean optedIn,@Size(max=32) String consentVersion) {}
    private final AppActivityService activity;
    AppActivityController(AppActivityService activity){this.activity=activity;}
    @GetMapping("/preference") ResponseEntity<?> preference(Authentication actor){
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(activity.preference(actor.getName()));
    }
    @PostMapping("/preference") ResponseEntity<?> set(Authentication actor,@Valid @RequestBody Decision decision){
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(activity.setPreference(actor.getName(),decision.optedIn(),decision.consentVersion()));
    }
    @PostMapping("/day") ResponseEntity<Void> mark(Authentication actor){
        // Telemetry is optional and must never interrupt the user's own app.
        try{activity.mark(actor.getName());}catch(DataAccessException|ResponseStatusException ignored){/* optional */}
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }
    @ExceptionHandler({ResponseStatusException.class,DataAccessException.class})
    ResponseEntity<?> unavailable(){return ResponseEntity.status(404).cacheControl(CacheControl.noStore()).build();}
}
