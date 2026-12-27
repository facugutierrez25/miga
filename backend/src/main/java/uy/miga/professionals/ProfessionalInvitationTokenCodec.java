package uy.miga.professionals;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Locale;

@Component
class ProfessionalInvitationTokenCodec {
    private static final SecureRandom RANDOM = new SecureRandom();
    private final byte[] key;

    ProfessionalInvitationTokenCodec(@Value("${jwt.secret}") String key) {
        this.key = key.getBytes(StandardCharsets.UTF_8);
    }

    String nonce() {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    String token(String nonce) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(mac("token", nonce));
    }

    // Identidad exacta (la base actual distingue mayúsculas). Para abuso, agrupamos
    // variantes de mayúsculas sin cambiar la identidad ni inferir alias del proveedor.
    String recipient(String email) { return HexFormat.of().formatHex(mac("recipient", email)); }
    String betaRecipient(String email) { return HexFormat.of().formatHex(mac("beta-recipient", email)); }
    String rateRecipient(String email) { return HexFormat.of().formatHex(mac("rate-recipient", email.toLowerCase(Locale.ROOT))); }
    long rateLock(String rateDigest) { return ByteBuffer.wrap(HexFormat.of().parseHex(rateDigest)).getLong(); }

    boolean matches(String expected, String actual) {
        return expected != null && actual != null && MessageDigest.isEqual(
            expected.getBytes(StandardCharsets.US_ASCII), actual.getBytes(StandardCharsets.US_ASCII));
    }

    private byte[] mac(String domain, String data) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key, "HmacSHA256"));
            return mac.doFinal(("miga/professional-invitation/" + domain + "/v1:" + data).getBytes(StandardCharsets.UTF_8));
        } catch (GeneralSecurityException e) { throw new IllegalStateException("No se pudo proteger invitación", e); }
    }

    String hash(String token) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.US_ASCII))); }
        catch (GeneralSecurityException e) { throw new IllegalStateException("No se pudo proteger token", e); }
    }
}
