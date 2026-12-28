package uy.miga.professionals;

import org.junit.jupiter.api.Test;
import uy.miga.users.ProfessionalIdentityService.Identity;
import uy.miga.users.Role;

import static org.assertj.core.api.Assertions.assertThat;

class ProfessionalInternalPreviewTest {
    @Test void requiresExactVerifiedPersonalAccountAndNoDefaultGrant() {
        var account = new Identity(42L, "preview@example.test", Role.PATIENT, true);
        assertThat(ProfessionalAccreditationService.internalPreviewAllowed(account, "")).isFalse();
        assertThat(ProfessionalAccreditationService.internalPreviewAllowed(account, "42:preview@example.test")).isTrue();
        assertThat(ProfessionalAccreditationService.internalPreviewAllowed(account, "43:preview@example.test")).isFalse();
        assertThat(ProfessionalAccreditationService.internalPreviewAllowed(account, "42:other@example.test")).isFalse();
        assertThat(ProfessionalAccreditationService.internalPreviewAllowed(
            new Identity(42L, "preview@example.test", Role.PATIENT, false), "42:preview@example.test")).isFalse();
        assertThat(ProfessionalAccreditationService.internalPreviewAllowed(
            new Identity(42L, "preview@example.test", Role.ADMIN, true), "42:preview@example.test")).isFalse();
        assertThat(ProfessionalAccreditationService.internalPreviewAllowed(
            new Identity(42L, "preview@example.test", Role.NUTRITIONIST, true), "42:preview@example.test")).isFalse();
    }
}
