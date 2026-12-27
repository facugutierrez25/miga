package uy.miga.professionals;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import uy.miga.users.ProfessionalIdentityService;
import uy.miga.users.RateLimiter;
import uy.miga.users.Role;

import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;

@Service
class AppActivityService {
    static final String CONSENT_VERSION="miga-activity-v1";
    static final ZoneId ZONE = ZoneId.of("America/Montevideo");
    record Preference(boolean enabled, boolean optedIn, boolean eligible) {}
    private final JdbcTemplate jdbc;
    private final ProfessionalIdentityService identities;
    private final ProfessionalAdminAccess admins;
    private final Clock clock;
    private final RateLimiter limiter;
    private final boolean enabled;
    AppActivityService(JdbcTemplate jdbc, ProfessionalIdentityService identities, ProfessionalAdminAccess admins, Clock clock,RateLimiter limiter,
            @Value("${app.activity-metrics.enabled:false}") boolean enabled) {
        this.jdbc=jdbc;this.identities=identities;this.admins=admins;this.clock=clock;this.limiter=limiter;this.enabled=enabled;
    }
    boolean enabled(){return enabled;}
    LocalDate today(){return LocalDate.now(clock.withZone(ZONE));}
    private ProfessionalIdentityService.Identity actor(String email) {
        long id=identities.findId(email).orElseThrow(ProfessionalAccreditationService::unavailable);
        return identities.lockPair(id,id).stream().filter(i->i.id()==id&&i.email().equals(email)&&i.verified())
            .findFirst().orElseThrow(ProfessionalAccreditationService::unavailable);
    }
    private boolean optedIn(long id) {
        return Boolean.TRUE.equals(jdbc.queryForObject("select exists(select 1 from app_activity_consents where user_id=?)",Boolean.class,id));
    }
    private boolean eligible(ProfessionalIdentityService.Identity actor){
        return (actor.role()==Role.PATIENT||actor.role()==Role.NUTRITIONIST)&&!admins.allowed(actor);
    }
    @Transactional Preference preference(String email) {
        var actor=actor(email);
        return new Preference(enabled,optedIn(actor.id()),eligible(actor));
    }
    @Transactional Preference setPreference(String email,boolean optIn,String version) {
        var actor=actor(email);
        boolean eligible=eligible(actor);
        if(optIn){
            if(!enabled||!eligible||!CONSENT_VERSION.equals(version))throw ProfessionalAccreditationService.unavailable();
            jdbc.update("insert into app_activity_consents(user_id,opted_in_at,consent_version) values (?,?,?) on conflict do nothing",actor.id(),OffsetDateTime.now(clock),CONSENT_VERSION);
        }else jdbc.update("delete from app_activity_consents where user_id=?",actor.id()); // cascades marks immediately
        return new Preference(enabled,optIn,eligible);
    }
    @Transactional void mark(String email) {
        if(!enabled)return;
        var actor=actor(email);
        if(!eligible(actor)||!optedIn(actor.id())||!limiter.allowDailyActivity(actor.id()))return;
        // No client date/device/path. Account lock serializes opt-out/delete and
        // repeated visits; unique key bounds writes to one mark per calendar day.
        jdbc.update("insert into app_activity_days(user_id,activity_day) values (?,?) on conflict do nothing",actor.id(),today());
    }
}
