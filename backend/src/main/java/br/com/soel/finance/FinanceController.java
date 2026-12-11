package br.com.soel.finance;
import br.com.soel.core.Store;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.web.bind.annotation.*;
import java.util.*;
import static br.com.soel.core.Store.*;

@RestController
@RequestMapping("/api")
public class FinanceController {
    final Store s;
    final FinanceService f;
    public FinanceController(Store s,FinanceService f){
        this.s=s;
        this.f=f;

    }
    @GetMapping("/cash") public Object cash(){
        long id=s.openCash();
        return id==0?Map.of("open",false):Map.of("open",true,"session",f.cash(id));

    }
    @GetMapping("/cash/history") public Object history(){
        return s.list("SELECT * FROM cash_sessions ORDER BY id DESC LIMIT 200");

    }
    @GetMapping("/cash/{id}") public Object detail(@PathVariable long id){
        return f.cash(id);

    }
    @PostMapping("/cash/open") public Object open(@RequestBody JsonNode b){
        return Map.of("id",f.open(b));

    }
    @PostMapping("/cash/move") public Object move(@RequestBody JsonNode b){
        f.movement(b);
        return Map.of("ok",true);

    }
    @PostMapping("/cash/close") public Object close(@RequestBody JsonNode b){
        return f.close(b);

    }
    @GetMapping("/admin/expenses") public Object expenses(){
        return s.list("SELECT * FROM expenses ORDER BY id DESC LIMIT 500");

    }
    @PostMapping("/admin/expenses") public Object expense(@RequestBody JsonNode b){
        return Map.of("id",f.expense(b));

    }
    @GetMapping("/admin/accounts") public Object accounts(@RequestParam String direction){
        return s.list("SELECT * FROM accounts WHERE direction=? ORDER BY cancelled_at IS NOT NULL,paid_at IS NOT NULL,due",direction);

    }
    @PostMapping("/admin/accounts") public Object account(@RequestBody JsonNode b){
        return Map.of("id",f.account(b));

    }
    @PostMapping("/admin/accounts/{id}/settle") public Object settle(@PathVariable long id,@RequestBody JsonNode b){
        f.settle(id,b);
        return Map.of("ok",true);

    }
    @GetMapping("/admin/accounts/{id}/events")
    public Object accountEvents(@PathVariable long id) {
        s.one("SELECT id FROM accounts WHERE id=?",id);
        return s.list("SELECT * FROM account_events WHERE account_id=? ORDER BY id DESC",id);
    }
    @PutMapping("/admin/accounts/{id}")
    public Object editAccount(@PathVariable long id,@RequestBody JsonNode b) {
        f.editAccount(id,b);return Map.of("ok",true);
    }
    @DeleteMapping("/admin/accounts/{id}")
    public Object deleteAccount(@PathVariable long id) {
        f.deleteAccount(id);return Map.of("ok",true);
    }
    @PostMapping("/admin/accounts/{id}/cancel")
    public Object cancelAccount(@PathVariable long id,@RequestBody JsonNode b) {
        f.cancelAccount(id,b);return Map.of("ok",true);
    }
    @PostMapping("/admin/accounts/{id}/reverse")
    public Object reverseAccount(@PathVariable long id,@RequestBody JsonNode b) {
        f.reverseAccount(id,b);return Map.of("ok",true);
    }
    @GetMapping("/admin/alerts") public Object alerts(){
        return f.alerts();

    }
    @GetMapping("/admin/report") public Object report(@RequestParam String from,@RequestParam String to){
        return f.report(from,to);

    }
}
