package uy.miga.professionals;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import uy.miga.users.ProfessionalIdentityService;

import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;

@Service
@ConditionalOnProperty(prefix="app.professionals",name={"enabled","accreditation-enabled"},havingValue="true")
class ProfessionalAdminOverviewService {
    record Accounts(long total,long verified,long new7,long new30,long professionals,long linkedPeople) {}
    record Memberships(long free,long beta,long trialActive,long trialEnded,long unknown,long premium,boolean premiumAvailable) {}
    record Invitations(long open,long claimed,long activated,long revoked,long denied,long expired,
                       long clinicalPending,long clinicalAccepted,long clinicalDeclined,long clinicalCancelled,long clinicalExpired) {}
    record Ratio(long numerator,long denominator,Double percent) {
        static Ratio of(long num,long den){return new Ratio(num,den,den<5?null:Math.round(1000.0*num/den)/10.0);}
    }
    record Conversion(LocalDate from,LocalDate to,Ratio claimed) {}
    record Usage(String status,long eligible,long optedIn,Long dau,Long wau,Long mau,Long inactive14,Long inactive30,
                 Long observed90,Ratio return7,LocalDate returnFrom,LocalDate returnTo,
                 LocalDate observedFrom,boolean complete7,boolean complete30) {}
    private record Observed(long[] counts,LocalDate first){}
    record Week(LocalDate from,LocalDate to,long registrations){}
    record Overview(LocalDate date,Accounts accounts,Memberships memberships,Invitations invitations,Conversion conversion,Usage usage,List<Week> registrations){}
    private final JdbcTemplate jdbc;
    private final ProfessionalIdentityService identities;
    private final ProfessionalAdminAccess admins;
    private final AppActivityService activity;
    private final Clock clock;
    ProfessionalAdminOverviewService(JdbcTemplate jdbc,ProfessionalIdentityService identities,ProfessionalAdminAccess admins,AppActivityService activity,Clock clock){
        this.jdbc=jdbc;this.identities=identities;this.admins=admins;this.activity=activity;this.clock=clock;
    }
    private static final String EFFECTIVE="""
        select u.id from users u join professional_profiles p on p.user_id=u.id
        join professional_accreditations a on a.user_id=u.id
        where u.role='NUTRITIONIST' and u.email_verified and p.status='VERIFIED' and p.verified_at is not null and a.status='APPROVED'
        """;
    private static final String ELIGIBLE="""
        select u.id from users u where u.email_verified and u.role in ('PATIENT','NUTRITIONIST')
        and not exists(select 1 from professional_admin_capabilities a where a.user_id=u.id)
        """;
    private OffsetDateTime start(LocalDate date){return date.atStartOfDay(AppActivityService.ZONE).toOffsetDateTime();}
    @Transactional(isolation=Isolation.REPEATABLE_READ)
    Overview overview(String email){
        // Existing lock order and verified DB capability, not JWT roles.
        long id=identities.findId(email).orElseThrow(ProfessionalAccreditationService::unavailable);
        var actor=identities.lockPair(id,id).stream().filter(i->i.id()==id&&i.email().equals(email)&&i.verified())
            .findFirst().orElseThrow(ProfessionalAccreditationService::unavailable);
        admins.require(actor);
        var now=OffsetDateTime.now(clock);
        LocalDate day=activity.today();
        var accounts=jdbc.queryForObject("""
            with effective as (
            """+EFFECTIVE+"""
            )
            select count(*),count(*) filter(where email_verified),
              count(*) filter(where created_at>=? and created_at<=?),
              count(*) filter(where created_at>=? and created_at<=?),
              (select count(*) from effective),
              (select count(distinct c.patient_id) from professional_consents c join effective e on e.id=c.professional_id
               join users p on p.id=c.patient_id where c.revoked_at is null and p.email_verified and p.role='PATIENT')
            from users
            """,(rs,n)->new Accounts(rs.getLong(1),rs.getLong(2),rs.getLong(3),rs.getLong(4),rs.getLong(5),rs.getLong(6)),
            start(day.minusDays(6)),now,start(day.minusDays(29)),now);
        var memberships=jdbc.queryForObject("""
            with effective as (
            """+EFFECTIVE+"""
            )
            select (select count(*) from users)-(select count(*) from effective),
              count(*) filter(where t.grant_kind='BETA_INDEFINITE'),
              count(*) filter(where t.grant_kind='FIXED_TRIAL' and t.ends_at>?),
              count(*) filter(where t.grant_kind='FIXED_TRIAL' and t.ends_at<=?),
              count(*) filter(where t.professional_id is null)
            from effective e left join professional_trials t on t.professional_id=e.id
            """,(rs,n)->new Memberships(rs.getLong(1),rs.getLong(2),rs.getLong(3),rs.getLong(4),rs.getLong(5),0,false),now,now);
        var invitations=jdbc.queryForObject("""
            select count(*) filter(where status='OPEN' and expires_at>?),
              count(*) filter(where status='CLAIMED'),count(*) filter(where status='ACTIVATED'),
              count(*) filter(where status='REVOKED'),count(*) filter(where status='DENIED'),
              count(*) filter(where status='EXPIRED' or (status='OPEN' and expires_at<=?)),
              (select count(*) from professional_invitations where status='PENDING' and expires_at>?),
              (select count(*) from professional_invitations where status='ACCEPTED'),
              (select count(*) from professional_invitations where status='DECLINED'),
              (select count(*) from professional_invitations where status='CANCELLED'),
              (select count(*) from professional_invitations where status='EXPIRED' or (status='PENDING' and expires_at<=?))
            from professional_beta_invitations
            """,(rs,n)->new Invitations(rs.getLong(1),rs.getLong(2),rs.getLong(3),rs.getLong(4),rs.getLong(5),rs.getLong(6),
              rs.getLong(7),rs.getLong(8),rs.getLong(9),rs.getLong(10),rs.getLong(11)),now,now,now,now);
        // Mature cohort: complete creation days D-30..D-8; every invite had
        // its full 7-day claim window. Terminal rows kept 30 days after closure.
        LocalDate from=day.minusDays(30),to=day.minusDays(8);
        Ratio conversion=jdbc.queryForObject("""
            select count(*) filter(where claimed_at is not null and claimed_at<=expires_at),count(*)
            from professional_beta_invitations where created_at>=? and created_at<?
            """,(rs,n)->Ratio.of(rs.getLong(1),rs.getLong(2)),start(from),start(to.plusDays(1)));
        // Four completed seven-day windows ending yesterday, never partial today.
        var trend=jdbc.query("""
            select w.day::date, (w.day::date+6),
              (select count(*) from users where created_at>=(w.day::date::timestamp at time zone 'America/Montevideo')
               and created_at<((w.day::date+7)::timestamp at time zone 'America/Montevideo'))
            from generate_series(cast(? as date)::timestamp,cast(? as date)::timestamp,interval '7 days') as w(day) order by w.day
            """,(rs,n)->new Week(rs.getObject(1,LocalDate.class),rs.getObject(2,LocalDate.class),rs.getLong(3)),day.minusDays(28),day.minusDays(7));
        return new Overview(day,accounts,memberships,invitations,new Conversion(from,to,conversion),usage(day),trend);
    }
    private Usage usage(LocalDate day){
        long[] coverage=jdbc.queryForObject("""
            with eligible as (
            """+ELIGIBLE+"""
            ) select count(*),count(c.user_id) from eligible e left join app_activity_consents c on c.user_id=e.id
            """,(rs,n)->new long[]{rs.getLong(1),rs.getLong(2)});
        if(!activity.enabled())return new Usage("DISABLED",coverage[0],coverage[1],null,null,null,null,null,null,null,null,null,null,false,false);
        // All day marks are filtered to retained calendar days and current
        // eligible opted-in accounts. No identities leave the query.
        Observed observed=jdbc.queryForObject("""
            with eligible as (
            """+ELIGIBLE+"""
            ), observed as (
              select d.user_id, min(d.activity_day) first_day,max(d.activity_day) last_day,
                bool_or(d.activity_day between ? and ?) baseline,
                bool_or(d.activity_day between ? and ?) returned
              from app_activity_days d join eligible e on e.id=d.user_id
              join app_activity_consents c on c.user_id=d.user_id
              where d.activity_day between ? and ? group by d.user_id
            )
            select count(*),count(*) filter(where last_day=?),
              count(*) filter(where last_day>=?),count(*) filter(where last_day>=?),
              count(*) filter(where last_day<?),count(*) filter(where last_day<?),
              count(*) filter(where baseline and returned),count(*) filter(where baseline),min(first_day)
            from observed
            """,(rs,n)->new Observed(new long[]{rs.getLong(1),rs.getLong(2),rs.getLong(3),rs.getLong(4),rs.getLong(5),rs.getLong(6),rs.getLong(7),rs.getLong(8)},rs.getObject(9,LocalDate.class)),
            day.minusDays(14),day.minusDays(8),day.minusDays(7),day.minusDays(1),day.minusDays(89),day,
            day,day.minusDays(6),day.minusDays(29),day.minusDays(13),day.minusDays(29));
        long[] data=observed.counts();
        if(data[0]==0)return new Usage("NO_HISTORY",coverage[0],coverage[1],null,null,null,null,null,0L,null,null,null,null,false,false);
        LocalDate first=observed.first();
        Long inactive14=first.isAfter(day.minusDays(14))?null:data[4];
        Long inactive30=first.isAfter(day.minusDays(30))?null:data[5];
        return new Usage("AVAILABLE",coverage[0],coverage[1],data[1],data[2],data[3],inactive14,inactive30,data[0],
            Ratio.of(data[6],data[7]),day.minusDays(14),day.minusDays(8),first,
            !first.isAfter(day.minusDays(6)),!first.isAfter(day.minusDays(29)));
    }
}
