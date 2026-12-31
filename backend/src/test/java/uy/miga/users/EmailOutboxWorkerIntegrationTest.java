package uy.miga.users;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import uy.miga.MigaApplication;

import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

// El worker procesa la cola completa: usar un PostgreSQL descartable propio para
// que los trabajos pendientes de otros tests no alteren los envíos ni sus métricas.
@SpringBootTest(classes = MigaApplication.class, properties = {
    "app.email-outbox.poll-interval-ms=3600000",
    "spring.datasource.url=jdbc:tc:postgresql:17-alpine:///miga_email_outbox_worker"
})
@ActiveProfiles("test")
class EmailOutboxWorkerIntegrationTest {

    @Autowired private EmailOutboxWorker worker;
    @Autowired private EmailOutboxJobRepository jobs;
    @Autowired private MockEmailService email;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private PlatformTransactionManager transactionManager;
    @Autowired private io.micrometer.core.instrument.MeterRegistry meters;
    @Autowired private VerificationService verification;
    @Autowired private UsersRepository usersRepository;

    private final List<Long> users = new ArrayList<>();

    @BeforeEach
    void setup() {
        email.reset();
    }

    @AfterEach
    void cleanup() {
        email.reset();
        for (Long id : users) {
            jdbc.update("DELETE FROM email_outbox WHERE user_id = ?", id);
            jdbc.update("DELETE FROM email_verification_tokens WHERE user_id = ?", id);
            jdbc.update("DELETE FROM users WHERE id = ?", id);
        }
    }

    @Test
    void sendsOutsideTransactionAfterClaimCommitEvenWithTransactionalCaller() {
        var job = createJob();
        email.setOnSend(recipient -> {
            var claimed = reload(job);
            assertThat(claimed.getStatus()).isEqualTo("PROCESSING");
            assertThat(claimed.getLockedUntil()).isAfter(OffsetDateTime.now());
            assertThat(claimed.getProcessedAt()).isNull();
        });

        new TransactionTemplate(transactionManager).executeWithoutResult(status -> worker.processJobs());

        assertThat(email.getTransactionStates()).containsExactly(false);
        assertThat(reload(job).getStatus()).isEqualTo("SENT");
        assertThat(reload(job).getProcessedAt()).isNotNull();
        assertThat(reload(job).getLockedUntil()).isNull();
    }

    @Test
    void failureInSecondJobDoesNotRollbackFirstJob() {
        var first = createJob();
        var second = createJob();
        email.setOnSend(recipient -> {
            if (recipient.equals(second.getRecipient())) {
                throw new IllegalStateException("Provider unavailable");
            }
        });

        worker.processJobs();

        assertThat(email.getRecipients()).containsExactly(first.getRecipient(), second.getRecipient());
        assertThat(email.getTransactionStates()).containsExactly(false, false);
        assertThat(reload(first).getStatus()).isEqualTo("SENT");
        var retry = reload(second);
        assertThat(retry.getStatus()).isEqualTo("PENDING");
        assertThat(retry.getAttempts()).isEqualTo(1);
        assertThat(retry.getNextAttemptAt()).isAfter(OffsetDateTime.now());
        assertThat(retry.getLockedUntil()).isNull();
        assertThat(retry.getProcessedAt()).isNull();
    }

    @Test
    void reclaimsExpiredLeaseAndLeavesActiveLeaseAlone() {
        var expired = createJob();
        var active = createJob();
        expired.setStatus("PROCESSING");
        expired.setLockedUntil(OffsetDateTime.now().minusMinutes(1));
        active.setStatus("PROCESSING");
        active.setLockedUntil(OffsetDateTime.now().plusMinutes(5));
        jobs.saveAllAndFlush(List.of(expired, active));

        worker.processJobs();

        assertThat(email.getRecipients()).containsExactly(expired.getRecipient());
        assertThat(reload(expired).getStatus()).isEqualTo("SENT");
        assertThat(reload(active).getStatus()).isEqualTo("PROCESSING");
    }

    @Test
    void exhaustedAttemptsFailPermanently() {
        var job = createJob();
        job.setAttempts(job.getMaxAttempts() - 1);
        jobs.saveAndFlush(job);
        email.setOnSend(recipient -> { throw new IllegalStateException("Provider unavailable"); });

        worker.processJobs();

        var failed = reload(job);
        assertThat(failed.getStatus()).isEqualTo("FAILED");
        assertThat(failed.getAttempts()).isEqualTo(failed.getMaxAttempts());
        assertThat(failed.getProcessedAt()).isNotNull();
        assertThat(failed.getLockedUntil()).isNull();
    }

    @Test
    void staleWorkerCannotOverwriteNewLease() {
        var job = createJob();
        email.setOnSend(recipient -> jdbc.update(
                "UPDATE email_outbox SET locked_until = now() + interval '10 minutes' WHERE id = ?",
                job.getId()));

        worker.processJobs();

        assertThat(reload(job).getStatus()).isEqualTo("PROCESSING");
        assertThat(reload(job).getProcessedAt()).isNull();
    }


    @Test
    void jobForAReplacedTokenIsDiscardedWithoutSending() {
        EmailOutboxJob current = createJob();
        Long tokenId = jdbc.queryForObject(
            "SELECT id FROM email_verification_tokens WHERE user_id = ?", Long.class, current.getUserId());
        jdbc.update("UPDATE email_outbox SET token_id = ? WHERE id = ?", tokenId + 1000, current.getId());

        worker.processJobs();

        assertThat(reload(current).getStatus()).isEqualTo("FAILED");
        assertThat(email.getRecipients()).isEmpty();
    }

    @Test
    void registrationRollbackDoesNotSend() {
        String recipient = UUID.randomUUID() + "@miga.uy";
        Long userId = jdbc.queryForObject("""
                INSERT INTO users (email, password_hash, role) VALUES (?, 'unused', 'PATIENT') RETURNING id
                """, Long.class, recipient);
        users.add(userId);
        TransactionTemplate transaction = new TransactionTemplate(transactionManager);
        transaction.executeWithoutResult(status -> {
            verification.sendVerificationFor(usersRepository.findById(userId).orElseThrow());
            status.setRollbackOnly();
        });

        worker.processJobs();

        assertThat(jdbc.queryForObject("SELECT count(*) FROM email_outbox WHERE user_id = ?", Long.class, userId))
            .isZero();
        assertThat(email.getRecipients()).isEmpty();
    }

    @Test
    void twoWorkersDoNotSendTheSameJob() throws Exception {
        List<EmailOutboxJob> created = new ArrayList<>();
        for (int i = 0; i < 4; i++) created.add(createJob());
        var start = new java.util.concurrent.CountDownLatch(1);
        var executor = java.util.concurrent.Executors.newFixedThreadPool(2);
        try {
            var first = executor.submit(() -> { start.await(); worker.processJobs(); return null; });
            var second = executor.submit(() -> { start.await(); worker.processJobs(); return null; });
            start.countDown();
            first.get(30, java.util.concurrent.TimeUnit.SECONDS);
            second.get(30, java.util.concurrent.TimeUnit.SECONDS);
        } finally {
            executor.shutdownNow();
        }

        List<String> expected = created.stream().map(EmailOutboxJob::getRecipient).toList();
        assertThat(email.getRecipients()).containsExactlyInAnyOrderElementsOf(expected);
        assertThat(created).allSatisfy(job -> assertThat(reload(job).getStatus()).isEqualTo("SENT"));
    }

    @Test
    void sentJobsAreCountedInMetrics() {
        double before = meters.counter("email.outbox.jobs", "result", "sent").count();
        createJob();

        worker.processJobs();

        assertThat(meters.counter("email.outbox.jobs", "result", "sent").count()).isEqualTo(before + 1);
        assertThat(meters.find("email.outbox.pending").gauge()).isNotNull();
    }

    private EmailOutboxJob createJob() {
        String recipient = UUID.randomUUID() + "@miga.uy";
        Long userId = jdbc.queryForObject("""
                INSERT INTO users (email, password_hash, role) VALUES (?, 'unused', 'PATIENT') RETURNING id
                """, Long.class, recipient);
        users.add(userId);
        jdbc.update("""
                INSERT INTO email_verification_tokens (user_id, token, expires_at)
                VALUES (?, ?, now() + interval '1 day')
                """, userId, UUID.randomUUID().toString());
        return jobs.saveAndFlush(new EmailOutboxJob(userId, recipient, "VERIFY_EMAIL", null));
    }

    private EmailOutboxJob reload(EmailOutboxJob job) {
        return jobs.findById(job.getId()).orElseThrow();
    }
}
