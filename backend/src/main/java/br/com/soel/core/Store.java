
package br.com.soel.core;

import java.time.*;
import java.util.*;
import java.math.*;
import com.fasterxml.jackson.databind.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;

@Component
public class Store {

    public static final ZoneId ZONE = ZoneId.of("America/Recife");

    public final JdbcTemplate db;
    public final ObjectMapper json;

    public Store(JdbcTemplate db, ObjectMapper json) {
        this.db = db;
        this.json = json;
    }

    public static String iso(Instant i) {
        return new java.time.format.DateTimeFormatterBuilder()
            .appendInstant(3)
            .toFormatter()
            .format(i);
    }

    private record ClockSample(Instant time, long nano) {}

    private volatile ClockSample sample;

    public void verifyClock(Instant time) {
        sample = new ClockSample(time, System.nanoTime());
    }

    public Instant currentInstant() {
        ClockSample x = sample;

        if (x != null) {
            long elapsed = System.nanoTime() - x.nano();

            if (elapsed >= 0 &&
                elapsed < Duration.ofMinutes(20).toNanos()) {
                return x.time().plusNanos(elapsed);
            }
        }

        return Instant.now();
    }

    public String now() {
        return iso(currentInstant());
    }

    public String today() {
        return currentInstant()
            .atZone(ZONE)
            .toLocalDate()
            .toString();
    }

    public String actor() {
        var a = SecurityContextHolder
            .getContext()
            .getAuthentication();

        return a == null ? "system" : a.getName();
    }

    public List<Map<String, Object>> list(String sql, Object... args) {
        return db.queryForList(sql, args);
    }

    public Map<String, Object> one(String sql, Object... args) {
        var rows = list(sql, args);

        if (rows.isEmpty()) {
            throw bad("Registro não encontrado");
        }

        return rows.getFirst();
    }

    public long scalar(String sql, Object... args) {
        return Objects.requireNonNull(
            db.queryForObject(sql, Long.class, args)
        );
    }

    public int exec(String sql, Object... args) {
        return db.update(sql, args);
    }

    public long insert(String sql, Object... args) {
        exec(sql, args);
        return scalar("SELECT last_insert_rowid()");
    }

    public void audit(String action, String detail) {
        exec(
            "INSERT INTO audit(at,actor,action,detail) VALUES(?,?,?,?)",
            now(), actor(), action, detail
        );
    }

    public long openCash() {
        return scalar(
            "SELECT coalesce(max(id),0) FROM cash_sessions WHERE closed IS NULL"
        );
    }

    public long requireCash() {
        long id = openCash();

        check(id > 0, "Abra o caixa primeiro");

        return id;
    }

    public void cash(long id, long amount, String kind, String reason) {
        if (amount != 0) {
            exec(
                "INSERT INTO cash_moves(cash_id,at,amount,kind,reason,actor) VALUES(?,?,?,?,?,?)",
                id, now(), amount, kind, reason, actor()
            );
        }
    }

    public static long n(Map<String, Object> m, String key) {
        return ((Number) m.get(key)).longValue();
    }

    public static long number(JsonNode v, String key) {
        var x = v.path(key);

        check(
            x.isIntegralNumber() && x.canConvertToLong(),
            "Número inteiro inválido: " + key
        );

        return x.longValue();
    }

    public static long positive(JsonNode v, String key) {
        long x = number(v, key);

        check(x > 0 && x <= 1000000000L, "Valor inválido: " + key);

        return x;
    }

    public static long nonnegative(JsonNode v, String key) {
        long x = number(v, key);

        check(x >= 0 && x <= 1000000000L, "Valor inválido: " + key);

        return x;
    }

    public static Long optional(JsonNode v, String key) {
        return v.path(key).isMissingNode() || v.path(key).isNull()
            ? null
            : nonnegative(v, key);
    }

    public static String text(JsonNode v, String key) {
        String x = v.path(key).asText("").strip();

        check(!x.isEmpty() && x.length() <= 500, "Preencha: " + key);

        return x;
    }

    public static String opt(JsonNode v, String key) {
        String x = v.path(key).asText("").strip();

        return x.isEmpty() ? null : x;
    }

    public static String method(JsonNode v) {
        String m = text(v, "method");

        check(
            Set.of("CASH", "PIX", "DEBIT", "CREDIT").contains(m),
            "Forma inválida"
        );

        return m;
    }

    public static void check(boolean ok, String message) {
        if (!ok) {
            throw bad(message);
        }
    }

    public static ResponseStatusException bad(String m) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, m);
    }

    public static String date(JsonNode v, String key) {
        try {
            return LocalDate.parse(text(v, key)).toString();
        } catch (DateTimeException e) {
            throw bad("Data inválida: " + key);
        }
    }

    public String stringify(JsonNode v) {
        return v.toString();
    }

    public JsonNode parse(String s) {
        try {
            return json.readTree(s);
        } catch (Exception e) {
            throw bad("Dados inválidos");
        }
    }

    public static long round(long numerator, long denominator) {
        return BigDecimal.valueOf(numerator)
            .divide(
                BigDecimal.valueOf(denominator),
                0,
                RoundingMode.HALF_UP
            )
            .longValueExact();
    }
}
