
package br.com.soel.sales;

import br.com.soel.core.Store;
import br.com.soel.catalog.CatalogService;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.*;

import static br.com.soel.core.Store.*;

@Service
public class SaleService {

    final Store s;
    final CatalogService c;

    public SaleService(Store s, CatalogService c) {
        this.s = s;
        this.c = c;
    }

    public Map<String, Object> sale(long id) {
        return s.one(
            "SELECT * FROM sales WHERE id=?",
            id
        );
    }

    public Map<String, Object> detail(long id) {

        return Map.of(
            "sale",
            sale(id),

            "items",
            s.list(
                "SELECT * FROM sale_items WHERE sale_id=?",
                id
            ),

            "payments",
            s.list(
                "SELECT * FROM payments WHERE sale_id=?",
                id
            ),

            "returns",
            s.list(
                "SELECT r.* FROM returns r JOIN sale_items i ON i.id=r.sale_item_id WHERE i.sale_id=?",
                id
            )
        );
    }

    @Transactional
    public long draft(JsonNode b) {

        String request = text(b, "request_id");

        var existing = s.list(
            "SELECT id FROM sales WHERE request_id=?",
            request
        );

        if (!existing.isEmpty()) {
            return n(existing.getFirst(), "id");
        }

        long id = s.insert(
            "INSERT INTO sales(request_id,at,actor,status) VALUES(?,?,?,'DRAFT')",
            request,
            s.now(),
            s.actor()
        );

        return id;
    }

    @Transactional
    public void saveDraft(long id, JsonNode b) {

        var v = sale(id);

        check(
            Set.of("DRAFT", "SUSPENDED").contains(v.get("status")),
            "Venda já iniciou pagamento"
        );

        check(
            b.path("items").isArray(),
            "Carrinho inválido"
        );

        s.exec(
            "UPDATE sales SET draft=?,status=? WHERE id=?",
            s.stringify(b),
            b.path("suspended").asBoolean()
                ? "SUSPENDED"
                : "DRAFT",
            id
        );

        s.audit("DRAFT_SAVE", Long.toString(id));
    }

    @Transactional
    public void prepare(long id, JsonNode b) {

        var v = sale(id);

        if (v.get("status").equals("PAYMENT")) {
            return;
        }

        check(
            Set.of("DRAFT", "SUSPENDED").contains(v.get("status")),
            "Venda indisponível"
        );

        long cash = s.requireCash();

        var items = b.path("items");

        check(
            items.isArray() &&
            !items.isEmpty() &&
            items.size() <= 200,
            "Carrinho vazio ou muito grande"
        );

        Map<Long, Long> demand = new HashMap<>();

        List<Map<String, Object>> quotes = new ArrayList<>();

        Set<Long> ids = new HashSet<>();

        long gross = 0;
        long base = 0;

        for (var item : items) {

            long p = positive(item, "product_id");
            long qty = positive(item, "qty");

            check(
                ids.add(p),
                "Agrupe produtos repetidos"
            );

            var q = c.quote(p);

            check(
                n(q, "active") == 1 &&
                n(q, "stock") >= qty,
                "Produto indisponível: " + q.get("name")
            );

            q.put("qty", qty);

            quotes.add(q);

            gross = Math.addExact(
                gross,
                Math.multiplyExact(n(q, "price"), qty)
            );

            base = Math.addExact(
                base,
                Math.multiplyExact(
                    n(q, "effective_price"),
                    qty
                )
            );

            if (n(q, "kit") == 1) {

                for (var comp : c.components(p)) {

                    demand.merge(
                        n(comp, "product_id"),
                        Math.multiplyExact(
                            qty,
                            n(comp, "qty")
                        ),
                        Math::addExact
                    );
                }

            } else {

                demand.merge(
                    p,
                    qty,
                    Math::addExact
                );
            }
        }

        for (var e : demand.entrySet()) {

            check(
                n(c.product(e.getKey()), "stock") >= e.getValue(),
                "Estoque insuficiente para os itens/kit"
            );
        }

        long manual = b.has("discount")
            ? nonnegative(b, "discount")
            : 0;

        check(
            manual < base,
            "Desconto deve ser menor que o total"
        );

        long total = base - manual;

        long cumulative = 0;
        long allocated = 0;

        for (var q : quotes) {

            long qty = n(q, "qty");

            long line = Math.multiplyExact(
                n(q, "effective_price"),
                qty
            );

            cumulative += line;

            long target = java.math.BigDecimal
                .valueOf(manual)
                .multiply(
                    java.math.BigDecimal.valueOf(cumulative)
                )
                .divide(
                    java.math.BigDecimal.valueOf(base),
                    0,
                    java.math.RoundingMode.DOWN
                )
                .longValueExact();

            long net = line - (target - allocated);

            allocated = target;

            long item = s.insert(
                "INSERT INTO sale_items(sale_id,product_id,name,qty,original_price,unit_price,promotion_id,cost,net) VALUES(?,?,?,?,?,?,?,?,?)",
                id,
                q.get("id"),
                q.get("name"),
                qty,
                q.get("price"),
                q.get("effective_price"),
                q.get("promotion_id"),
                q.get("cost"),
                net
            );

            if (n(q, "kit") == 1) {

                for (var comp : c.components(n(q, "id"))) {

                    s.exec(
                        "INSERT INTO sale_components VALUES(?,?,?)",
                        item,
                        n(comp, "product_id"),
                        n(comp, "qty")
                    );
                }
            }
        }

        s.exec(
            "UPDATE sales SET status='PAYMENT',cash_id=?,subtotal=?,discount=?,total=?,draft=? WHERE id=?",
            cash,
            gross,
            gross - total,
            total,
            s.stringify(b),
            id
        );

        s.audit("SALE_PREPARE", Long.toString(id));
    }

    @Transactional
    public void complete(long id) {

        var v = sale(id);

        if (v.get("status").equals("COMPLETED")) {
            return;
        }

        check(
            v.get("status").equals("PAYMENT"),
            "Venda não está em pagamento"
        );

        long cash = s.requireCash();

        check(
            cash == n(v, "cash_id"),
            "Caixa diferente"
        );

        check(
            s.scalar(
                "SELECT count(*) FROM payments WHERE sale_id=? AND status='PENDING'",
                id
            ) == 0,
            "Pagamento pendente: consulte antes de finalizar"
        );

        check(
            s.scalar(
                "SELECT coalesce(sum(amount),0) FROM payments WHERE sale_id=? AND status='APPROVED'",
                id
            ) == n(v, "total"),
            "Pagamento não cobre o total"
        );

        for (var i : s.list(
            "SELECT * FROM sale_items WHERE sale_id=?",
            id
        )) {

            long qty = n(i, "qty");
            long product = n(i, "product_id");

            var components = s.list(
                "SELECT * FROM sale_components WHERE item_id=?",
                i.get("id")
            );

            if (components.isEmpty()) {

                c.move(
                    product,
                    -qty,
                    "SALE",
                    "Venda " + id,
                    id
                );

            } else {

                for (var comp : components) {

                    c.move(
                        n(comp, "product_id"),
                        -Math.multiplyExact(
                            qty,
                            n(comp, "qty")
                        ),
                        "SALE_KIT",
                        "Venda " + id,
                        id
                    );
                }
            }
        }

        long physical = s.scalar(
            "SELECT coalesce(sum(amount),0) FROM payments WHERE sale_id=? AND status='APPROVED' AND method='CASH'",
            id
        );

        s.cash(
            cash,
            physical,
            "SALE",
            "Venda " + id
        );

        s.exec(
            "UPDATE sales SET status='COMPLETED',completed_at=? WHERE id=?",
            s.now(),
            id
        );

        s.audit("SALE_COMPLETE", Long.toString(id));
    }

    @Transactional
    public void cancel(long id) {

        var v = sale(id);

        if (v.get("status").equals("CANCELLED")) {
            return;
        }

        check(
            !v.get("status").equals("COMPLETED"),
            "Venda concluída: registre devolução"
        );

        check(
            s.scalar(
                "SELECT count(*) FROM payments WHERE sale_id=? AND status IN ('APPROVED','PENDING')",
                id
            ) == 0,
            "Resolva pagamentos antes de cancelar"
        );

        s.exec(
            "UPDATE sales SET status='CANCELLED' WHERE id=?",
            id
        );

        s.audit("SALE_CANCEL", Long.toString(id));
    }

    @Transactional
    public long refund(JsonNode b) {

        String request = text(b, "request_id");

        var existing = s.list(
            "SELECT id FROM returns WHERE request_id=?",
            request
        );

        if (!existing.isEmpty()) {
            return n(existing.getFirst(), "id");
        }

        long qty = positive(b, "qty");

        Long itemId = optional(b, "sale_item_id");

        long product;
        long amount;

        Long saleId = null;

        String method = method(b);

        boolean resell = b.path("resell").asBoolean(false);

        long cash = s.requireCash();

        if (itemId != null) {

            var i = s.one(
                "SELECT i.*,v.status FROM sale_items i JOIN sales v ON v.id=i.sale_id WHERE i.id=?",
                itemId
            );

            check(
                i.get("status").equals("COMPLETED"),
                "Venda não concluída"
            );

            product = n(i, "product_id");

            saleId = n(i, "sale_id");

            long old = s.scalar(
                "SELECT coalesce(sum(qty),0) FROM returns WHERE sale_item_id=?",
                itemId
            );

            check(
                old + qty <= n(i, "qty"),
                "Quantidade excede a venda"
            );

            long returned = s.scalar(
                "SELECT coalesce(sum(amount),0) FROM returns WHERE sale_item_id=?",
                itemId
            );

            amount = round(
                Math.multiplyExact(
                    n(i, "net"),
                    old + qty
                ),
                n(i, "qty")
            ) - returned;

            var comps = s.list(
                "SELECT * FROM sale_components WHERE item_id=?",
                itemId
            );

            if (resell && !comps.isEmpty()) {

                for (var comp : comps) {

                    c.move(
                        n(comp, "product_id"),
                        Math.multiplyExact(
                            qty,
                            n(comp, "qty")
                        ),
                        "RETURN",
                        "Devolução de kit",
                        saleId
                    );
                }

            } else if (resell) {

                c.move(
                    product,
                    qty,
                    "RETURN",
                    "Devolução",
                    saleId
                );
            }

        } else {

            product = positive(b, "product_id");

            amount = nonnegative(b, "amount");

            check(
                n(c.product(product), "kit") == 0,
                "Devolução avulsa de kit: registre componentes individualmente"
            );

            if (resell) {

                c.move(
                    product,
                    qty,
                    "RETURN",
                    "Devolução avulsa",
                    null
                );
            }
        }

        if (method.equals("CASH")) {

            s.cash(
                cash,
                -amount,
                "RETURN",
                "Devolução produto " + product
            );
        }

        long id = s.insert(
            "INSERT INTO returns(request_id,sale_item_id,product_id,qty,amount,method,resell,at,reason,cash_id) VALUES(?,?,?,?,?,?,?,?,?,?)",
            request,
            itemId,
            product,
            qty,
            amount,
            method,
            resell ? 1 : 0,
            s.now(),
            opt(b, "reason"),
            cash
        );

        s.audit("RETURN", Long.toString(id));

        return id;
    }
}
