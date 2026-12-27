package uy.miga.users;

import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Consumer;

@Service
@Profile("test")
public class MockEmailService implements EmailService {

    private String lastToken;
    private final Map<String, String> resetTokensByRecipient = new ConcurrentHashMap<>();
    String getResetToken(String recipient) { return resetTokensByRecipient.get(recipient); }
    @Override public void sendPasswordResetEmail(String to, String token) { resetTokensByRecipient.put(to, token); }
    private final Map<String, String> invitationTokens = new ConcurrentHashMap<>();
    private final Map<String, String> invitationKeys = new ConcurrentHashMap<>();
    private final java.util.Set<String> failNextInvites = ConcurrentHashMap.newKeySet();
    private final Map<String, List<String>> invitationAttempts = new ConcurrentHashMap<>();
    public void failNextInvitation(String email) { failNextInvites.add(email); }
    public List<String> invitationAttempts(String email) { return List.copyOf(invitationAttempts.getOrDefault(email, List.of())); }
    public String invitationToken(String email) { return invitationTokens.get(email); }
    public String invitationKey(String email) { return invitationKeys.get(email); }
    @Override public void sendProfessionalInvitationEmail(String to, String token, String idempotencyKey) {
        if (TransactionSynchronizationManager.isActualTransactionActive()) throw new IllegalStateException("Mail inside transaction");
        invitationAttempts.computeIfAbsent(to, ignored -> new java.util.concurrent.CopyOnWriteArrayList<>()).add(idempotencyKey);
        if (failNextInvites.remove(to)) throw new IllegalStateException("Synthetic transient failure");
        invitationTokens.put(to, token);
        invitationKeys.put(to, idempotencyKey);
    }
    private final Map<String, String> tokensByRecipient = new ConcurrentHashMap<>();
    private final List<Boolean> transactionStates = new ArrayList<>();
    private final List<String> recipients = new ArrayList<>();
    private Consumer<String> onSend = recipient -> {};

    @Override
    public void sendVerificationEmail(String to, String token) {
        transactionStates.add(TransactionSynchronizationManager.isActualTransactionActive());
        recipients.add(to);
        onSend.accept(to);
        this.lastToken = token;
        tokensByRecipient.put(to, token);
    }

    List<Boolean> getTransactionStates() { return List.copyOf(transactionStates); }
    List<String> getRecipients() { return List.copyOf(recipients); }
    void setOnSend(Consumer<String> onSend) { this.onSend = onSend; }

    public String getLastToken() {
        return lastToken;
    }

    // Token del último email enviado a esa dirección. Procesa lotes hasta encontrarlo, porque los emails
    // que otros tests registran sin procesar se acumulan y pueden ocupar el primer lote.
    public String tokenAfterProcessing(EmailOutboxWorker worker, String recipient) {
        for (int i = 0; i < 20 && tokensByRecipient.get(recipient) == null; i++) {
            worker.processJobs();
        }
        return tokensByRecipient.get(recipient);
    }

    public void reset() {
        this.lastToken = null;
        resetTokensByRecipient.clear();
        invitationTokens.clear();
        invitationKeys.clear();
        failNextInvites.clear();
        invitationAttempts.clear();
        tokensByRecipient.clear();
        transactionStates.clear();
        recipients.clear();
        onSend = recipient -> {};
    }
}
