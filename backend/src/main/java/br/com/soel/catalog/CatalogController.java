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
    public CatalogController(Store s,CatalogService c){
        this.s=s;
        this.c=c;

    }
    @GetMapping("/products") public Object products(@RequestParam(defaultValue="") String q,@RequestParam(defaultValue="false") boolean archived,@RequestParam(defaultValue="0") int page){
        String like="%"+q+"%";
        return s.list("SELECT id FROM products WHERE active=? AND (name LIKE ? OR reference LIKE ? OR CAST(id AS TEXT)=?) ORDER BY name LIMIT 100 OFFSET ?",archived?0:1,like,like,q,Math.max(page,0)*100).stream().map(m->c.quote(n(m,"id"))).toList();

    }
    @GetMapping("/products/options")
    public Object productOptions() {
        return s.list("""
            SELECT id, name, reference, kit FROM products WHERE active = 1 ORDER BY name COLLATE NOCASE, id
            """);
    }
    @GetMapping("/products/{id}") public Object detail(@PathVariable long id){
        var p=new LinkedHashMap<>(c.quote(id));
        p.put("components",c.components(id));
        // Dados de contato de fornecedores apenas para administradores.
        var auth = org.springframework.security.core.context.SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getAuthorities().stream().anyMatch(a -> a.getAuthority().equals("ROLE_ADMIN"))) {
            p.put("suppliers", s.list("SELECT s.* FROM suppliers s JOIN supplier_products sp ON sp.supplier_id=s.id WHERE sp.product_id=? ORDER BY s.name",id));
        }
        return p;

    }
    @PostMapping("/admin/products") public Object create(@RequestBody JsonNode b){
        return Map.of("id",c.save(null,b));

    }
    @PutMapping("/admin/products/{id}") public Object edit(@PathVariable long id,@RequestBody JsonNode b){
        return Map.of("id",c.save(id,b));

    }
    @PostMapping("/admin/products/{id}/archive") public Object archive(@PathVariable long id,@RequestBody JsonNode b){
        c.archive(id,b.path("active").asBoolean());
        return Map.of("ok",true);

    }
    @DeleteMapping("/admin/products/{id}")
    public Object delete(@PathVariable long id) {
        c.delete(id);
        return Map.of("ok", true);
    }
    @GetMapping("/products/{id}/prices") public Object prices(@PathVariable long id){
        return s.list("SELECT * FROM prices WHERE product_id=? ORDER BY id DESC",id);

    }
    @GetMapping("/categories") public Object categories(){
        return s.list("SELECT * FROM categories ORDER BY name");

    }
    @PostMapping("/admin/categories") @Transactional public Object category(@RequestBody JsonNode b){
        long id=s.insert("INSERT INTO categories(name) VALUES(?)",text(b,"name"));
        s.audit("CATEGORY",Long.toString(id));
        return Map.of("id",id);

    }
    @GetMapping("/promotions") public Object promotions(){
        return s.list("SELECT r.*,p.name product FROM promotions r JOIN products p ON p.id=r.product_id ORDER BY r.id DESC");

    }
    @PostMapping("/admin/promotions") public Object promotion(@RequestBody JsonNode b){
        return Map.of("id",c.promotion(b));

    }
    @GetMapping("/stock") public Object stock(){
        return s.list("SELECT id,name,stock,minimum,cost FROM products WHERE active=1 AND kit=0 ORDER BY name");

    }
    @GetMapping("/stock/moves") public Object moves(){
        return s.list("SELECT m.*,p.name FROM stock_moves m JOIN products p ON p.id=m.product_id ORDER BY m.id DESC LIMIT 500");

    }
    @PostMapping("/admin/stock") public Object move(@RequestBody JsonNode b){
        c.adjustment(b);
        return Map.of("ok",true);

    }
    @GetMapping("/suppliers") public Object suppliers(){
        return s.list("SELECT * FROM suppliers ORDER BY name");

    }
    @PostMapping("/admin/suppliers")
    @Transactional
    public Object supplier(@RequestBody JsonNode b) {
        long id = s.insert("INSERT INTO suppliers(name,contact,document,phone,email,address,description,product_types) VALUES(?,?,?,?,?,?,?,?)",
            text(b,"name"),opt(b,"contact"),opt(b,"document"),opt(b,"phone"),opt(b,"email"),opt(b,"address"),opt(b,"description"),opt(b,"product_types"));
        s.audit("SUPPLIER",Long.toString(id));
        return Map.of("id",id);
    }
    @PutMapping("/admin/suppliers/{id}")
    @Transactional
    public Object editSupplier(@PathVariable long id,@RequestBody JsonNode b) {
        s.one("SELECT id FROM suppliers WHERE id=?",id);
        s.exec("UPDATE suppliers SET name=?,contact=?,document=?,phone=?,email=?,address=?,description=?,product_types=? WHERE id=?",
            text(b,"name"),opt(b,"contact"),opt(b,"document"),opt(b,"phone"),opt(b,"email"),opt(b,"address"),opt(b,"description"),opt(b,"product_types"),id);
        s.audit("SUPPLIER_EDIT",Long.toString(id));
        return Map.of("ok",true);
    }
    @GetMapping("/admin/suppliers/{id}")
    public Object supplierDetail(@PathVariable long id) {
        return Map.of("supplier",s.one("SELECT * FROM suppliers WHERE id=?",id),
            "products",s.list("SELECT p.id,p.name,p.reference,p.active FROM products p JOIN supplier_products sp ON sp.product_id=p.id WHERE sp.supplier_id=? ORDER BY p.name",id),
            "purchases",s.list("SELECT * FROM purchases WHERE supplier_id=? ORDER BY id DESC",id));
    }
    @PostMapping("/admin/suppliers/{id}/products")
    @Transactional
    public Object linkProduct(@PathVariable long id,@RequestBody JsonNode b) {
        s.one("SELECT id FROM suppliers WHERE id=?",id);
        long product = positive(b,"product_id");
        var p = c.product(product);
        check(n(p,"active")==1 && n(p,"kit")==0,"Selecione um produto ativo que não seja kit");
        s.exec("INSERT OR IGNORE INTO supplier_products(supplier_id,product_id) VALUES(?,?)",id,product);
        s.audit("SUPPLIER_LINK",id+":"+product);
        return Map.of("ok",true);
    }
    @DeleteMapping("/admin/suppliers/{id}/products/{product}")
    @Transactional
    public Object unlinkProduct(@PathVariable long id,@PathVariable long product) {
        s.one("SELECT id FROM suppliers WHERE id=?",id);
        s.exec("DELETE FROM supplier_products WHERE supplier_id=? AND product_id=?",id,product);
        s.audit("SUPPLIER_UNLINK",id+":"+product);
        return Map.of("ok",true);
    }
    @GetMapping("/purchases") public Object purchases(){
        return s.list("SELECT p.*,s.name supplier FROM purchases p LEFT JOIN suppliers s ON s.id=p.supplier_id ORDER BY p.id DESC");

    }
    @GetMapping("/purchases/{id}") public Object purchaseDetail(@PathVariable long id){
        return Map.of("purchase",s.one("SELECT * FROM purchases WHERE id=?",id),"items",s.list("SELECT i.*,p.name FROM purchase_items i JOIN products p ON p.id=i.product_id WHERE purchase_id=?",id));

    }
    @PostMapping("/admin/purchases") public Object purchase(@RequestBody JsonNode b){
        return Map.of("id",c.purchase(b));

    }
}
