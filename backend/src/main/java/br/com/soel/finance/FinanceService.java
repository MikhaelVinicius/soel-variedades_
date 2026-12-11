package br.com.soel.finance;

import br.com.soel.core.Store;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.scheduling.annotation.Scheduled;
import java.time.LocalDate;
import java.util.*;
import static br.com.soel.core.Store.*;

@Service
public class FinanceService {
    final Store s;
    public FinanceService(Store s){
        this.s=s;

    }
    @Transactional public long open(JsonNode b){
        check(s.openCash()==0,"Já existe caixa aberto");
        long id=s.insert("INSERT INTO cash_sessions(opened,opening,actor) VALUES(?,?,?)",s.now(),nonnegative(b,"opening"),s.actor());
        s.audit("CASH_OPEN",Long.toString(id));
        return id;

    }
    public Map<String,Object> cash(long id){
        var row=new LinkedHashMap<>(s.one("SELECT * FROM cash_sessions WHERE id=?",id));
        long balance=n(row,"opening")+s.scalar("SELECT coalesce(sum(amount),0) FROM cash_moves WHERE cash_id=?",id);
        row.put("live_expected",balance);
        row.put("sales",s.scalar("SELECT coalesce(sum(total),0) FROM sales WHERE cash_id=? AND status='COMPLETED'",id));
        row.put("sales_count",s.scalar("SELECT count(*) FROM sales WHERE cash_id=? AND status='COMPLETED'",id));
        row.put("returned",s.scalar("SELECT coalesce(sum(amount),0) FROM returns WHERE cash_id=?",id));
        row.put("movements",s.list("SELECT * FROM cash_moves WHERE cash_id=? ORDER BY id DESC",id));
        row.put("methods",s.list("SELECT method,sum(amount) amount,sum(fee) fee,sum(CASE WHEN p.fee IS NULL AND p.method!='CASH' THEN 1 ELSE 0 END) unknown_fees FROM payments p JOIN sales v ON v.id=p.sale_id WHERE v.cash_id=? AND v.status='COMPLETED' AND p.status='APPROVED' GROUP BY method",id));
        row.put("unknown_cost",s.scalar("SELECT count(*) FROM sale_items i JOIN sales v ON v.id=i.sale_id WHERE v.cash_id=? AND v.status='COMPLETED' AND i.cost IS NULL",id));
        row.put("gross_margin_known",s.scalar("SELECT coalesce(sum(i.net-i.cost*i.qty),0) FROM sale_items i JOIN sales v ON v.id=i.sale_id WHERE v.cash_id=? AND v.status='COMPLETED' AND i.cost IS NOT NULL",id));
        row.put("unknown_revenue",s.scalar("SELECT coalesce(sum(i.net),0) FROM sale_items i JOIN sales v ON v.id=i.sale_id WHERE v.cash_id=? AND v.status='COMPLETED' AND i.cost IS NULL",id));
        row.put("unknown_qty",s.scalar("SELECT coalesce(sum(i.qty),0) FROM sale_items i JOIN sales v ON v.id=i.sale_id WHERE v.cash_id=? AND v.status='COMPLETED' AND i.cost IS NULL",id));
        long knownReturns = s.scalar("SELECT coalesce(sum(r.amount),0) FROM returns r JOIN sale_items i ON i.id=r.sale_item_id WHERE r.cash_id=? AND i.cost IS NOT NULL",id);
        String start=row.get("opened").toString(),end=row.get("closed")==null?s.now():row.get("closed").toString();
        long fees=s.scalar("SELECT coalesce(sum(p.fee),0) FROM payments p JOIN sales v ON v.id=p.sale_id WHERE v.cash_id=? AND v.status='COMPLETED' AND p.status='APPROVED'",id);
        long unknownFees=s.scalar("SELECT count(*) FROM payments p JOIN sales v ON v.id=p.sale_id WHERE v.cash_id=? AND v.status='COMPLETED' AND p.status='APPROVED' AND p.method!='CASH' AND p.fee IS NULL",id);
        long operating=s.scalar("SELECT coalesce(sum(amount),0) FROM expenses WHERE classification='OPERATING' AND at>=? AND at<=?",start,end)
            - s.scalar("SELECT coalesce(sum(amount),0) FROM expenses WHERE classification='OPERATING' AND reversed_at>=? AND reversed_at<=?",start,end);
        long recovered=s.scalar("SELECT coalesce(sum(i.cost*r.qty),0) FROM returns r JOIN sale_items i ON i.id=r.sale_item_id WHERE r.cash_id=? AND r.resell=1 AND i.cost IS NOT NULL",id);
        long unknownReturns=s.scalar("SELECT count(*) FROM returns r LEFT JOIN sale_items i ON i.id=r.sale_item_id WHERE r.cash_id=? AND i.cost IS NULL",id);
        row.put("operating_expenses",operating);
        row.put("fees",fees);
        row.put("result_incomplete",n(row,"unknown_cost")+unknownFees+unknownReturns>0);
        row.put("unknown_fees",unknownFees);
        row.put("unknown_return_cost",unknownReturns);
        row.put("unknown_refunds",n(row,"returned")-knownReturns);
        row.put("session_result",n(row,"gross_margin_known")-knownReturns+recovered-operating-fees);
        return row;

    }
    @Transactional public void movement(JsonNode b){
        long cash=s.requireCash(),amount=positive(b,"amount");
        String kind=text(b,"kind");
        check(Set.of("SUPPLY","WITHDRAWAL").contains(kind),"Tipo inválido");
        s.cash(cash,kind.equals("SUPPLY")?amount:-amount,kind,text(b,"reason"));
        s.audit("CASH_MOVE",kind);

    }
    @Transactional public Object close(JsonNode b){
        long id=s.requireCash();
        check(s.scalar("SELECT count(*) FROM sales WHERE cash_id=? AND status='PAYMENT'",id)==0,"Resolva vendas em pagamento antes de fechar");
        long expected=n(cash(id),"live_expected"),counted=nonnegative(b,"counted");
        s.exec("UPDATE cash_sessions SET closed=?,expected=?,counted=? WHERE id=?",s.now(),expected,counted,id);
        s.audit("CASH_CLOSE",Long.toString(id));
        return cash(id);

    }
    String classification(JsonNode b){
        String k=b.path("classification").asText("OPERATING");
        check(Set.of("OPERATING","INVENTORY","OWNER").contains(k),"Classificação inválida");
        return k;

    }
    @Transactional public long expense(JsonNode b){
        String method=method(b);
        long amount=positive(b,"amount");
        Long cash=method.equals("CASH")?s.requireCash():null;
        String description=text(b,"description");
        long id=s.insert("INSERT INTO expenses(at,description,category,classification,amount,method,cash_id) VALUES(?,?,?,?,?,?,?)",s.now(),description,opt(b,"category"),classification(b),amount,method,cash);
        if(cash!=null)s.cash(cash,-amount,"EXPENSE",description);
        s.audit("EXPENSE",Long.toString(id));
        return id;

    }
    @Transactional public long account(JsonNode b){
        String dir=text(b,"direction");
        check(Set.of("PAY","RECEIVE").contains(dir),"Tipo inválido");
        long id=s.insert("INSERT INTO accounts(direction,description,category,classification,amount,due,recurrence) VALUES(?,?,?,?,?,?,?)",dir,text(b,"description"),opt(b,"category"),classification(b),positive(b,"amount"),date(b,"due"),b.path("recurrence").asBoolean()?1:0);
        s.audit("ACCOUNT",Long.toString(id));
        return id;

    }
    private Map<String,Object> openAccount(long id) {
        var a=s.one("SELECT * FROM accounts WHERE id=?",id);
        check(a.get("cancelled_at")==null,"Conta cancelada");
        check(a.get("paid_at")==null,"Estorne a quitação antes de alterar a conta");
        return a;
    }
    @Transactional
    public void editAccount(long id,JsonNode b) {
        var a=openAccount(id);
        s.exec("UPDATE accounts SET description=?,category=?,classification=?,amount=?,due=?,recurrence=? WHERE id=?",
            text(b,"description"),opt(b,"category"),classification(b),positive(b,"amount"),date(b,"due"),b.path("recurrence").asBoolean()?1:0,id);
        s.audit("ACCOUNT_EDIT",id+" | anterior: "+a);
    }
    @Transactional
    public void deleteAccount(long id) {
        var a=openAccount(id);
        check(n(a,"next_created")==0,"Conta já gerou recorrência. Cancele em vez de excluir.");
        check(s.scalar("SELECT count(*) FROM account_events WHERE account_id=?",id)==0 && s.scalar("SELECT count(*) FROM expenses WHERE account_id=?",id)==0,
            "Conta possui histórico financeiro. Cancele em vez de excluir.");
        s.exec("DELETE FROM accounts WHERE id=?",id);
        s.audit("ACCOUNT_DELETE",id+" | "+a);
    }
    private void event(long id,String kind,Map<String,Object> a,Long expense,String reason,String at) {
        s.exec("INSERT INTO account_events(account_id,at,kind,amount,method,cash_id,expense_id,paid_at,reason,actor) VALUES(?,?,?,?,?,?,?,?,?,?)",
            id,at,kind,n(a,"amount"),a.get("method"),a.get("cash_id"),expense,a.get("paid_at"),reason,s.actor());
    }
    @Transactional
    public void cancelAccount(long id,JsonNode b) {
        var a=openAccount(id);
        String reason=text(b,"reason"),at=s.now();
        s.exec("UPDATE accounts SET cancelled_at=?,cancel_reason=? WHERE id=?",at,reason,id);
        event(id,"CANCEL",a,null,reason,at);
        s.audit("ACCOUNT_CANCEL",id+" | "+reason);
    }
    @Transactional
    public void settle(long id,JsonNode b) {
        var a=s.one("SELECT * FROM accounts WHERE id=?",id);
        check(a.get("cancelled_at")==null,"Conta cancelada");
        if(a.get("paid_at")!=null)return;
        String method=method(b),at=s.now();
        long amount=n(a,"amount");
        Long cash=method.equals("CASH")?s.requireCash():null;
        boolean pay=a.get("direction").equals("PAY");
        s.exec("UPDATE accounts SET paid_at=?,method=?,cash_id=? WHERE id=?",at,method,cash,id);
        Long expense=null;
        if(pay)expense=s.insert("INSERT INTO expenses(at,description,category,classification,amount,method,cash_id,account_id) VALUES(?,?,?,?,?,?,?,?)",at,a.get("description"),a.get("category"),a.get("classification"),amount,method,cash,id);
        if(cash!=null)s.cash(cash,pay?-amount:amount,pay?"ACCOUNT_PAY":"ACCOUNT_RECEIVE",a.get("description").toString());
        event(id,"SETTLE",s.one("SELECT * FROM accounts WHERE id=?",id),expense,null,at);
        s.audit("ACCOUNT_SETTLE",Long.toString(id));
    }
    @Transactional
    public void reverseAccount(long id,JsonNode b) {
        var a=s.one("SELECT * FROM accounts WHERE id=?",id);
        check(a.get("cancelled_at")==null && a.get("paid_at")!=null,"Conta não está quitada");
        String reason=text(b,"reason"),at=s.now();
        boolean pay=a.get("direction").equals("PAY");
        long amount=n(a,"amount");
        Long cash=a.get("cash_id")==null?null:n(a,"cash_id");
        if ("CASH".equals(a.get("method"))) {
            check(cash!=null && s.openCash()==cash,"Estorno em dinheiro exige o mesmo caixa ainda aberto. Não altere um caixa encerrado.");
        }
        Long expense=null;
        if(pay) {
            var e=s.one("SELECT * FROM expenses WHERE account_id=? AND reversed_at IS NULL",id);
            expense=n(e,"id");
            s.exec("UPDATE expenses SET reversed_at=?,account_id=NULL WHERE id=?",at,expense);
        }
        if(cash!=null)s.cash(cash,pay?amount:-amount,"ACCOUNT_REVERSE","Estorno conta "+id+": "+reason);
        event(id,"REVERSE",a,expense,reason,at);
        s.exec("UPDATE accounts SET paid_at=NULL,method=NULL,cash_id=NULL WHERE id=?",id);
        s.audit("ACCOUNT_REVERSE",id+" | "+reason);
    }
    @Scheduled(fixedDelay=3600000,initialDelay=30000) @Transactional public void recurring(){
        String today=s.today();
        for(var a:s.list("SELECT * FROM accounts WHERE recurrence=1 AND next_created=0 AND cancelled_at IS NULL AND due<=?",today)){
        String due=LocalDate.parse(a.get("due").toString()).plusMonths(1).toString();
            s.exec("INSERT INTO accounts(direction,description,category,classification,amount,due,recurrence) VALUES(?,?,?,?,?,?,1)",a.get("direction"),a.get("description"),a.get("category"),a.get("classification"),a.get("amount"),due);
            s.exec("UPDATE accounts SET next_created=1 WHERE id=?",a.get("id"));
            s.audit("ACCOUNT_RECURRING",String.valueOf(a.get("id")));

        }

    }
    public Object alerts(){
        int days=Integer.parseInt(s.one("SELECT value FROM settings WHERE key='alert_days'").get("value").toString());
        return s.list("SELECT * FROM accounts WHERE paid_at IS NULL AND cancelled_at IS NULL AND due<=? ORDER BY due",LocalDate.parse(s.today()).plusDays(days).toString());

    }
    public Map<String,Object> report(String from,String to){
        String a=iso(LocalDate.parse(from).atStartOfDay(ZONE).toInstant()),b=iso(LocalDate.parse(to).plusDays(1).atStartOfDay(ZONE).toInstant());
        check(a.compareTo(b)<0,"Período inválido");
        Map<String,Object> m=new LinkedHashMap<>();
        String range="v.status='COMPLETED' AND v.completed_at>=? AND v.completed_at<?";
        m.put("sales",s.scalar("SELECT coalesce(sum(total),0) FROM sales v WHERE "+range,a,b));
        m.put("count",s.scalar("SELECT count(*) FROM sales v WHERE "+range,a,b));
        m.put("returns",s.scalar("SELECT coalesce(sum(amount),0) FROM returns WHERE at>=? AND at<?",a,b));
        m.put("expenses",s.scalar("SELECT coalesce(sum(amount),0) FROM expenses WHERE classification='OPERATING' AND at>=? AND at<?",a,b)
            - s.scalar("SELECT coalesce(sum(amount),0) FROM expenses WHERE classification='OPERATING' AND reversed_at>=? AND reversed_at<?",a,b));
        m.put("known_cost",s.scalar("SELECT coalesce(sum(i.cost*i.qty),0) FROM sale_items i JOIN sales v ON v.id=i.sale_id WHERE "+range+" AND i.cost IS NOT NULL",a,b));
        m.put("unknown_cost",s.scalar("SELECT count(*) FROM sale_items i JOIN sales v ON v.id=i.sale_id WHERE "+range+" AND i.cost IS NULL",a,b));
        m.put("gross_margin_known",s.scalar("SELECT coalesce(sum(i.net-i.cost*i.qty),0) FROM sale_items i JOIN sales v ON v.id=i.sale_id WHERE "+range+" AND i.cost IS NOT NULL",a,b));
        m.put("unknown_revenue",s.scalar("SELECT coalesce(sum(i.net),0) FROM sale_items i JOIN sales v ON v.id=i.sale_id WHERE "+range+" AND i.cost IS NULL",a,b));
        m.put("unknown_qty",s.scalar("SELECT coalesce(sum(i.qty),0) FROM sale_items i JOIN sales v ON v.id=i.sale_id WHERE "+range+" AND i.cost IS NULL",a,b));
        long knownReturns=s.scalar("SELECT coalesce(sum(r.amount),0) FROM returns r JOIN sale_items i ON i.id=r.sale_item_id WHERE r.at>=? AND r.at<? AND i.cost IS NOT NULL",a,b);
        m.put("unknown_refunds",n(m,"returns")-knownReturns);
        m.put("returned_cost",s.scalar("SELECT coalesce(sum(i.cost*r.qty),0) FROM returns r JOIN sale_items i ON i.id=r.sale_item_id WHERE r.resell=1 AND r.at>=? AND r.at<? AND i.cost IS NOT NULL",a,b));
        m.put("unknown_return_cost",s.scalar("SELECT count(*) FROM returns r LEFT JOIN sale_items i ON i.id=r.sale_item_id WHERE r.at>=? AND r.at<? AND i.cost IS NULL",a,b));
        m.put("fees",s.scalar("SELECT coalesce(sum(p.fee),0) FROM payments p JOIN sales v ON v.id=p.sale_id WHERE "+range+" AND p.status='APPROVED'",a,b));
        m.put("unknown_fees",s.scalar("SELECT count(*) FROM payments p JOIN sales v ON v.id=p.sale_id WHERE "+range+" AND p.status='APPROVED' AND p.method!='CASH' AND p.fee IS NULL",a,b));
        m.put("methods",s.list("SELECT p.method,sum(p.amount) amount,sum(p.fee) fee,sum(CASE WHEN p.fee IS NULL AND p.method!='CASH' THEN 1 ELSE 0 END) unknown_fees FROM payments p JOIN sales v ON v.id=p.sale_id WHERE "+range+" AND p.status='APPROVED' GROUP BY p.method",a,b));
        m.put("refund_methods",s.list("SELECT method,sum(amount) amount FROM returns WHERE at>=? AND at<? GROUP BY method",a,b));
        m.put("daily",s.list("SELECT date(completed_at,'-3 hours') day,sum(total) total FROM sales v WHERE "+range+" GROUP BY day ORDER BY day",a,b));
        m.put("top",s.list("SELECT i.name,sum(i.qty) qty,sum(i.net) amount FROM sale_items i JOIN sales v ON v.id=i.sale_id WHERE "+range+" GROUP BY i.product_id,i.name ORDER BY qty DESC LIMIT 30",a,b));
        m.put("categories",s.list("SELECT coalesce(c.name,'Sem categoria') category,sum(i.net) amount FROM sale_items i JOIN sales v ON v.id=i.sale_id JOIN products p ON p.id=i.product_id LEFT JOIN categories c ON c.id=p.category_id WHERE "+range+" GROUP BY category",a,b));
        m.put("low",s.list("SELECT id,name,stock,minimum FROM products WHERE active=1 AND kit=0 AND (stock=0 OR (minimum IS NOT NULL AND stock<=minimum)) ORDER BY stock LIMIT 100"));
        m.put("recent",s.list("SELECT id,completed_at,total FROM sales WHERE status='COMPLETED' ORDER BY id DESC LIMIT 5"));
        m.put("result_incomplete",n(m,"unknown_cost")+n(m,"unknown_return_cost")+n(m,"unknown_fees")>0);
        m.put("partial_result",n(m,"gross_margin_known")-knownReturns+n(m,"returned_cost")-n(m,"expenses")-n(m,"fees"));
        return m;

    }
}
