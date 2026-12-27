package uy.miga.professionals;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class AppActivityRetention {
    private final JdbcTemplate jdbc;
    private final AppActivityService activity;
    private final boolean scheduler;
    AppActivityRetention(JdbcTemplate jdbc,AppActivityService activity,@Value("${app.email-outbox.scheduler-enabled:true}") boolean scheduler){
        this.jdbc=jdbc;this.activity=activity;this.scheduler=scheduler;
    }
    @Scheduled(fixedDelayString="${app.activity-metrics.purge-ms:3600000}")
    @Transactional public void scheduled(){if(scheduler)purge();}
    @Transactional public void purge(){
        jdbc.update("""
            delete from app_activity_days where (user_id,activity_day) in
            (select user_id,activity_day from app_activity_days where activity_day<?
                order by activity_day,user_id limit 1000 for update skip locked)
            """,activity.today().minusDays(89));
    }
}
