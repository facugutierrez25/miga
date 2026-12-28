package uy.miga.professionals;

import jakarta.validation.Valid;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.dao.DataAccessException;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/professional/demo")
@ConditionalOnProperty(prefix="app.professionals",name={"enabled","accreditation-enabled"},havingValue="true")
class ProfessionalDemoController {
    private final ProfessionalDemoService demo;
    ProfessionalDemoController(ProfessionalDemoService demo){this.demo=demo;}
    @GetMapping ResponseEntity<?> read(Authentication actor) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(demo.read(actor.getName()));
    }
    @PutMapping ResponseEntity<?> save(Authentication actor,@Valid @RequestBody ProfessionalDemoService.Save request) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(demo.save(actor.getName(),request));
    }
    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<?> status(ResponseStatusException error) {
        return ResponseEntity.status(error.getStatusCode()).cacheControl(CacheControl.noStore()).build();
    }
    @ExceptionHandler({MethodArgumentNotValidException.class,HttpMessageNotReadableException.class})
    ResponseEntity<?> invalid(){return ResponseEntity.badRequest().cacheControl(CacheControl.noStore()).build();}
    @ExceptionHandler(DataAccessException.class)
    ResponseEntity<?> unavailable(){return ResponseEntity.status(404).cacheControl(CacheControl.noStore()).build();}
}
