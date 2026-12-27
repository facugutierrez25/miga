package uy.miga.users;

import jakarta.servlet.http.Cookie;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.FilterChainProxy;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import java.util.UUID;
import java.util.Map;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.MOCK, properties = "app.password-reset.enabled=true")
@ActiveProfiles("test")
class PasswordResetIntegrationTest {
    @Autowired WebApplicationContext context;
    @Autowired FilterChainProxy security;
    @Autowired UsersRepository users;
    @Autowired PasswordEncoder encoder;
    @Autowired MockEmailService email;
    @Autowired EmailOutboxWorker worker;
    @Autowired JdbcTemplate jdbc;
    @Autowired RefreshTokenService refreshTokens;
    @Autowired UserService userService;
    @Autowired PasswordResetDispatcher dispatcher;
    final ObjectMapper json = new ObjectMapper();
    MockMvc mvc;
    static final String OLD = "Segura1234!";
    static final String NEW = "Nueva9876!";

    @BeforeEach void setup() {
        mvc = MockMvcBuilders.webAppContextSetup(context).addFilters(security).build();
        email.reset();
    }

    User account(boolean verified) {
        User user = new User();
        user.setEmail("reset-" + UUID.randomUUID() + "@example.test");
        user.setPasswordHash(encoder.encode(OLD));
        user.setEmailVerified(verified);
        user.setRole(Role.PATIENT);
        return users.saveAndFlush(user);
    }

    MvcResult login(User user, String password) throws Exception {
        return mvc.perform(post("/api/v1/users/login").contentType(MediaType.APPLICATION_JSON)
            .content(json.writeValueAsString(Map.of("email", user.getEmail(), "password", password))))
            .andExpect(status().isOk()).andReturn();
    }

    void request(String address) throws Exception {
        mvc.perform(post("/api/v1/auth/request-password-reset").contentType(MediaType.APPLICATION_JSON)
            .content(json.writeValueAsString(Map.of("email", address))))
            .andExpect(status().isAccepted()).andExpect(content().string(""));
        // Single-worker FIFO fence: wait for prior async work without arbitrary sleeps.
        dispatcher.submit("fence-" + UUID.randomUUID() + "@example.test").get(10, java.util.concurrent.TimeUnit.SECONDS);
    }

    String deliver(User user) throws Exception {
        request(user.getEmail());
        for (int i = 0; i < 20 && email.getResetToken(user.getEmail()) == null; i++) worker.processJobs();
        assertThat(email.getResetToken(user.getEmail())).isNotBlank().hasSize(43);
        return email.getResetToken(user.getEmail());
    }

    org.springframework.test.web.servlet.ResultActions reset(String raw) throws Exception {
        return mvc.perform(post("/api/v1/auth/reset-password").contentType(MediaType.APPLICATION_JSON)
            .content(json.writeValueAsString(Map.of("token", raw, "password", NEW))));
    }

    @Test void consumesOnlyOnceAndRevokesAllSessionsImmediately() throws Exception {
        User user = account(true);
        var before = login(user, OLD);
        String jwt = json.readTree(before.getResponse().getContentAsString()).path("token").asText();
        String header = before.getResponse().getHeader(HttpHeaders.SET_COOKIE);
        String refresh = header.substring(AuthCookies.NAME.length() + 1, header.indexOf(';'));
        String raw = deliver(user);
        assertThat(jdbc.queryForMap("select nonce, token_hash from password_reset_tokens where user_id=?", user.getId()))
            .containsEntry("token_hash", RefreshTokenService.hash(raw)).doesNotContainValue(raw);
        reset(raw).andExpect(status().isNoContent());
        reset(raw).andExpect(status().isBadRequest());
        // Consumed row retains cooldown, preventing immediate new mail.
        email.reset();
        request(user.getEmail());
        worker.processJobs();
        assertThat(email.getResetToken(user.getEmail())).isNull();
        mvc.perform(get("/api/v1/users/me").header("Authorization", "Bearer " + jwt)).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/auth/refresh").header("Origin", "http://localhost:5173")
            .cookie(new Cookie(AuthCookies.NAME, refresh))).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/users/login").contentType(MediaType.APPLICATION_JSON)
            .content(json.writeValueAsString(Map.of("email", user.getEmail(), "password", OLD)))).andExpect(status().isUnauthorized());
        login(user, NEW);
        // A login authenticated before reset cannot issue a new session with old credentials.
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> refreshTokens.issue(user))
            .isInstanceOf(InvalidCredentialsException.class);
    }

    @Test void newRequestReplacesPreviousTokenAndDeletionCascades() throws Exception {
        User user = account(true);
        String first = deliver(user);
        email.reset();
        request(user.getEmail());
        worker.processJobs();
        assertThat(email.getResetToken(user.getEmail())).isNull();
        assertThat(jdbc.queryForObject("select token_hash from password_reset_tokens where user_id=?", String.class, user.getId()))
            .isEqualTo(RefreshTokenService.hash(first));
        jdbc.update("update password_reset_tokens set created_at=clock_timestamp()-interval '3 minutes' where user_id=?", user.getId());
        String second = deliver(user);
        assertThat(second).isNotEqualTo(first);
        reset(first).andExpect(status().isBadRequest());
        reset("invalid").andExpect(status().isBadRequest());
        reset("q".repeat(43)).andExpect(status().isBadRequest());
        // Verify an existing pending reset is removed with its owning account.
        userService.deleteAccount(user.getEmail(), OLD);
        assertThat(jdbc.queryForObject("select count(*) from password_reset_tokens where user_id=?", Long.class, user.getId())).isZero();
        reset(second).andExpect(status().isBadRequest());
    }

    @Test void refreshRacingResetCannotCreatePostResetCredentials() throws Exception {
        User user = account(true);
        String refresh = refreshTokens.issue(user);
        String raw = deliver(user);
        try (var executor = java.util.concurrent.Executors.newFixedThreadPool(2)) {
            var start = new java.util.concurrent.CountDownLatch(1);
            var rotation = executor.submit(() -> { start.await(); return refreshTokens.rotate(refresh); });
            var reset = executor.submit(() -> { start.await(); return reset(raw).andReturn().getResponse().getStatus(); });
            start.countDown();
            assertThat(reset.get(15, java.util.concurrent.TimeUnit.SECONDS)).isEqualTo(204);
            var result = rotation.get(15, java.util.concurrent.TimeUnit.SECONDS);
            assertThat(refreshTokens.rotate(refresh)).isEmpty();
            result.ifPresent(r -> assertThat(refreshTokens.rotate(r.token())).isEmpty());
        }
    }

    @Test void concurrentConsumptionSucceedsOnlyOnce() throws Exception {
        User user = account(true);
        String raw = deliver(user);
        try (var executor = java.util.concurrent.Executors.newFixedThreadPool(2)) {
            var start = new java.util.concurrent.CountDownLatch(1);
            java.util.concurrent.Callable<Integer> consume = () -> {
                start.await();
                return reset(raw).andReturn().getResponse().getStatus();
            };
            var first = executor.submit(consume);
            var second = executor.submit(consume);
            start.countDown();
            assertThat(java.util.List.of(first.get(15, java.util.concurrent.TimeUnit.SECONDS),
                second.get(15, java.util.concurrent.TimeUnit.SECONDS))).containsExactlyInAnyOrder(204, 400);
        }
        assertThat(jdbc.queryForObject("select auth_epoch from users where id=?", Long.class, user.getId())).isEqualTo(1L);
    }

    @Test void sameResponseForUnknownAndUnverifiedAndExpiredTokenRejected() throws Exception {
        User unverified = account(false);
        request(unverified.getEmail());
        request(UUID.randomUUID() + "@example.test");
        assertThat(jdbc.queryForObject("select count(*) from password_reset_tokens where user_id=?", Long.class, unverified.getId())).isZero();
        User verified = account(true);
        String raw = deliver(verified);
        jdbc.update("update password_reset_tokens set expires_at=now()-interval '1 minute' where user_id=?", verified.getId());
        reset(raw).andExpect(status().isBadRequest());
        login(verified, OLD);
    }
}
