package br.com.soel;

import br.com.soel.catalog.CatalogController;
import br.com.soel.catalog.CatalogService;
import br.com.soel.core.Store;
import br.com.soel.finance.FinanceService;
import br.com.soel.sales.SaleService;
import br.com.soel.sales.PaymentService;
import br.com.soel.backup.BackupCrypto;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.web.server.ResponseStatusException;
import java.nio.file.*;
import java.util.UUID;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.MOCK,properties="spring.task.scheduling.enabled=false")
class FinalImprovementsTest {
    static final Path HOME;
    static {
        try { HOME=Files.createTempDirectory("soel-final-test-"); }
        catch(Exception e){throw new IllegalStateException(e);}
    }
    @DynamicPropertySource static void properties(DynamicPropertyRegistry r){r.add("soel.home",HOME::toString);}
    @Autowired Store s;
    @Autowired CatalogService c;
    @Autowired CatalogController catalog;
    @Autowired FinanceService f;
    @Autowired SaleService sales;
    @Autowired PaymentService payments;
    JsonNode j(String json){return s.parse(json);}
    long product(String name,Long cost,long stock){return c.save(null,j("{\"name\":\""+name+"\",\"price\":5000,\"cost\":"+cost+",\"stock\":"+stock+"}"));}
    long account(String direction){return f.account(j("{\"direction\":\""+direction+"\",\"description\":\"Conta de teste\",\"amount\":1200,\"due\":\""+s.today()+"\"}"));}
    @Test void schemaAndBackupVersion() throws Exception {
        assertEquals(2,s.scalar("SELECT version FROM schema_version"));
        assertTrue(s.list("PRAGMA foreign_key_check").isEmpty());
        BackupCrypto.verify(HOME.resolve("soel.db"));
    }
    @Test void migrationPreservesLegacyRecords() throws Exception {
        Path db=Files.createTempDirectory("soel-legacy-").resolve("legacy.db");
        try(var connection=java.sql.DriverManager.getConnection("jdbc:sqlite:"+db.toAbsolutePath());var st=connection.createStatement()) {
            st.execute("PRAGMA foreign_keys=ON");
            org.springframework.jdbc.datasource.init.ScriptUtils.executeSqlScript(connection,new org.springframework.core.io.ClassPathResource("schema.sql"));
            st.execute("INSERT INTO suppliers(id,name,contact) VALUES(3,'Fornecedor antigo','Contato antigo')");
            st.execute("INSERT INTO products(id,name,price,cost,stock) VALUES(5,'Produto antigo',1000,400,2)");
            st.execute("INSERT INTO purchases(id,supplier_id,at,total) VALUES(8,3,'2026-12-10T00:00:00.000Z',800)");
            st.execute("INSERT INTO purchase_items(id,purchase_id,product_id,qty,cost) VALUES(9,8,5,2,400)");
            st.execute("INSERT INTO accounts(id,direction,description,amount,due,paid_at,method) VALUES(10,'PAY','Conta antiga',300,'2026-12-10','2026-12-10T00:00:00.000Z','PIX')");
            st.execute("INSERT INTO expenses(id,at,description,amount,method,account_id) VALUES(11,'2026-12-10T00:00:00.000Z','Conta antiga',300,'PIX',10)");
            connection.setAutoCommit(false);
            org.springframework.jdbc.datasource.init.ScriptUtils.executeSqlScript(connection,new org.springframework.core.io.ClassPathResource("migration-v2.sql"));
            connection.commit();connection.setAutoCommit(true);
            org.springframework.jdbc.datasource.init.ScriptUtils.executeSqlScript(connection,new org.springframework.core.io.ClassPathResource("schema.sql"));
            try(var rs=st.executeQuery("SELECT version FROM schema_version")){assertTrue(rs.next());assertEquals(2,rs.getInt(1));assertFalse(rs.next());}
            try(var rs=st.executeQuery("SELECT total,known_total FROM purchases WHERE id=8")){assertTrue(rs.next());assertEquals(800,rs.getInt(1));assertEquals(800,rs.getInt(2));}
            try(var rs=st.executeQuery("SELECT contact FROM suppliers WHERE id=3")){assertTrue(rs.next());assertEquals("Contato antigo",rs.getString(1));}
            try(var rs=st.executeQuery("SELECT product_id FROM supplier_products WHERE supplier_id=3")){assertTrue(rs.next());assertEquals(5,rs.getInt(1));}
            try(var rs=st.executeQuery("SELECT expense_id FROM account_events WHERE account_id=10")){assertTrue(rs.next());assertEquals(11,rs.getInt(1));}
            try(var rs=st.executeQuery("PRAGMA foreign_key_check")){assertFalse(rs.next());}
        }
        BackupCrypto.verify(db);
    }
    @Test void purchaseWithoutCostAndMultipleSuppliers(){
        long a=s.scalar("SELECT count(*) FROM suppliers");
        catalog.supplier(j("{\"name\":\"Fornecedor A\",\"phone\":\"87999999999\",\"email\":\"teste@example.com\"}"));
        catalog.supplier(j("{\"name\":\"Fornecedor B\"}"));
        assertEquals(a+2,s.scalar("SELECT count(*) FROM suppliers"));
        long supplier=s.scalar("SELECT max(id) FROM suppliers");
        long other=s.scalar("SELECT max(id) FROM suppliers WHERE id<?",supplier);
        long p=product("Produto com custo anterior",1000L,2);
        long q=product("Produto custo conhecido",null,0);
        long purchase=c.purchase(j("{\"supplier_id\":"+supplier+",\"items\":[{\"product_id\":"+p+",\"qty\":3,\"cost\":null},{\"product_id\":"+q+",\"qty\":2,\"cost\":700}]}"));
        assertEquals(5,Store.n(c.product(p),"stock"));
        assertNull(c.product(p).get("cost"));
        assertEquals(700,Store.n(c.product(q),"cost"));
        assertNull(s.one("SELECT total FROM purchases WHERE id=?",purchase).get("total"));
        assertEquals(1400,s.scalar("SELECT known_total FROM purchases WHERE id=?",purchase));
        assertNull(s.one("SELECT cost FROM purchase_items WHERE purchase_id=? AND product_id=?",purchase,p).get("cost"));
        catalog.linkProduct(other,j("{\"product_id\":"+p+"}"));
        assertEquals(2,s.scalar("SELECT count(*) FROM supplier_products WHERE product_id=?",p));
        catalog.unlinkProduct(other,p);
        assertEquals(1,s.scalar("SELECT count(*) FROM supplier_products WHERE product_id=?",p));
        assertEquals(1,s.scalar("SELECT count(*) FROM purchase_items WHERE purchase_id=? AND product_id=?",purchase,p));
        long zero=product("Produto custo zero explícito",null,0);
        long zeroPurchase=c.purchase(j("{\"items\":[{\"product_id\":"+zero+",\"qty\":1,\"cost\":0}]}"));
        assertEquals(0,Store.n(c.product(zero),"cost"));
        assertEquals(0,s.scalar("SELECT total FROM purchases WHERE id=?",zeroPurchase));
    }
    @Test void editDeleteCancelAndReverseAccounts(){
        long editable=account("PAY");
        f.editAccount(editable,j("{\"description\":\"Editada\",\"amount\":2000,\"due\":\""+s.today()+"\"}"));
        assertEquals(2000,s.scalar("SELECT amount FROM accounts WHERE id=?",editable));
        f.deleteAccount(editable);
        assertEquals(0,s.scalar("SELECT count(*) FROM accounts WHERE id=?",editable));
        long cancelled=account("PAY");
        f.cancelAccount(cancelled,j("{\"reason\":\"Duplicada\"}"));
        assertNotNull(s.one("SELECT cancelled_at FROM accounts WHERE id=?",cancelled).get("cancelled_at"));
        assertThrows(ResponseStatusException.class,()->f.settle(cancelled,j("{\"method\":\"PIX\"}")));
        assertThrows(ResponseStatusException.class,()->f.deleteAccount(cancelled));
        long cash=f.open(j("{\"opening\":10000}"));
        long pay=account("PAY");
        f.settle(pay,j("{\"method\":\"CASH\"}"));
        f.settle(pay,j("{\"method\":\"CASH\"}"));
        assertEquals(8800,Store.n(f.cash(cash),"live_expected"));
        assertThrows(ResponseStatusException.class,()->f.deleteAccount(pay));
        f.reverseAccount(pay,j("{\"reason\":\"Quitação incorreta\"}"));
        assertEquals(10000,Store.n(f.cash(cash),"live_expected"));
        assertNull(s.one("SELECT paid_at FROM accounts WHERE id=?",pay).get("paid_at"));
        assertEquals(1,s.scalar("SELECT count(*) FROM account_events WHERE account_id=? AND kind='REVERSE'",pay));
        assertEquals(1,s.scalar("SELECT count(*) FROM expenses WHERE reversed_at IS NOT NULL AND description='Conta de teste'"));
        assertThrows(ResponseStatusException.class,()->f.deleteAccount(pay));
        f.settle(pay,j("{\"method\":\"CASH\"}"));
        assertEquals(8800,Store.n(f.cash(cash),"live_expected"));
        f.reverseAccount(pay,j("{\"reason\":\"Correção\"}"));
        long receive=account("RECEIVE");
        f.settle(receive,j("{\"method\":\"CASH\"}"));
        assertEquals(11200,Store.n(f.cash(cash),"live_expected"));
        f.close(j("{\"counted\":11200}"));
        assertThrows(ResponseStatusException.class,()->f.reverseAccount(receive,j("{\"reason\":\"Caixa encerrado\"}")));
        assertEquals(11200,Store.n(f.cash(cash),"live_expected"));
    }
    @Test void partialResultDoesNotTreatUnknownCostAsZero(){
        long cash=f.open(j("{\"opening\":0}"));
        long p=product("Venda custo conhecido",2000L,1),q=product("Venda custo desconhecido",null,1);
        long sale=sales.draft(j("{\"request_id\":\""+UUID.randomUUID()+"\"}"));
        sales.prepare(sale,j("{\"items\":[{\"product_id\":"+p+",\"qty\":1},{\"product_id\":"+q+",\"qty\":1}],\"discount\":0}"));
        long payment=payments.start(sale,j("{\"request_id\":\""+UUID.randomUUID()+"\",\"method\":\"CASH\",\"mode\":\"MANUAL\",\"amount\":10000,\"received\":10000}"));
        payments.confirm(payment,j("{\"received\":true}"));
        sales.complete(sale);
        var summary=f.cash(cash);
        assertEquals(10000,Store.n(summary,"sales"));
        assertEquals(3000,Store.n(summary,"gross_margin_known"));
        assertEquals(5000,Store.n(summary,"unknown_revenue"));
        assertEquals(1,Store.n(summary,"unknown_qty"));
        assertEquals(Boolean.TRUE,summary.get("result_incomplete"));
        assertEquals(3000,Store.n(summary,"session_result"));
        var report=f.report(s.today(),s.today());
        assertEquals(5000,Store.n(report,"unknown_revenue"));
        assertEquals(3000,Store.n(report,"gross_margin_known"));
        assertEquals(Boolean.TRUE,report.get("result_incomplete"));
        f.close(j("{\"counted\":10000}"));
    }
}
