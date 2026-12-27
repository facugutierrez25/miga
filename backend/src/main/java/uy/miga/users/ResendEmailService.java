package uy.miga.users;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.context.annotation.Profile;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;

import java.util.List;
import java.util.Map;

// Activo cuando resend.api-key tiene valor, en cualquier entorno excepto test.
@Service
@Profile("!test")
@ConditionalOnExpression("T(org.springframework.util.StringUtils).hasText('${resend.api-key:}')")
class ResendEmailService implements EmailService {

    private final RestClient restClient;
    private final String from;
    private final String baseUrl;

    ResendEmailService(
            @Value("${resend.api-key}") String apiKey,
            @Value("${app.mail.from}") String from,
            @Value("${app.base-url}") String baseUrl,
            @Value("${app.mail.connect-timeout-ms:5000}") int connectTimeoutMs,
            @Value("${app.mail.read-timeout-ms:10000}") int readTimeoutMs) {
        this.from = from;
        this.baseUrl = baseUrl;
        if (connectTimeoutMs <= 0 || readTimeoutMs <= 0) {
            throw new IllegalArgumentException("Mail timeouts must be positive");
        }
        var requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(connectTimeoutMs);
        requestFactory.setReadTimeout(readTimeoutMs);
        this.restClient = RestClient.builder()
                .requestFactory(requestFactory)
                .baseUrl("https://api.resend.com")
                .defaultHeader("Authorization", "Bearer " + apiKey)
                .defaultHeader("Content-Type", "application/json")
                .build();
    }

    @Override
    public void sendPasswordResetEmail(String to, String token) {
        String link = baseUrl + "/restablecer-contrasena#token=" + token;
        String html = """
                <p>Pediste una contraseña nueva para Miga.</p>
                <p><a href="%s">Restablecer contraseña</a></p>
                <p>El enlace vence en una hora. Si no fuiste vos, ignorá este mensaje.</p>
                """.formatted(link);
        restClient.post().uri("/emails")
                .body(Map.of("from", from, "to", List.of(to), "subject", "Restablecé tu contraseña de Miga", "html", html))
                .retrieve().toBodilessEntity();
    }

    @Override
    public void sendProfessionalInvitationEmail(String to, String token, String idempotencyKey) {
        String link = baseUrl + "/invitacion-profesional#token=" + token;
        String html = """
                <p>Recibiste una invitación para vincularte con un profesional en Miga.</p>
                <p><a href="%s">Revisar invitación</a></p>
                <p>El enlace vence a las 48 horas. Iniciá sesión con esta dirección para revisar quién te invita y decidir qué compartir. Si no esperabas esta invitación, ignorala.</p>
                """.formatted(link);
        restClient.post().uri("/emails").header("Idempotency-Key", idempotencyKey)
                .body(Map.of("from", from, "to", List.of(to), "subject", "Tenés una invitación en Miga", "html", html))
                .retrieve().toBodilessEntity();
    }

    @Override
    public void sendVerificationEmail(String to, String token) {
        String link = baseUrl + "/verificar-email?token=" + token;
        String html = """
                <div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:32px 24px">
                  <p style="font-size:22px;font-weight:700;margin:0 0 8px">Verificá tu email</p>
                  <p style="color:#555;margin:0 0 28px">
                    Hacé clic en el botón para confirmar tu cuenta en Miga.
                  </p>
                  <a href="%s"
                     style="display:inline-block;background:#2e7d32;color:#fff;padding:12px 28px;
                            text-decoration:none;border-radius:8px;font-weight:700">
                    Verificar email
                  </a>
                  <p style="color:#999;font-size:13px;margin:28px 0 0">
                    El link expira en 24 horas. Si no creaste una cuenta en Miga, ignorá este email.
                  </p>
                </div>
                """.formatted(link);

        restClient.post()
                .uri("/emails")
                .body(Map.of(
                        "from", from,
                        "to", List.of(to),
                        "subject", "Verificá tu email en Miga",
                        "html", html))
                .retrieve()
                .toBodilessEntity();
    }
}
