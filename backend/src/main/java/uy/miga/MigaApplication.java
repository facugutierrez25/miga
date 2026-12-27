package uy.miga;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@EnableScheduling
public class MigaApplication {

    public static void main(String[] args) {
        if (args.length > 0 && "--professional-admin".equals(args[0])) {
            System.exit(ProfessionalAdminOperator.run(args, System.getenv(), System.out));
            return;
        }
        SpringApplication.run(MigaApplication.class, args);
    }
}
