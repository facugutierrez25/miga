package uy.miga.professionals;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.dao.DataAccessException;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/professional/admin/overview")
@ConditionalOnProperty(prefix="app.professionals",name={"enabled","accreditation-enabled"},havingValue="true")
class ProfessionalAdminOverviewController {
    private final ProfessionalAdminOverviewService metrics;
    ProfessionalAdminOverviewController(ProfessionalAdminOverviewService metrics){this.metrics=metrics;}
    @GetMapping ResponseEntity<?> overview(Authentication actor){
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(metrics.overview(actor.getName()));
    }
    @ExceptionHandler({ResponseStatusException.class,DataAccessException.class})
    ResponseEntity<?> unavailable(){return ResponseEntity.status(404).cacheControl(CacheControl.noStore()).build();}
}
