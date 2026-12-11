package br.com.soel.catalog;

import br.com.soel.core.Store;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.web.bind.annotation.*;
import org.springframework.transaction.annotation.Transactional;
import java.util.*;

import static br.com.soel.core.Store.*;

@RestController
@RequestMapping("/api")
public class CatalogController {

    final Store s;
    final CatalogService c;

    public CatalogController(Store s, CatalogService c) {
        this.s = s;
        this.c = c;
    }

    @GetMapping("/products")
    public Object products(
        @RequestParam(defaultValue = "") String q,
        @RequestParam(defaultValue = "false") boolean archived,
        @RequestParam(defaultValue = "0") int page
    ) {

        String like = "%" + q + "%";

        return s.list(
            "SELECT id FROM products WHERE active=? AND (name LIKE ? OR reference LIKE ? OR CAST(id AS TEXT)=?) ORDER BY name LIMIT 100 OFFSET ?",
            archived ? 0 : 1,
            like,
            like,
            q,
            Math.max(page, 0) * 100
        ).stream()
         .map(m -> c.quote(n(m, "id")))
         .toList();
    }

    @GetMapping("/products/options")
public Object productOptions() {

    return s.list(
        """
        SELECT id, name, reference, kit
        FROM products
        WHERE active = 1
        ORDER BY name COLLATE NOCASE, id
        """
    );
}

    @GetMapping("/products/{id}")
    public Object detail(@PathVariable long id) {

        var p = new LinkedHashMap<>(c.quote(id));

        p.put("components", c.components(id));

        return p;
    }

    @PostMapping("/admin/products")
    public Object create(@RequestBody JsonNode b) {

        return Map.of("id", c.save(null, b));
    }

    @PutMapping("/admin/products/{id}")
    public Object edit(
        @PathVariable long id,
        @RequestBody JsonNode b
    ) {

        return Map.of("id", c.save(id, b));
    }

    @PostMapping("/admin/products/{id}/archive")
    public Object archive(
        @PathVariable long id,
        @RequestBody JsonNode b
    ) {

        c.archive(id, b.path("active").asBoolean());

        return Map.of("ok", true);
    }

    @DeleteMapping("/admin/products/{id}")
    public Object delete(@PathVariable long id) {

        c.delete(id);

        return Map.of("ok", true);
    }

    @GetMapping("/products/{id}/prices")
    public Object prices(@PathVariable long id) {

        return s.list(
            "SELECT * FROM prices WHERE product_id=? ORDER BY id DESC",
            id
        );
    }

    @GetMapping("/categories")
    public Object categories() {

        return s.list(
            "SELECT * FROM categories ORDER BY name"
        );
    }

    @PostMapping("/admin/categories")
    @Transactional
    public Object category(@RequestBody JsonNode b) {

        long id = s.insert(
            "INSERT INTO categories(name) VALUES(?)",
            text(b, "name")
        );

        s.audit("CATEGORY", Long.toString(id));

        return Map.of("id", id);
    }

    @GetMapping("/promotions")
    public Object promotions() {

        return s.list(
            "SELECT r.*,p.name product FROM promotions r JOIN products p ON p.id=r.product_id ORDER BY r.id DESC"
        );
    }

    @PostMapping("/admin/promotions")
    public Object promotion(@RequestBody JsonNode b) {

        return Map.of("id", c.promotion(b));
    }

    @GetMapping("/stock")
    public Object stock() {

        return s.list(
            "SELECT id,name,stock,minimum,cost FROM products WHERE active=1 AND kit=0 ORDER BY name"
        );
    }

    @GetMapping("/stock/moves")
    public Object moves() {

        return s.list(
            "SELECT m.*,p.name FROM stock_moves m JOIN products p ON p.id=m.product_id ORDER BY m.id DESC LIMIT 500"
        );
    }

    @PostMapping("/admin/stock")
    public Object move(@RequestBody JsonNode b) {

        c.adjustment(b);

        return Map.of("ok", true);
    }

    @GetMapping("/suppliers")
    public Object suppliers() {

        return s.list(
            "SELECT * FROM suppliers ORDER BY name"
        );
    }

    @PostMapping("/admin/suppliers")
    @Transactional
    public Object supplier(@RequestBody JsonNode b) {

        long id = s.insert(
            "INSERT INTO suppliers(name,contact,document) VALUES(?,?,?)",
            text(b, "name"),
            opt(b, "contact"),
            opt(b, "document")
        );

        s.audit("SUPPLIER", Long.toString(id));

        return Map.of("id", id);
    }

    @PutMapping("/admin/suppliers/{id}")
    @Transactional
    public Object editSupplier(
        @PathVariable long id,
        @RequestBody JsonNode b
    ) {

        s.one(
            "SELECT id FROM suppliers WHERE id=?",
            id
        );

        s.exec(
            "UPDATE suppliers SET name=?,contact=?,document=? WHERE id=?",
            text(b, "name"),
            opt(b, "contact"),
            opt(b, "document"),
            id
        );

        s.audit("SUPPLIER_EDIT", Long.toString(id));

        return Map.of("ok", true);
    }

    @GetMapping("/purchases")
    public Object purchases() {

        return s.list(
            "SELECT p.*,s.name supplier FROM purchases p LEFT JOIN suppliers s ON s.id=p.supplier_id ORDER BY p.id DESC"
        );
    }

    @GetMapping("/purchases/{id}")
    public Object purchaseDetail(@PathVariable long id) {

        return Map.of(
            "purchase",
            s.one(
                "SELECT * FROM purchases WHERE id=?",
                id
            ),
            "items",
            s.list(
                "SELECT i.*,p.name FROM purchase_items i JOIN products p ON p.id=i.product_id WHERE purchase_id=?",
                id
            )
        );
    }

    @PostMapping("/admin/purchases")
    public Object purchase(@RequestBody JsonNode b) {

        return Map.of("id", c.purchase(b));
    }
}