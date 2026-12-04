
package br.com.soel.sales;

import br.com.soel.core.Store;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.*;

import static br.com.soel.core.Store.*;

@Service
public class PaymentService {

    final Store s;
    final List<PaymentProvider> providers;

    public PaymentService(
        Store s,
        List<PaymentProvider> providers
    ) {
        this.s = s;
        this.providers = providers;
    }

    PaymentProvider provider(String mode) {
        return providers.stream()
            .filter(p -> p.mode().equals(mode))
            .findFirst()
            .orElseThrow(
                () -> bad("Operadora real ainda não habilitada")
            );
    }

    @Transactional
    public long start(long sale, JsonNode b) {

        String request = text(b, "request_id");

        var existing = s.list(
            "SELECT id,sale_id FROM payments WHERE request_id=?",
            request
        );

        if (!existing.isEmpty()) {

            check(
                n(existing.getFirst(), "sale_id") == sale,
                "Identificador já utilizado"
            );

            return n(existing.getFirst(), "id");
        }

        var v = s.one(
            "SELECT * FROM sales WHERE id=?",
            sale
        );

        check(
            v.get("status").equals("PAYMENT"),
            "Venda não está em pagamento"
        );

        check(
            s.requireCash() == n(v, "cash_id"),
            "Caixa diferente"
        );

        check(
            s.scalar(
                "SELECT count(*) FROM payments WHERE sale_id=? AND status='PENDING'",
                sale
            ) == 0,
            "Resolva a tentativa pendente antes de cobrar novamente"
        );

        long amount = positive(b, "amount");

        long used = s.scalar(
            "SELECT coalesce(sum(amount),0) FROM payments WHERE sale_id=? AND status IN ('PENDING','APPROVED')",
            sale
        );

        check(
            amount <= n(v, "total") - used,
            "Valor maior que o saldo restante"
        );

        String method = method(b);
        String mode = text(b, "mode");

        check(
            !mode.equals("SIMULATED") ||
            "true".equals(System.getenv("SOEL_TRAINING")),
            "Simulador disponível apenas no ambiente de treinamento"
        );

        Long received = optional(b, "received");
        Long terminal = optional(b, "terminal_id");
        Long fee = optional(b, "fee");

        if (method.equals("CASH")) {

            check(
                mode.equals("MANUAL") &&
                received != null &&
                received >= amount,
                "Informe dinheiro recebido suficiente"
            );

            check(
                fee == null || fee == 0,
                "Dinheiro sem taxa"
            );

            terminal = null;
        }

        if (terminal != null) {

            check(
                s.scalar(
                    "SELECT count(*) FROM terminals WHERE id=? AND active=1",
                    terminal
                ) == 1,
                "Terminal indisponível"
            );
        }

        long id = s.insert(
            "INSERT INTO payments(sale_id,request_id,method,amount,received,mode,status,terminal_id,at,fee) VALUES(?,?,?,?,?,?,?,?,?,?)",
            sale,
            request,
            method,
            amount,
            received,
            mode,
            provider(mode).initialStatus(method),
            terminal,
            s.now(),
            fee
        );

        s.audit("PAYMENT_START", Long.toString(id));

        return id;
    }

    @Transactional
    public void confirm(long id, JsonNode b) {

        var p = s.one(
            "SELECT * FROM payments WHERE id=?",
            id
        );

        var sale = s.one(
            "SELECT * FROM sales WHERE id=?",
            p.get("sale_id")
        );

        check(
            sale.get("status").equals("PAYMENT"),
            "Venda indisponível"
        );

        check(
            s.requireCash() == n(sale, "cash_id"),
            "Caixa diferente"
        );

        check(
            b.path("received").isBoolean(),
            "Confirme se recebeu ou verificou recusa"
        );

        if (
            p.get("status").equals("APPROVED") &&
            b.path("received").asBoolean()
        ) {
            return;
        }

        check(
            p.get("status").equals("PENDING"),
            "Pagamento já resolvido"
        );

        String status = provider(
            p.get("mode").toString()
        ).confirmStatus(
            "PENDING",
            b.path("received").asBoolean()
        );

        s.exec(
            "UPDATE payments SET status=?,external_ref=? WHERE id=?",
            status,
            opt(b, "external_ref"),
            id
        );

        s.audit("PAYMENT_CONFIRM", id + ":" + status);
    }

    @Transactional
    public void voidPayment(long id, JsonNode b) {

        var p = s.one(
            "SELECT * FROM payments WHERE id=?",
            id
        );

        var sale = s.one(
            "SELECT * FROM sales WHERE id=?",
            p.get("sale_id")
        );

        check(
            sale.get("status").equals("PAYMENT"),
            "Use devolução para venda concluída"
        );

        check(
            p.get("status").equals("APPROVED"),
            "Apenas pagamento aprovado"
        );

        check(
            b.path("verified").asBoolean(false),
            "Confirme estorno ou devolução efetiva antes de registrar"
        );

        s.exec(
            "UPDATE payments SET status='VOID' WHERE id=?",
            id
        );

        s.audit(
            "PAYMENT_VOID",
            id + ":" + text(b, "reason")
        );
    }

    @org.springframework.scheduling.annotation.Scheduled(fixedDelay = 2000)
    @Transactional
    public void simulateAutomaticConfirmation() {

        if (!"true".equals(System.getenv("SOEL_TRAINING"))) {
            return;
        }

        for (var p : s.list(
            "SELECT id FROM payments WHERE mode='SIMULATED' AND status='PENDING' AND at<=?",
            iso(s.currentInstant().minusSeconds(3))
        )) {

            s.exec(
                "UPDATE payments SET status='APPROVED',external_ref=? WHERE id=? AND status='PENDING'",
                "SIM-" + p.get("id"),
                p.get("id")
            );

            s.audit(
                "SIMULATED_APPROVAL",
                String.valueOf(p.get("id"))
            );
        }
    }
}
