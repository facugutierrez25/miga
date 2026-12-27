package uy.miga.users;

/** Puerto del outbox: módulo users no depende de professionals. */
public interface ProfessionalInvitationDelivery {
    String tokenForJob(long professionalId, long invitationId, String recipient);
    void purge();
}
