ALTER TABLE suppliers ADD COLUMN phone TEXT;
ALTER TABLE suppliers ADD COLUMN email TEXT;
ALTER TABLE suppliers ADD COLUMN address TEXT;
ALTER TABLE suppliers ADD COLUMN description TEXT;
ALTER TABLE suppliers ADD COLUMN product_types TEXT;
CREATE TABLE supplier_products (
 supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
 product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
 PRIMARY KEY(supplier_id,product_id)
);
CREATE INDEX idx_supplier_products_product ON supplier_products(product_id);
INSERT OR IGNORE INTO supplier_products(supplier_id,product_id)
 SELECT p.supplier_id,i.product_id FROM purchases p JOIN purchase_items i ON i.purchase_id=p.id WHERE p.supplier_id IS NOT NULL;
ALTER TABLE purchases RENAME TO purchases_v1;
ALTER TABLE purchase_items RENAME TO purchase_items_v1;
CREATE TABLE purchases (
 id INTEGER PRIMARY KEY, supplier_id INTEGER REFERENCES suppliers(id),
 at TEXT NOT NULL, total INTEGER CHECK(total>=0), note TEXT,
 known_total INTEGER NOT NULL DEFAULT 0 CHECK(known_total>=0),
 CHECK(total IS NULL OR total=known_total)
);
CREATE TABLE purchase_items (
 id INTEGER PRIMARY KEY, purchase_id INTEGER NOT NULL REFERENCES purchases(id),
 product_id INTEGER NOT NULL REFERENCES products(id), qty INTEGER NOT NULL CHECK(qty>0),
 cost INTEGER CHECK(cost>=0)
);
INSERT INTO purchases(id,supplier_id,at,total,note,known_total) SELECT id,supplier_id,at,total,note,total FROM purchases_v1;
INSERT INTO purchase_items(id,purchase_id,product_id,qty,cost) SELECT id,purchase_id,product_id,qty,cost FROM purchase_items_v1;
DROP TABLE purchase_items_v1;
DROP TABLE purchases_v1;
ALTER TABLE accounts ADD COLUMN cancelled_at TEXT;
ALTER TABLE accounts ADD COLUMN cancel_reason TEXT;
ALTER TABLE expenses ADD COLUMN reversed_at TEXT;
CREATE TABLE account_events (
 id INTEGER PRIMARY KEY, account_id INTEGER NOT NULL REFERENCES accounts(id),
 at TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('SETTLE','REVERSE','CANCEL')),
 amount INTEGER NOT NULL, method TEXT, cash_id INTEGER REFERENCES cash_sessions(id),
 expense_id INTEGER REFERENCES expenses(id), paid_at TEXT, reason TEXT, actor TEXT NOT NULL
);
CREATE INDEX idx_account_events_account ON account_events(account_id,id);
INSERT INTO account_events(account_id,at,kind,amount,method,cash_id,expense_id,paid_at,reason,actor)
 SELECT a.id,a.paid_at,'SETTLE',a.amount,a.method,a.cash_id,e.id,a.paid_at,'Quitação anterior à migração','migration'
 FROM accounts a LEFT JOIN expenses e ON e.account_id=a.id WHERE a.paid_at IS NOT NULL;
UPDATE schema_version SET version=2 WHERE version=1;
