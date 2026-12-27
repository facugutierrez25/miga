package uy.miga;

import java.io.PrintStream;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.util.Map;

/**
 * Operación de consola para el operador de infraestructura, no un endpoint ni
 * una opción leída del entorno al arrancar el servidor. Nunca cambia el rol.
 */
final class ProfessionalAdminOperator {
    enum Action { GRANT, REVOKE }
    enum Result { CHANGED, UNCHANGED }
    private ProfessionalAdminOperator() {}

    static int run(String[] args, Map<String, String> env, PrintStream out) {
        if (args.length != 5 || !"--professional-admin".equals(args[0])
            || !"--confirm".equals(args[4])) {
            out.println("Uso: --professional-admin grant|revoke <id> <email-exacto> --confirm");
            return 2;
        }
        Action action;
        long id;
        String email = args[3];
        try {
            action = switch (args[1]) {
                case "grant" -> Action.GRANT;
                case "revoke" -> Action.REVOKE;
                default -> throw new IllegalArgumentException();
            };
            id = Long.parseLong(args[2]);
            if (id <= 0 || email.isBlank() || email.length() > 254 || email.codePoints().anyMatch(Character::isISOControl))
                throw new IllegalArgumentException();
        } catch (IllegalArgumentException e) {
            out.println("Operación inválida.");
            return 2;
        }
        // Sin valores por defecto: no conectar accidentalmente a otro entorno.
        var url = env.get("DB_URL");
        var user = env.get("DB_USER");
        var password = env.get("DB_PASSWORD");
        if (url == null || !url.startsWith("jdbc:postgresql://") || user == null || user.isBlank()
            || password == null || password.isEmpty()) {
            out.println("Configuración de base de datos no disponible.");
            return 3;
        }
        try (var connection = DriverManager.getConnection(url, user, password)) {
            var result = apply(connection, action, id, email);
            out.println(result == Result.CHANGED ? "Permiso administrativo actualizado." : "Permiso administrativo sin cambios.");
            return 0;
        } catch (SQLException | IllegalStateException e) {
            // No imprimir URL, credenciales, correo, ID, SQL ni mensajes del driver.
            out.println("No se pudo actualizar el permiso administrativo.");
            return 4;
        }
    }

    static Result apply(Connection connection, Action action, long id, String email) throws SQLException {
        connection.setAutoCommit(false);
        try {
            // Orden de locks compatible con la acreditación: usuario primero.
            try (var stmt = connection.prepareStatement(
                "select role, email_verified from users where id = ? and email = ? for update")) {
                stmt.setLong(1, id);
                stmt.setString(2, email);
                try (var rows = stmt.executeQuery()) {
                    if (!rows.next() || (action == Action.GRANT &&
                        (!rows.getBoolean("email_verified") || !"PATIENT".equals(rows.getString("role"))))) {
                        throw new IllegalStateException("Cuenta no elegible.");
                    }
                }
            }
            String sql = action == Action.GRANT
                ? "insert into professional_admin_capabilities(user_id) values (?) on conflict (user_id) do nothing"
                : "delete from professional_admin_capabilities where user_id = ?";
            final int changed;
            try (var stmt = connection.prepareStatement(sql)) {
                stmt.setLong(1, id);
                changed = stmt.executeUpdate();
            }
            connection.commit();
            return changed == 1 ? Result.CHANGED : Result.UNCHANGED;
        } catch (SQLException | RuntimeException e) {
            connection.rollback();
            throw e;
        }
    }
}
