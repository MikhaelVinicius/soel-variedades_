
package br.com.soel.fiscal;

import br.com.soel.core.Store;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import java.util.*;

import static br.com.soel.core.Store.*;

@RestController
@RequestMapping("/api/admin/fiscal")
public class FiscalController {

    final Store s;

    final SimulatedFiscalProvider provider;

    public FiscalController(
        Store s,
        SimulatedFiscalProvider provider
    ) {
        this.s = s;
        this.provider = provider;
    }

    @GetMapping
    public Object list() {

        return s.list(
            "SELECT id,sale_id,status,environment,protocol,at,detail FROM fiscal_docs ORDER BY id DESC"
        );
    }

    @PostMapping("/{saleId}/simulate")
    @Transactional
    public Object simulate(@PathVariable long saleId) {

        check(
            "true".equals(System.getenv("SOEL_TRAINING")),
            "Simulação exclusiva para treinamento"
        );

        check(
            s.one(
                "SELECT status FROM sales WHERE id=?",
                saleId
            ).get("status").equals("COMPLETED"),
            "Venda não concluída"
        );

        s.exec(
            "INSERT OR IGNORE INTO fiscal_docs(sale_id,status,environment,protocol,at,detail) VALUES(?,'SIMULATED',?,?,?,?)",
            saleId,
            provider.environment(),
            provider.issue(saleId),
            s.now(),
            "Não é NFC-e; não transmitido à SEFAZ"
        );

        s.audit(
            "FISCAL_SIMULATE",
            Long.toString(saleId)
        );

        return Map.of("status", "SIMULATED");
    }
}
