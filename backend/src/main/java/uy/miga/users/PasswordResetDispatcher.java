package uy.miga.users;

import jakarta.annotation.PreDestroy;
import org.slf4j.LoggerFactory;
import org.slf4j.Logger;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/**
 * The HTTP path never looks up accounts, touches the database, or sends email.
 * Bounded, in-memory queue only; failure/overload has the same public 202 response.
 */
@Component
@ConditionalOnProperty(name = "app.password-reset.enabled", havingValue = "true")
class PasswordResetDispatcher {
    private static final Logger log = LoggerFactory.getLogger(PasswordResetDispatcher.class);
    private final PasswordResetService resets;
    private final ThreadPoolExecutor executor;

    PasswordResetDispatcher(PasswordResetService resets) {
        this.resets = resets;
        this.executor = new ThreadPoolExecutor(1, 1, 0L, TimeUnit.MILLISECONDS, new ArrayBlockingQueue<>(128),
            task -> {
                var thread = new Thread(task, "password-reset-dispatch");
                thread.setDaemon(true);
                return thread;
            }, new ThreadPoolExecutor.AbortPolicy());
    }

    CompletableFuture<Void> submit(String email) {
        try {
            return CompletableFuture.runAsync(() -> {
                try { resets.request(email); }
                catch (RuntimeException e) {
                    // Never log address, token, request body or exception message.
                    log.warn("No se pudo procesar una solicitud de recuperación: {}", e.getClass().getSimpleName());
                }
            }, executor);
        } catch (RejectedExecutionException ignored) {
            // In saturation or shutdown, never execute synchronously or reveal account status.
            return CompletableFuture.completedFuture(null);
        }
    }

    @PreDestroy void close() { executor.shutdownNow(); }
}
