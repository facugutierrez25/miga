package uy.miga.users;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.time.OffsetDateTime;
import java.util.Base64;

@Service
class PasswordResetService {
    static final String JOB = "RESET_PASSWORD";
    private static final SecureRandom RANDOM = new SecureRandom();
    private final JdbcTemplate jdbc;
    private final UsersRepository users;
    private final RefreshTokenRepository refreshTokens;
    private final EmailOutboxJobRepository outbox;
    private final PasswordEncoder encoder;
    private final byte[] key;

    PasswordResetService(JdbcTemplate jdbc, UsersRepository users, RefreshTokenRepository refreshTokens,
                         EmailOutboxJobRepository outbox, PasswordEncoder encoder, @Value("${jwt.secret}") String key) {
        this.jdbc = jdbc;
        this.users = users;
        this.refreshTokens = refreshTokens;
        this.outbox = outbox;
        this.encoder = encoder;
        this.key = key.getBytes(StandardCharsets.UTF_8);
    }

    // Only nonce and hash are stored. The worker reconstructs the bearer with a domain-separated HMAC.
    String deriveToken(String nonce) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key, "HmacSHA256"));
            byte[] output = mac.doFinal(("miga/password-reset/v1:" + nonce).getBytes(StandardCharsets.UTF_8));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(output);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("Password reset token generation failed", e);
        }
    }

    // Account identity is case-sensitive today; do not canonicalize or merge existing accounts here.
    @Transactional
    void request(String email) {
        users.findByEmailForUpdate(email).filter(User::isEmailVerified).ifPresent(user -> {
            // A database-backed cooldown protects a recent link across instances/restarts.
            // The user lock serializes request, password reset and deletion.
            Boolean recent = jdbc.queryForObject(
                "select exists(select 1 from password_reset_tokens where user_id = ? and created_at > clock_timestamp() - interval '2 minutes')",
                Boolean.class, user.getId());
            if (Boolean.TRUE.equals(recent)) return;
            byte[] randomness = new byte[32];
            RANDOM.nextBytes(randomness);
            String nonce = Base64.getUrlEncoder().withoutPadding().encodeToString(randomness);
            jdbc.update("delete from password_reset_tokens where user_id = ?", user.getId());
            outbox.deleteByUserIdAndJobTypeAndStatus(user.getId(), JOB, "PENDING");
            Long tokenId = jdbc.queryForObject(
                "insert into password_reset_tokens(user_id, nonce, token_hash, expires_at) values (?, ?, ?, ?) returning id",
                Long.class, user.getId(), nonce, RefreshTokenService.hash(deriveToken(nonce)), OffsetDateTime.now().plusHours(1));
            outbox.save(new EmailOutboxJob(user.getId(), user.getEmail(), JOB, tokenId));
        });
    }

    // Worker checks that the job is still current and expires before constructing the email.
    String tokenForJob(Long userId, Long tokenId) {
        if (tokenId == null) return null;
        return jdbc.query("select nonce, token_hash from password_reset_tokens where id = ? and user_id = ? and consumed_at is null and expires_at > clock_timestamp()",
            (rs, n) -> {
                String raw = deriveToken(rs.getString("nonce"));
                return RefreshTokenService.hash(raw).equals(rs.getString("token_hash")) ? raw : null;
            }, tokenId, userId).stream().filter(java.util.Objects::nonNull).findFirst().orElse(null);
    }

    @Transactional
    void reset(String token, String password) {
        if (password.getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "La contraseña admite hasta 72 bytes.");
        }
        String hash = RefreshTokenService.hash(token);
        Long userId = jdbc.query("select user_id from password_reset_tokens where token_hash = ? and consumed_at is null and expires_at > clock_timestamp()",
            (rs, n) -> rs.getLong(1), hash).stream().findFirst().orElseThrow(PasswordResetService::invalid);
        // Same user lock as request prevents concurrent replacement or consumption.
        User user = users.findByIdForUpdate(userId).filter(User::isEmailVerified).orElseThrow(PasswordResetService::invalid);
        int consumed = jdbc.update("update password_reset_tokens set consumed_at = clock_timestamp() where user_id = ? and token_hash = ? and consumed_at is null and expires_at > clock_timestamp()", userId, hash);
        if (consumed != 1) throw invalid();
        user.setPasswordHash(encoder.encode(password));
        user.revokeSessions();
        users.flush();
        refreshTokens.revokeAll(userId, OffsetDateTime.now());
        outbox.deleteByUserIdAndJobTypeAndStatus(userId, JOB, "PENDING");
    }

    void deleteExpired() { jdbc.update("delete from password_reset_tokens where expires_at <= clock_timestamp()"); }

    private static ResponseStatusException invalid() {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, "El enlace venció o no es válido.");
    }
}
