package uy.miga.users;

interface EmailService {
    void sendVerificationEmail(String to, String token);
    void sendPasswordResetEmail(String to, String token);
    void sendProfessionalInvitationEmail(String to, String token, String idempotencyKey);
}
