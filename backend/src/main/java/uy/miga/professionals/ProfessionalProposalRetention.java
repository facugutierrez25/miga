package uy.miga.professionals;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.OffsetDateTime;

/** Purga por lotes aunque el acceso profesional se apague. Sin contenido en filas terminales. */
@Service
class ProfessionalProposalRetention {
    private final JdbcTemplate jdbc;
    private final Clock clock;
    private final boolean scheduler;
    ProfessionalProposalRetention(JdbcTemplate jdbc,Clock clock,
            @Value("${app.email-outbox.scheduler-enabled:true}") boolean scheduler) {
        this.jdbc=jdbc; this.clock=clock; this.scheduler=scheduler;
    }
    @Scheduled(fixedDelayString="${app.professionals.proposal-purge-ms:3600000}")
    @Transactional
    public void scheduled() {
        if (scheduler) purge();
    }
    @Transactional
    public void purge() {
        var now=OffsetDateTime.now(clock);
        jdbc.update("""
            update professional_plan_proposals set status='EXPIRED',decided_at=?
            where id in (select id from professional_plan_proposals where status='PENDING'
                and expires_at<=? order by id limit 500 for update skip locked)
            """,now,now);
        jdbc.update("""
            delete from professional_plan_proposals where id in
            (select id from professional_plan_proposals where status<>'PENDING'
                and decided_at<=? order by id limit 500 for update skip locked)
            """,now.minusDays(30));
    }
}
