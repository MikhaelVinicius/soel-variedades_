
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

    @Test
    void cashStockPaymentAndRefund() {

        long product = c.save(
            null,
            j("{\"name\":\"Caneca\",\"price\":2500,\"cost\":1000,\"stock\":2}")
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
            j("{\"items\":[{\"product_id\":" + product + ",\"qty\":2}],\"discount\":0}")
        );

        long pix = p.start(
            sale,
            j("{\"request_id\":\"pix1\",\"method\":\"PIX\",\"mode\":\"MANUAL\",\"amount\":3000,\"fee\":0}")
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
            j("{\"request_id\":\"cash1\",\"method\":\"CASH\",\"mode\":\"MANUAL\",\"amount\":2000,\"received\":5000}")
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

        long item = s.scalar(
            "SELECT id FROM sale_items WHERE sale_id=?",
            sale
        );

        long ret = v.refund(
            j("{\"request_id\":\"ret1\",\"sale_item_id\":" + item + ",\"qty\":1,\"method\":\"CASH\",\"resell\":true}")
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
                j("{\"request_id\":\"ret2\",\"sale_item_id\":" + item + ",\"qty\":2,\"method\":\"CASH\"}")
            )
        );

        f.close(
            j("{\"counted\":9500}")
        );
    }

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
}
