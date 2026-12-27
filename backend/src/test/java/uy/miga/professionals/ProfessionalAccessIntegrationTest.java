package uy.miga.professionals;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatExceptionOfType;

@SpringBootTest(properties = "app.professionals.enabled=true")
@ActiveProfiles("test")
class ProfessionalAccessIntegrationTest {
    private static final String VERSION = ProfessionalAccessService.CONSENT_VERSION;
    private static final Instant BASE = Instant.parse("2026-12-27T02:30:00Z");

    @Autowired ProfessionalAccessService service;
    @Autowired JdbcTemplate jdbc;
    @Autowired TransactionTemplate tx;
    @Autowired MutableClock clock;

    record Account(long id, String email) {}
    private Account professional;
    private Account patient;

    @BeforeEach void setup() {
        clock.now.set(BASE);
        professional = account("NUTRITIONIST", true);
        patient = account("PATIENT", true);
        verifyProfessional(professional);
    }

    private Account account(String role, boolean verified) {
        String email = UUID.randomUUID() + "@example.test";
        long id = jdbc.queryForObject("""
            insert into users(email, password_hash, role, email_verified)
            values (?, 'unused-synthetic-password-hash', ?, ?) returning id
            """, Long.class, email, role, verified);
        return new Account(id, email);
    }

    private void verifyProfessional(Account account) {
        jdbc.update("insert into professional_profiles(user_id,status,verified_at) values (?,'VERIFIED',?)",
            account.id(), OffsetDateTime.now(clock));
    }

    private String invite() {
        return service.issue(professional.email(), patient.email()).token();
    }

    private long accept(String token, boolean propose, boolean summary) {
        return service.accept(patient.email(), token, VERSION, new ProfessionalAccessService.Choices(propose, summary));
    }

    private void denied(Runnable action) {
        assertThatExceptionOfType(ResponseStatusException.class).isThrownBy(action::run)
            .satisfies(e -> assertThat(e.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND));
    }

    private void conflict(Runnable action) {
        assertThatExceptionOfType(ResponseStatusException.class).isThrownBy(action::run)
            .satisfies(e -> assertThat(e.getStatusCode()).isEqualTo(HttpStatus.CONFLICT));
    }

    private void proposal(Account actor, Account target, long consent) {
        tx.executeWithoutResult(s -> service.requireProposal(actor.email(), target.id(), consent));
    }

    private void summary(Account actor, Account target, long consent, LocalDate from, LocalDate to) {
        tx.executeWithoutResult(s -> service.requireSummary(actor.email(), target.id(), consent, from, to));
    }

    @Test void effectiveRoleAndVerificationAreCheckedInDatabase() {
        denied(() -> service.issue(patient.email(), "unknown@example.test"));
        Account pending = account("NUTRITIONIST", true);
        denied(() -> service.issue(pending.email(), patient.email()));
        Account unverified = account("NUTRITIONIST", false);
        verifyProfessional(unverified);
        denied(() -> service.issue(unverified.email(), patient.email()));
        Account admin = account("ADMIN", true);
        verifyProfessional(admin);
        denied(() -> service.issue(admin.email(), patient.email()));
        String token = invite();
        long consent = accept(token, true, false);
        proposal(professional, patient, consent);
        jdbc.update("update professional_profiles set status='SUSPENDED' where user_id=?", professional.id());
        denied(() -> proposal(professional, patient, consent));
        jdbc.update("update professional_profiles set status='VERIFIED' where user_id=?", professional.id());
        jdbc.update("update users set role='PATIENT' where id=?", professional.id());
        denied(() -> proposal(professional, patient, consent));
    }

    @Test void invitationIsPrivateSingleUseAndIdempotentForTheRecipientOnly() {
        var issued = service.issue(professional.email(), patient.email());
        assertThat(issued.token()).hasSize(43);
        assertThat(issued.toString()).doesNotContain(issued.token());
        assertThat(jdbc.queryForMap("select token_hash, recipient_digest from professional_invitations where id=?", issued.id()))
            .doesNotContainValue(patient.email()).doesNotContainValue(issued.token());
        assertThat(jdbc.queryForObject("select count(*) from professional_consents where professional_id=?",
            Long.class, professional.id())).isZero();
        denied(() -> proposal(professional, patient, issued.id()));
        Account stranger = account("PATIENT", true);
        denied(() -> service.accept(stranger.email(), issued.token(), VERSION, new ProfessionalAccessService.Choices(true, true)));
        denied(() -> service.accept(patient.email(), issued.token(), "old", new ProfessionalAccessService.Choices(true, true)));
        long consent = accept(issued.token(), true, false);
        assertThat(accept(issued.token(), true, false)).isEqualTo(consent);
        denied(() -> accept(issued.token(), true, true));
        conflict(() -> service.issue(professional.email(), patient.email()));
        assertThat(jdbc.queryForObject("select count(*) from professional_consents where invitation_id=?", Long.class, issued.id())).isEqualTo(1L);
    }

    @Test void separateScopesDoNotExposeHistoryAndUseMontevideoDate() {
        long consent = accept(invite(), false, true);
        denied(() -> proposal(professional, patient, consent));
        // BASE es aún 26/12 en Uruguay; primer día compartible es 27/12.
        assertThat(jdbc.queryForObject("select summary_from from professional_consents where id=?", LocalDate.class, consent))
            .isEqualTo(LocalDate.of(2026, 12, 27));
        clock.now.set(BASE.plus(4, ChronoUnit.DAYS));
        LocalDate first = LocalDate.of(2026, 12, 27);
        summary(professional, patient, consent, first, first.plusDays(2));
        denied(() -> summary(professional, patient, consent, first.minusDays(1), first));
        denied(() -> summary(professional, patient, consent, first, first.plusDays(4)));
        clock.now.set(BASE.plus(12, ChronoUnit.DAYS));
        denied(() -> summary(professional, patient, consent, first, first.plusDays(7)));
        assertThatExceptionOfType(org.springframework.transaction.IllegalTransactionStateException.class)
            .isThrownBy(() -> service.requireSummary(professional.email(), patient.id(), consent, first, first));
    }

    @Test void revokedCannotBeReactivatedByReplayAndForeignIdsAreDenied() {
        String token = invite();
        long consent = accept(token, true, true);
        Account other = account("NUTRITIONIST", true);
        verifyProfessional(other);
        Account unrelated = account("PATIENT", true);
        denied(() -> proposal(other, patient, consent));
        denied(() -> proposal(professional, unrelated, consent));
        denied(() -> service.revoke(other.email(), consent));
        denied(() -> service.revoke(unrelated.email(), consent));
        service.revoke(patient.email(), consent);
        service.revoke(patient.email(), consent);
        denied(() -> proposal(professional, patient, consent));
        denied(() -> accept(token, true, true));
        clock.now.set(BASE.plus(3, ChronoUnit.MINUTES));
        long newConsent = accept(invite(), true, false);
        assertThat(newConsent).isNotEqualTo(consent);
        denied(() -> proposal(professional, patient, consent));
        proposal(professional, patient, newConsent);
        jdbc.update("delete from users where id=?", patient.id());
        assertThat(jdbc.queryForObject("select count(*) from professional_consents where id in (?,?)", Long.class, consent, newConsent))
            .isZero();
    }

    @Test void declineCancelExpiryUnverifiedReceiverAndDuplicatesAreDenied() {
        var issued = service.issue(professional.email(), patient.email());
        conflict(() -> service.issue(professional.email(), patient.email()));
        jdbc.update("update users set email_verified=false where id=?", patient.id());
        denied(() -> accept(issued.token(), true, true));
        jdbc.update("update users set email_verified=true where id=?", patient.id());
        service.decline(patient.email(), issued.token());
        denied(() -> accept(issued.token(), true, true));
        clock.now.set(BASE.plus(3, ChronoUnit.MINUTES));
        var cancel = service.issue(professional.email(), patient.email());
        service.cancel(professional.email(), cancel.id());
        denied(() -> accept(cancel.token(), true, true));
        clock.now.set(BASE.plus(6, ChronoUnit.MINUTES));
        String expired = invite();
        clock.now.set(BASE.plus(49, ChronoUnit.HOURS));
        denied(() -> accept(expired, true, true));
        assertThat(accept(invite(), true, false)).isPositive();
    }

    @Test void concurrentAcceptanceUsesOneConsentAndRevocationBlocksLaterTransactions() throws Exception {
        String token = invite();
        var barrier = new CyclicBarrier(2);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var a = pool.submit(() -> { barrier.await(5, TimeUnit.SECONDS); return accept(token, true, true); });
            var b = pool.submit(() -> { barrier.await(5, TimeUnit.SECONDS); return accept(token, true, true); });
            long id = a.get(10, TimeUnit.SECONDS);
            assertThat(b.get(10, TimeUnit.SECONDS)).isEqualTo(id);
            assertThat(jdbc.queryForObject("select count(*) from professional_consents where professional_id=? and patient_id=?",
                Long.class, professional.id(), patient.id())).isEqualTo(1L);
            pool.submit(() -> service.revoke(patient.email(), id)).get(10, TimeUnit.SECONDS);
            denied(() -> proposal(professional, patient, id));
        }
    }

    @TestConfiguration
    static class TimeConfiguration {
        @Bean @Primary MutableClock professionalTestClock() { return new MutableClock(); }
    }

    static class MutableClock extends Clock {
        final AtomicReference<Instant> now = new AtomicReference<>(BASE);
        @Override public ZoneId getZone() { return ZoneId.of("America/Montevideo"); }
        @Override public Clock withZone(ZoneId zone) { return Clock.fixed(instant(), zone); }
        @Override public Instant instant() { return now.get(); }
    }
}
