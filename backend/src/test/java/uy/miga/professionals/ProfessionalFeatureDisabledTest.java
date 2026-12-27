package uy.miga.professionals;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest
@ActiveProfiles("test")
class ProfessionalFeatureDisabledTest {
    @Autowired WebApplicationContext context;
    @Autowired RequestMappingHandlerMapping requestMappingHandlerMapping;

    @Test void baseDoesNotExposeRoutesOrActivateServiceByDefault() {
        assertThat(context.getBeansOfType(ProfessionalAccessService.class)).isEmpty();
        assertThat(context.getBeansOfType(ProfessionalReadController.class)).isEmpty();
        assertThat(context.getBeansOfType(ProfessionalLinkController.class)).isEmpty();
        assertThat(context.getBeansOfType(ProfessionalAccreditationController.class)).isEmpty();
        assertThat(requestMappingHandlerMapping.getHandlerMethods().keySet()).noneMatch(
            mapping -> mapping.getPatternValues().stream().anyMatch(path -> path.startsWith("/api/v1/professional")));
    }
}
