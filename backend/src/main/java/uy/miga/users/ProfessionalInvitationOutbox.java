package uy.miga.users;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Encola exclusivamente intenciones, nunca el bearer. */
@Service
public class ProfessionalInvitationOutbox {
    static final String JOB = "PROFESSIONAL_INVITE";
    private final JdbcTemplate jdbc;

    ProfessionalInvitationOutbox(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    @Transactional(propagation = Propagation.MANDATORY)
    public void enqueue(long professionalId, long invitationId, String recipient) {
        jdbc.update("""
            insert into email_outbox(user_id, recipient, job_type, token_id)
            values (?, ?, ?, ?) on conflict (token_id) where job_type = 'PROFESSIONAL_INVITE' do nothing
            """, professionalId, recipient, JOB, invitationId);
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void cancel(long invitationId) {
        jdbc.update("delete from email_outbox where job_type = ? and token_id = ?", JOB, invitationId);
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void deleteRecipient(String email) {
        jdbc.update("delete from email_outbox where job_type = ? and recipient = ?", JOB, email);
    }
}
