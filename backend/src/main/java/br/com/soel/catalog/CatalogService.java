
package br.com.soel.catalog;

import br.com.soel.core.Store;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.*;

import static br.com.soel.core.Store.*;

@Service
public class CatalogService {

    final Store s;

    public CatalogService(Store s) {
        this.s = s;
    }

    public Map<String, Object> product(long id) {
        return s.one("SELECT * FROM products WHERE id=?", id);
    }

    @Transactional
    public long save(Long id, JsonNode b) {

        String name = text(b, "name");
        long price = positive(b, "price");

        Long cost = optional(b, "cost");
        Long min = optional(b, "minimum");
        Long cat = optional(b, "category_id");

        String reference = opt(b, "reference");
        String desc = opt(b, "description");
        String image = opt(b, "image");
        String fiscal = opt(b, "fiscal_code");

        check(
            image == null ||
            (image.length() <= 1000000 &&
             image.matches("data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+")),
            "Imagem inválida ou muito grande"
        );

        boolean kit = b.path("kit").asBoolean(false);
        var components = b.path("components");

        if (id == null) {

            id = s.insert(
                "INSERT INTO products(name,reference,category_id,description,image,cost,price,minimum,kit,fiscal_code) VALUES(?,?,?,?,?,?,?,?,?,?)",
                name, reference, cat, desc, image,
                cost, price, min, kit ? 1 : 0, fiscal
            );

            s.exec(
                "INSERT INTO prices(product_id,at,new_price,new_cost,actor) VALUES(?,?,?,?,?)",
                id, s.now(), price, cost, s.actor()
            );

            long initial = b.has("stock")
                ? nonnegative(b, "stock")
                : 0;

            check(
                !kit || initial == 0,
                "Kit virtual não tem estoque próprio"
            );

            if (initial > 0) {
                move(id, initial, "INITIAL", "Estoque inicial", null);
            }

        } else {

            var old = product(id);

            check(
                n(old, "kit") == (kit ? 1 : 0),
                "Não altere o tipo de produto existente"
            );

            s.exec(
                "UPDATE products SET name=?,reference=?,category_id=?,description=?,image=?,cost=?,price=?,minimum=?,fiscal_code=? WHERE id=?",
                name, reference, cat, desc, image,
                cost, price, min, fiscal, id
            );

            if (
                n(old, "price") != price ||
                !Objects.equals(
                    old.get("cost") == null ? null : n(old, "cost"),
                    cost
                )
            ) {
                s.exec(
                    "INSERT INTO prices(product_id,at,old_price,new_price,old_cost,new_cost,actor) VALUES(?,?,?,?,?,?,?)",
                    id, s.now(), old.get("price"), price,
                    old.get("cost"), cost, s.actor()
                );
            }
        }

        if (kit) {

            check(
                components.isArray() && !components.isEmpty(),
                "Informe componentes do kit"
            );

            s.exec("DELETE FROM kit_items WHERE kit_id=?", id);

            for (var c : components) {

                long p = positive(c, "product_id");
                long q = positive(c, "qty");

                var item = product(p);

                check(
                    p != id &&
                    n(item, "kit") == 0 &&
                    n(item, "active") == 1,
                    "Componente inválido"
                );

                s.exec(
                    "INSERT INTO kit_items VALUES(?,?,?)",
                    id, p, q
                );
            }
        }

        s.audit("PRODUCT_SAVE", "Produto " + id);

        return id;
    }

    @Transactional
    public void archive(long id, boolean active) {

        product(id);

        s.exec(
            "UPDATE products SET active=? WHERE id=?",
            active ? 1 : 0, id
        );

        s.audit("PRODUCT_ARCHIVE", id + ":" + active);
    }

    @Transactional
    public void delete(long id) {

        var p = product(id);

        check(
            n(p, "stock") == 0,
            "Não é possível excluir um produto com estoque."
        );

        for (var sale : s.list(
        "SELECT draft FROM sales WHERE status IN ('DRAFT','SUSPENDED')"
)) {
    var draft = s.parse(String.valueOf(sale.get("draft")));

    for (var item : draft.path("items")) {
        check(
            item.path("product_id").asLong(-1) != id,
            "Produto vinculado a uma venda em aberto ou suspensa."
        );
    }
}

        long links = s.scalar(
            """
            SELECT
                (SELECT count(*) FROM sale_items WHERE product_id=?) +
                (SELECT count(*) FROM sale_components WHERE product_id=?) +
                (SELECT count(*) FROM purchase_items WHERE product_id=?) +
                (SELECT count(*) FROM stock_moves WHERE product_id=?) +
                (SELECT count(*) FROM returns WHERE product_id=?) +
                (SELECT count(*) FROM promotions WHERE product_id=?) +
                (SELECT count(*) FROM kit_items WHERE product_id=?)
            """,
            id, id, id, id, id, id, id
        );

        check(
            links == 0,
            "Este produto possui vínculos históricos. Arquive-o em vez de excluí-lo."
        );

        s.exec(
            "DELETE FROM kit_items WHERE kit_id=?",
            id
        );

        s.exec(
            "DELETE FROM prices WHERE product_id=?",
            id
        );

        s.exec(
            "DELETE FROM products WHERE id=?",
            id
        );

        s.audit(
            "PRODUCT_DELETE",
            "Produto " + id + " - " + p.get("name")
        );
    }

    public List<Map<String, Object>> components(long id) {

        return s.list(
            "SELECT k.product_id,k.qty,p.name,p.cost,p.stock,p.active FROM kit_items k JOIN products p ON p.id=k.product_id WHERE kit_id=?",
            id
        );
    }

    public Map<String, Object> quote(long id) {

        var p = new LinkedHashMap<>(product(id));

        var promo = s.list(
            "SELECT * FROM promotions WHERE product_id=? AND active=1 AND starts<=? AND (ends IS NULL OR ends>=?) ORDER BY id DESC LIMIT 1",
            id, s.today(), s.today()
        );

        p.put(
            "effective_price",
            promo.isEmpty()
                ? p.get("price")
                : promo.getFirst().get("price")
        );

        p.put(
            "promotion_id",
            promo.isEmpty()
                ? null
                : promo.getFirst().get("id")
        );

        if (n(p, "kit") == 1) {

            long stock = Long.MAX_VALUE;
            long cost = 0;
            boolean known = true;

            var comps = components(id);

            for (var c : comps) {

                stock = Math.min(
                    stock,
                    n(c, "active") == 0
                        ? 0
                        : n(c, "stock") / n(c, "qty")
                );

                if (c.get("cost") == null) {

                    known = false;

                } else {

                    cost = Math.addExact(
                        cost,
                        Math.multiplyExact(
                            n(c, "cost"),
                            n(c, "qty")
                        )
                    );
                }
            }

            p.put(
                "stock",
                comps.isEmpty() ? 0 : stock
            );

            p.put(
                "cost",
                known && !comps.isEmpty() ? cost : null
            );
        }

        return p;
    }

    public void move(
        long id,
        long delta,
        String kind,
        String reason,
        Long sale
    ) {

        var p = product(id);

        check(
            n(p, "kit") == 0,
            "Movimente componentes, não kit virtual"
        );

        check(
            delta != 0 &&
            s.exec(
                "UPDATE products SET stock=stock+? WHERE id=? AND stock+?>=0",
                delta, id, delta
            ) == 1,
            "Estoque insuficiente: " + p.get("name")
        );

        s.exec(
            "INSERT INTO stock_moves(product_id,at,delta,kind,reason,actor,sale_id) VALUES(?,?,?,?,?,?,?)",
            id, s.now(), delta, kind, reason, s.actor(), sale
        );
    }

    @Transactional
    public void adjustment(JsonNode b) {

        long id = positive(b, "product_id");
        long qty = nonnegative(b, "qty");

        String kind = text(b, "kind");
        String reason = text(b, "reason");

        long delta = switch (kind) {

            case "IN" -> qty;

            case "OUT", "LOSS", "DAMAGE", "PERSONAL" -> -qty;

            case "COUNT" -> qty - n(product(id), "stock");

            default -> throw bad("Tipo inválido");
        };

        if (delta != 0) {
            move(id, delta, kind, reason, null);
        }

        s.audit(
            "STOCK",
            id + ":" + kind + ":" + delta
        );
    }

    @Transactional
    public long promotion(JsonNode b) {

        long id = positive(b, "product_id");
        long price = positive(b, "price");

        var p = product(id);

        check(
            price < n(p, "price"),
            "Promoção deve reduzir o preço"
        );

        String start = date(b, "starts");
        String end = opt(b, "ends");

        if (end != null) {

            end = java.time.LocalDate.parse(end).toString();

            check(
                end.compareTo(start) >= 0,
                "Fim anterior ao início"
            );
        }

        s.exec(
            "UPDATE promotions SET active=0 WHERE product_id=? AND active=1",
            id
        );

        long pid = s.insert(
            "INSERT INTO promotions(product_id,name,price,starts,ends) VALUES(?,?,?,?,?)",
            id, text(b, "name"), price, start, end
        );

        s.audit(
            "PROMOTION",
            "Nova promoção " + pid + " substitui anterior"
        );

        return pid;
    }

    @Transactional
    public long purchase(JsonNode b) {

        var items = b.path("items");

        check(
            items.isArray() && !items.isEmpty(),
            "Informe itens"
        );

        long total = 0;

        for (var i : items) {

            total = Math.addExact(
                total,
                Math.multiplyExact(
                    positive(i, "qty"),
                    nonnegative(i, "cost")
                )
            );
        }

        long id = s.insert(
            "INSERT INTO purchases(supplier_id,at,total,note) VALUES(?,?,?,?)",
            optional(b, "supplier_id"),
            s.now(),
            total,
            opt(b, "note")
        );

        for (var i : items) {

            long p = positive(i, "product_id");
            long qty = positive(i, "qty");
            long cost = nonnegative(i, "cost");

            var old = product(p);

            long oldQty = n(old, "stock");

            Long newCost = oldQty == 0
                ? Long.valueOf(cost)
                : old.get("cost") == null
                    ? null
                    : Long.valueOf(
                        round(
                            Math.addExact(
                                Math.multiplyExact(
                                    oldQty,
                                    n(old, "cost")
                                ),
                                Math.multiplyExact(qty, cost)
                            ),
                            oldQty + qty
                        )
                    );

            s.exec(
                "INSERT INTO purchase_items(purchase_id,product_id,qty,cost) VALUES(?,?,?,?)",
                id, p, qty, cost
            );

            move(
                p,
                qty,
                "PURCHASE",
                "Compra " + id,
                null
            );

            s.exec(
                "UPDATE products SET cost=? WHERE id=?",
                newCost, p
            );

            s.exec(
                "INSERT INTO prices(product_id,at,old_price,new_price,old_cost,new_cost,actor) VALUES(?,?,?,?,?,?,?)",
                p, s.now(), old.get("price"), old.get("price"),
                old.get("cost"), newCost, s.actor()
            );
        }

        s.audit("PURCHASE", "Compra " + id);

        return id;
    }
}
