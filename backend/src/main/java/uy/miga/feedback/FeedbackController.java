package uy.miga.feedback;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import uy.miga.users.UserService;

@RestController
@RequestMapping("/api/v1/feedback")
class FeedbackController {
    private final JdbcTemplate jdbc;
    private final UserService users;

    FeedbackController(JdbcTemplate jdbc, UserService users) {
        this.jdbc = jdbc;
        this.users = users;
    }

    enum Category { BUG, SUGGESTION }

    record Request(
        @NotNull(message = "Elegí un tipo de comentario.") Category category,
        @NotBlank(message = "Contanos qué pasó o qué mejorarías.")
        @Size(max = 2000, message = "El comentario admite hasta 2000 caracteres.") String message
    ) {}

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    void create(Authentication auth, @Valid @RequestBody Request request) {
        jdbc.update("INSERT INTO feedback (user_id, category, message) VALUES (?, ?, ?)",
            users.findUserIdByEmail(auth.getName()), request.category().name(), request.message().strip());
    }
}
