
package br.com.soel;

import br.com.soel.core.Store;
import br.com.soel.catalog.CatalogService;
import br.com.soel.finance.FinanceService;
import br.com.soel.sales.*;
import br.com.soel.backup.BackupCrypto;

import com.fasterxml.jackson.databind.JsonNode;

import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.web.server.ResponseStatusException;

import java.nio.file.*;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(
    webEnvironment = SpringBootTest.WebEnvironment.MOCK,
    properties = {
        "spring.task.scheduling.enabled=false"
    }
)
class BusinessTest {

    static final Path HOME;

    static {
        try {
            HOME = Files.createTempDirectory("soel-test-");
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry r) {
        r.add("soel.home", HOME::toString);
    }

    @Autowired
    Store s;

    @Autowired
    CatalogService c;

    @Autowired
    FinanceService f;

    @Autowired
    SaleService v;

    @Autowired
    PaymentService p;

    JsonNode j(String json) {
        return s.parse(json);
    }

    // ==========================================
    // TESTE ORIGINAL: VENDA, CAIXA E DEVOLUÇÃO
    // ==========================================

    @Test
    void cashStockPaymentAndRefund() {

        long product = c.save(
            null,
            j("""
                {
                    "name": "Caneca",
                    "price": 2500,
                    "cost": 1000,
                    "stock": 2
                }
                """)
        );

        long cash = f.open(
            j("{\"opening\":10000}")
        );

        long sale = v.draft(
            j("{\"request_id\":\"sale1\"}")
        );

        assertEquals(
            sale,
            v.draft(j("{\"request_id\":\"sale1\"}"))
        );

        v.prepare(
            sale,
            j("""
                {
                    "items": [
                        {
                            "product_id": %d,
                            "qty": 2
                        }
                    ],
                    "discount": 0
                }
                """.formatted(product))
        );

        long pix = p.start(
            sale,
            j("""
                {
                    "request_id": "pix1",
                    "method": "PIX",
                    "mode": "MANUAL",
                    "amount": 3000,
                    "fee": 0
                }
                """)
        );

        assertThrows(
            RuntimeException.class,
            () -> v.complete(sale)
        );

        p.confirm(
            pix,
            j("{\"received\":true}")
        );

        long money = p.start(
            sale,
            j("""
                {
                    "request_id": "cash1",
                    "method": "CASH",
                    "mode": "MANUAL",
                    "amount": 2000,
                    "received": 5000
                }
                """)
        );

        p.confirm(
            money,
            j("{\"received\":true}")
        );

        v.complete(sale);
        v.complete(sale);

        assertEquals(
            0,
            Store.n(c.product(product), "stock")
        );

        assertEquals(
            12000,
            Store.n(f.cash(cash), "live_expected")
        );

        // Produto vendido não pode ser excluído,
        // mesmo quando seu estoque chega a zero.

        assertThrows(
            ResponseStatusException.class,
            () -> c.delete(product)
        );

        long item = s.scalar(
            "SELECT id FROM sale_items WHERE sale_id=?",
            sale
        );

        long ret = v.refund(
            j("""
                {
                    "request_id": "ret1",
                    "sale_item_id": %d,
                    "qty": 1,
                    "method": "CASH",
                    "resell": true
                }
                """.formatted(item))
        );

        assertEquals(
            2500,
            s.scalar(
                "SELECT amount FROM returns WHERE id=?",
                ret
            )
        );

        assertEquals(
            1,
            Store.n(c.product(product), "stock")
        );

        assertEquals(
            9500,
            Store.n(f.cash(cash), "live_expected")
        );

        assertThrows(
            RuntimeException.class,
            () -> v.refund(
                j("""
                    {
                        "request_id": "ret2",
                        "sale_item_id": %d,
                        "qty": 2,
                        "method": "CASH"
                    }
                    """.formatted(item))
            )
        );

        f.close(
            j("{\"counted\":9500}")
        );
    }

    // ==========================================
    // TESTE ORIGINAL: CRIPTOGRAFIA DO BACKUP
    // ==========================================

    @Test
    void authenticatedEncryption() throws Exception {

        Path a = HOME.resolve("plain");
        Path b = HOME.resolve("enc");
        Path c = HOME.resolve("dec");

        Files.writeString(a, "teste");

        byte[] key = BackupCrypto.key(HOME);

        BackupCrypto.encrypt(a, b, key);
        BackupCrypto.decrypt(b, c, key);

        assertEquals(
            "teste",
            Files.readString(c)
        );

        byte[] tampered = Files.readAllBytes(b);

        tampered[tampered.length - 1] ^= 1;

        Files.write(b, tampered);

        assertThrows(
            Exception.class,
            () -> BackupCrypto.decrypt(
                b,
                HOME.resolve("bad"),
                key
            )
        );
    }

    // ==========================================
    // NOVO TESTE 01: EXCLUSÃO PERMITIDA
    // ==========================================

    @Test
    void deleteProductWithoutLinks() {

        long product = c.save(
            null,
            j("""
                {
                    "name": "Produto cadastrado por engano",
                    "price": 1500,
                    "stock": 0
                }
                """)
        );

        assertEquals(
            1,
            s.scalar(
                "SELECT count(*) FROM products WHERE id=?",
                product
            )
        );

        assertEquals(
            1,
            s.scalar(
                "SELECT count(*) FROM prices WHERE product_id=?",
                product
            )
        );

        c.delete(product);

        assertEquals(
            0,
            s.scalar(
                "SELECT count(*) FROM products WHERE id=?",
                product
            )
        );

        assertEquals(
            0,
            s.scalar(
                "SELECT count(*) FROM prices WHERE product_id=?",
                product
            )
        );

        assertEquals(
            1,
            s.scalar(
                "SELECT count(*) FROM audit WHERE action=? AND detail=?",
                "PRODUCT_DELETE",
                "Produto " + product + " - Produto cadastrado por engano"
            )
        );
    }

    // ==========================================
    // NOVO TESTE 02: PRODUTO COM ESTOQUE
    // ==========================================

    @Test
    void cannotDeleteProductWithStock() {

        long product = c.save(
            null,
            j("""
                {
                    "name": "Produto com estoque",
                    "price": 2000,
                    "stock": 5
                }
                """)
        );

        var error = assertThrows(
            ResponseStatusException.class,
            () -> c.delete(product)
        );

        assertEquals(
            "Não é possível excluir um produto com estoque.",
            error.getReason()
        );

        assertEquals(
            5,
            Store.n(c.product(product), "stock")
        );
    }

    // ==========================================
    // NOVO TESTE 03: HISTÓRICO DE ESTOQUE
    // ==========================================

    @Test
    void cannotDeleteProductWithStockHistory() {

        long product = c.save(
            null,
            j("""
                {
                    "name": "Produto com movimentações",
                    "price": 3000,
                    "stock": 3
                }
                """)
        );

        c.adjustment(
            j("""
                {
                    "product_id": %d,
                    "qty": 3,
                    "kind": "OUT",
                    "reason": "Teste de retirada"
                }
                """.formatted(product))
        );

        assertEquals(
            0,
            Store.n(c.product(product), "stock")
        );

        var error = assertThrows(
            ResponseStatusException.class,
            () -> c.delete(product)
        );

        assertEquals(
            "Este produto possui vínculos históricos. Arquive-o em vez de excluí-lo.",
            error.getReason()
        );

        assertEquals(
            2,
            s.scalar(
                "SELECT count(*) FROM stock_moves WHERE product_id=?",
                product
            )
        );

        // Arquivamento deve continuar permitido.

        c.archive(product, false);

        assertEquals(
            0,
            Store.n(c.product(product), "active")
        );

        c.archive(product, true);

        assertEquals(
            1,
            Store.n(c.product(product), "active")
        );
    }

    // ==========================================
    // NOVO TESTE 04: VENDA SUSPENSA
    // ==========================================

    @Test
    void cannotDeleteProductInSuspendedSale() {

        long product = c.save(
            null,
            j("""
                {
                    "name": "Produto de venda suspensa",
                    "price": 1800,
                    "stock": 0
                }
                """)
        );

        long sale = v.draft(
            j("""
                {
                    "request_id": "test-suspended-delete"
                }
                """)
        );

        v.saveDraft(
            sale,
            j("""
                {
                    "items": [
                        {
                            "product_id": %d,
                            "qty": 1
                        }
                    ],
                    "discount": 0,
                    "suspended": true
                }
                """.formatted(product))
        );

        var error = assertThrows(
            ResponseStatusException.class,
            () -> c.delete(product)
        );

        assertEquals(
            "Produto vinculado a uma venda em aberto ou suspensa.",
            error.getReason()
        );

        assertEquals(
            1,
            s.scalar(
                "SELECT count(*) FROM products WHERE id=?",
                product
            )
        );

        assertEquals(
            "SUSPENDED",
            v.sale(sale).get("status")
        );

        v.cancel(sale);
    }

    // ==========================================
    // NOVO TESTE 05: COMPONENTE DE KIT
    // ==========================================

    @Test
    void cannotDeleteProductLinkedToKit() {

        long product = c.save(
            null,
            j("""
                {
                    "name": "Componente de kit",
                    "price": 1000,
                    "stock": 0
                }
                """)
        );

        long kit = c.save(
            null,
            j("""
                {
                    "name": "Kit de teste",
                    "price": 2500,
                    "kit": true,
                    "components": [
                        {
                            "product_id": %d,
                            "qty": 2
                        }
                    ]
                }
                """.formatted(product))
        );

        var error = assertThrows(
            ResponseStatusException.class,
            () -> c.delete(product)
        );

        assertEquals(
            "Este produto possui vínculos históricos. Arquive-o em vez de excluí-lo.",
            error.getReason()
        );

        assertEquals(
            1,
            s.scalar(
                "SELECT count(*) FROM kit_items WHERE kit_id=? AND product_id=?",
                kit,
                product
            )
        );

        // Um kit sem histórico pode ser excluído,
        // preservando os produtos componentes.

        c.delete(kit);

        assertEquals(
            0,
            s.scalar(
                "SELECT count(*) FROM products WHERE id=?",
                kit
            )
        );

        assertEquals(
            1,
            s.scalar(
                "SELECT count(*) FROM products WHERE id=?",
                product
            )
        );
    }

    // ==========================================
    // NOVO TESTE 06: PROMOÇÃO VINCULADA
    // ==========================================

    @Test
    void cannotDeleteProductWithPromotion() {

        long product = c.save(
            null,
            j("""
                {
                    "name": "Produto promocional",
                    "price": 5000,
                    "stock": 0
                }
                """)
        );

        long promotion = c.promotion(
            j("""
                {
                    "product_id": %d,
                    "name": "Promoção de teste",
                    "price": 3500,
                    "starts": "%s"
                }
                """.formatted(product, s.today()))
        );

        var error = assertThrows(
            ResponseStatusException.class,
            () -> c.delete(product)
        );

        assertEquals(
            "Este produto possui vínculos históricos. Arquive-o em vez de excluí-lo.",
            error.getReason()
        );

        assertEquals(
            1,
            s.scalar(
                "SELECT count(*) FROM promotions WHERE id=?",
                promotion
            )
        );

        assertEquals(
            1,
            s.scalar(
                "SELECT count(*) FROM products WHERE id=?",
                product
            )
        );
    }
}
