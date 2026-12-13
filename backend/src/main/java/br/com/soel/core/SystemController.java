
package br.com.soel.core;

import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import java.nio.file.*;
import java.util.*;

import static br.com.soel.core.Store.*;

@RestController
@RequestMapping("/api")
public class SystemController {

    final Store s;
    final PasswordEncoder encoder;
    final String home;

    public SystemController(
        Store s,
        PasswordEncoder encoder,
        @Value("${soel.home}") String home
    ) {
        this.s = s;
        this.encoder = encoder;
        this.home = home;
    }

    @GetMapping("/health")
    public Map<String, Object> health() {
        return Map.of(
            "app", "soel",
            "ok", true,
            "instance", System.getenv()
                .getOrDefault("SOEL_INSTANCE", "dev")
        );
    }

    @GetMapping("/csrf")
    public Map<String, String> csrf(CsrfToken t) {
        return Map.of("token", t.getToken());
    }

    @GetMapping("/setup")
    public Map<String, Boolean> setup() {
        return Map.of(
            "required",
            s.scalar("SELECT count(*) FROM users") == 0
        );
    }

    @PostMapping("/setup")
    @Transactional
    public Map<String, Object> setup(@RequestBody JsonNode b) {

        check(
            s.scalar("SELECT count(*) FROM users") == 0,
            "Já configurado"
        );

        return createUser(b, "ADMIN");
    }

    private Map<String, Object> createUser(JsonNode b, String role) {

        String user = text(b, "username");
        String pw = text(b, "password");

        check(
            user.matches("[A-Za-z0-9_.-]{3,40}"),
            "Usuário: 3-40 caracteres simples"
        );

        check(
            pw.length() >= 10 &&
            pw.getBytes(
                java.nio.charset.StandardCharsets.UTF_8
            ).length <= 72,
            "Senha: 10 caracteres ou mais, até 72 bytes"
        );

        long id = s.insert(
            "INSERT INTO users(username,password,role) VALUES(?,?,?)",
            user,
            encoder.encode(pw),
            role
        );

        s.audit("USER_CREATE", user);

        return Map.of("id", id);
    }

    @GetMapping("/me")
    public Map<String, Object> me() {
        return s.one(
            "SELECT id,username,role FROM users WHERE username=?",
            s.actor()
        );
    }

    @GetMapping("/admin/users")
    public Object users() {
        return s.list(
            "SELECT id,username,role,active FROM users"
        );
    }

    @PostMapping("/admin/users")
    @Transactional
    public Object user(@RequestBody JsonNode b) {

        String role = text(b, "role");

        check(
            Set.of("ADMIN", "OPERATOR").contains(role),
            "Perfil inválido"
        );

        return createUser(b, role);
    }

    @GetMapping("/admin/audit")
    public Object audit() {
        return s.list(
            "SELECT * FROM audit ORDER BY id DESC LIMIT 500"
        );
    }

    @GetMapping("/settings")
    public Object settings() {
        return s.list("SELECT * FROM settings");
    }

    @PutMapping("/admin/settings")
    @Transactional
    public Object settings(@RequestBody JsonNode b) {

        for (String key : List.of(
            "store_name",
            "cnpj",
            "alert_days"
        )) {

            if (b.has(key)) {

                String val = b.path(key).asText();

                if (key.equals("alert_days")) {
                    check(
                        val.matches("[0-9]{1,2}"),
                        "Dias inválidos"
                    );
                }

                s.exec(
                    "INSERT INTO settings VALUES(?,?) " +
                    "ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                    key,
                    val
                );
            }
        }

        s.audit("SETTINGS", "Preferências atualizadas");

        return Map.of("ok", true);
    }

    @GetMapping("/status")
    public Object status() throws Exception {

        return Map.of(
            "freeBytes",
            Files.getFileStore(Path.of(home)).getUsableSpace(),
            "cash", s.openCash(),
            "time", s.now(),
            "training",
            "true".equals(System.getenv("SOEL_TRAINING")),
            "homologation",
            "true".equals(System.getenv("SOEL_HOMOLOGATION"))
        );
    }

    @GetMapping("/search")
    public Object search(
        @RequestParam(defaultValue = "") String q
    ) {

        String like = "%" + q + "%";

        return Map.of(
            "products",
            s.list(
                "SELECT id,name,price FROM products " +
                "WHERE active=1 AND " +
                "(name LIKE ? OR reference LIKE ? OR CAST(id AS TEXT)=?) " +
                "LIMIT 30",
                like, like, q
            ),
            "sales",
            s.list(
                "SELECT id,at,total,status FROM sales " +
                "WHERE CAST(id AS TEXT)=? LIMIT 20",
                q
            ),
            "suppliers",
            s.list(
                "SELECT id,name FROM suppliers " +
                "WHERE name LIKE ? LIMIT 20",
                like
            )
        );
    }

    @RestControllerAdvice
    static class Errors {

        @ExceptionHandler(
            org.springframework.dao.DataIntegrityViolationException.class
        )
        @ResponseStatus(
            org.springframework.http.HttpStatus.CONFLICT
        )
        Map<String, String> conflict() {
            return Map.of(
                "detail",
                "Dados duplicados ou incompatíveis. Revise os campos."
            );
        }
    }
}