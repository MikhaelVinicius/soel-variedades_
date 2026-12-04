
package br.com.soel.sales;

import br.com.soel.core.Store;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.web.bind.annotation.*;
import org.springframework.transaction.annotation.Transactional;
import java.util.*;

import static br.com.soel.core.Store.*;

@RestController
@RequestMapping("/api")
public class SaleController {

    final Store s;
    final SaleService v;
    final PaymentService p;

    public SaleController(
        Store s,
        SaleService v,
        PaymentService p
    ) {
        this.s = s;
        this.v = v;
        this.p = p;
    }

    @GetMapping("/sales")
    public Object sales(
        @RequestParam(defaultValue = "") String status
    ) {

        return s.list(
            "SELECT * FROM sales WHERE (?='' OR status=?) ORDER BY id DESC LIMIT 500",
            status,
            status
        );
    }

    @GetMapping("/sales/{id}")
    public Object detail(@PathVariable long id) {
        return v.detail(id);
    }

    @PostMapping("/sales")
    public Object draft(@RequestBody JsonNode b) {
        return Map.of("id", v.draft(b));
    }

    @PutMapping("/sales/{id}/draft")
    public Object save(
        @PathVariable long id,
        @RequestBody JsonNode b
    ) {

        v.saveDraft(id, b);

        return Map.of("ok", true);
    }

    @PostMapping("/sales/{id}/prepare")
    public Object prepare(
        @PathVariable long id,
        @RequestBody JsonNode b
    ) {

        v.prepare(id, b);

        return v.detail(id);
    }

    @PostMapping("/sales/{id}/payments")
    public Object payment(
        @PathVariable long id,
        @RequestBody JsonNode b
    ) {
        return Map.of("id", p.start(id, b));
    }

    @PostMapping("/payments/{id}/confirm")
    public Object confirm(
        @PathVariable long id,
        @RequestBody JsonNode b
    ) {

        p.confirm(id, b);

        return Map.of("ok", true);
    }

    @PostMapping("/payments/{id}/void")
    public Object voidPayment(
        @PathVariable long id,
        @RequestBody JsonNode b
    ) {

        p.voidPayment(id, b);

        return Map.of("ok", true);
    }

    @PostMapping("/sales/{id}/complete")
    public Object complete(@PathVariable long id) {

        v.complete(id);

        return v.detail(id);
    }

    @PostMapping("/sales/{id}/cancel")
    public Object cancel(@PathVariable long id) {

        v.cancel(id);

        return Map.of("ok", true);
    }

    @GetMapping("/returns")
    public Object returns() {

        return s.list(
            "SELECT r.*,p.name FROM returns r JOIN products p ON p.id=r.product_id ORDER BY r.id DESC LIMIT 500"
        );
    }

    @PostMapping("/returns")
    public Object refund(@RequestBody JsonNode b) {
        return Map.of("id", v.refund(b));
    }

    @GetMapping("/terminals")
    public Object terminals() {
        return s.list(
            "SELECT * FROM terminals ORDER BY id"
        );
    }

    @PostMapping("/admin/terminals")
    @Transactional
    public Object terminal(@RequestBody JsonNode b) {

        long id = s.insert(
            "INSERT INTO terminals(name,provider,serial) VALUES(?,?,?)",
            text(b, "name"),
            text(b, "provider"),
            opt(b, "serial")
        );

        s.audit("TERMINAL", Long.toString(id));

        return Map.of("id", id);
    }

    @PostMapping("/admin/terminals/{id}/archive")
    @Transactional
    public Object archive(@PathVariable long id) {

        s.exec(
            "UPDATE terminals SET active=0 WHERE id=?",
            id
        );

        s.audit(
            "TERMINAL_ARCHIVE",
            Long.toString(id)
        );

        return Map.of("ok", true);
    }
}
