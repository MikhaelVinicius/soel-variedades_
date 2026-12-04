
CREATE TABLE IF NOT EXISTS schema_version (
    version INTEGER PRIMARY KEY
);

INSERT OR IGNORE INTO schema_version VALUES (1);

CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    password TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('ADMIN','OPERATOR')),
    active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit (
    id INTEGER PRIMARY KEY,
    at TEXT NOT NULL,
    actor TEXT NOT NULL,
    action TEXT NOT NULL,
    detail TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE
);

CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    reference TEXT UNIQUE,
    category_id INTEGER REFERENCES categories(id),
    description TEXT,
    image TEXT,
    cost INTEGER CHECK(cost>=0),
    price INTEGER NOT NULL CHECK(price>0),
    stock INTEGER NOT NULL DEFAULT 0 CHECK(stock>=0),
    minimum INTEGER CHECK(minimum>=0),
    active INTEGER NOT NULL DEFAULT 1,
    kit INTEGER NOT NULL DEFAULT 0 CHECK(kit IN (0,1)),
    fiscal_code TEXT
);

CREATE INDEX IF NOT EXISTS idx_products_name
ON products(name COLLATE NOCASE);

CREATE TABLE IF NOT EXISTS kit_items (
    kit_id INTEGER REFERENCES products(id),
    product_id INTEGER REFERENCES products(id),
    qty INTEGER NOT NULL CHECK(qty>0),
    PRIMARY KEY(kit_id,product_id),
    CHECK(kit_id<>product_id)
);

CREATE TABLE IF NOT EXISTS prices (
    id INTEGER PRIMARY KEY,
    product_id INTEGER NOT NULL REFERENCES products(id),
    at TEXT NOT NULL,
    old_price INTEGER,
    new_price INTEGER NOT NULL,
    old_cost INTEGER,
    new_cost INTEGER,
    actor TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS promotions (
    id INTEGER PRIMARY KEY,
    product_id INTEGER NOT NULL REFERENCES products(id),
    name TEXT NOT NULL,
    price INTEGER NOT NULL CHECK(price>0),
    starts TEXT NOT NULL,
    ends TEXT,
    active INTEGER NOT NULL DEFAULT 1,
    CHECK(ends IS NULL OR ends>=starts)
);

CREATE TABLE IF NOT EXISTS suppliers (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    contact TEXT,
    document TEXT
);

CREATE TABLE IF NOT EXISTS purchases (
    id INTEGER PRIMARY KEY,
    supplier_id INTEGER REFERENCES suppliers(id),
    at TEXT NOT NULL,
    total INTEGER NOT NULL CHECK(total>=0),
    note TEXT
);

CREATE TABLE IF NOT EXISTS purchase_items (
    id INTEGER PRIMARY KEY,
    purchase_id INTEGER NOT NULL REFERENCES purchases(id),
    product_id INTEGER NOT NULL REFERENCES products(id),
    qty INTEGER NOT NULL CHECK(qty>0),
    cost INTEGER NOT NULL CHECK(cost>=0)
);

CREATE TABLE IF NOT EXISTS cash_sessions (
    id INTEGER PRIMARY KEY,
    opened TEXT NOT NULL,
    closed TEXT,
    opening INTEGER NOT NULL CHECK(opening>=0),
    counted INTEGER,
    expected INTEGER,
    actor TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS one_open_cash
ON cash_sessions((1)) WHERE closed IS NULL;

CREATE TABLE IF NOT EXISTS sales (
    id INTEGER PRIMARY KEY,
    request_id TEXT NOT NULL UNIQUE,
    at TEXT NOT NULL,
    completed_at TEXT,
    actor TEXT NOT NULL,
    cash_id INTEGER REFERENCES cash_sessions(id),
    status TEXT NOT NULL CHECK(status IN (
        'DRAFT','SUSPENDED','PAYMENT','COMPLETED','CANCELLED'
    )),
    subtotal INTEGER NOT NULL DEFAULT 0,
    discount INTEGER NOT NULL DEFAULT 0,
    total INTEGER NOT NULL DEFAULT 0,
    draft TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS sale_items (
    id INTEGER PRIMARY KEY,
    sale_id INTEGER NOT NULL REFERENCES sales(id),
    product_id INTEGER NOT NULL REFERENCES products(id),
    name TEXT NOT NULL,
    qty INTEGER NOT NULL CHECK(qty>0),
    original_price INTEGER NOT NULL,
    unit_price INTEGER NOT NULL,
    promotion_id INTEGER REFERENCES promotions(id),
    cost INTEGER,
    net INTEGER NOT NULL CHECK(net>=0)
);

CREATE TABLE IF NOT EXISTS sale_components (
    item_id INTEGER REFERENCES sale_items(id),
    product_id INTEGER REFERENCES products(id),
    qty INTEGER NOT NULL CHECK(qty>0),
    PRIMARY KEY(item_id,product_id)
);

CREATE TABLE IF NOT EXISTS terminals (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    provider TEXT NOT NULL,
    serial TEXT,
    active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY,
    sale_id INTEGER NOT NULL REFERENCES sales(id),
    request_id TEXT NOT NULL UNIQUE,
    method TEXT NOT NULL CHECK(method IN (
        'CASH','PIX','DEBIT','CREDIT'
    )),
    amount INTEGER NOT NULL CHECK(amount>0),
    received INTEGER,
    mode TEXT NOT NULL CHECK(mode IN ('MANUAL','SIMULATED')),
    status TEXT NOT NULL CHECK(status IN (
        'PENDING','APPROVED','DECLINED','VOID'
    )),
    terminal_id INTEGER REFERENCES terminals(id),
    external_ref TEXT,
    at TEXT NOT NULL,
    fee INTEGER CHECK(fee>=0 AND fee<=amount)
);

CREATE TABLE IF NOT EXISTS returns (
    id INTEGER PRIMARY KEY,
    request_id TEXT UNIQUE NOT NULL,
    sale_item_id INTEGER REFERENCES sale_items(id),
    product_id INTEGER NOT NULL REFERENCES products(id),
    qty INTEGER NOT NULL CHECK(qty>0),
    amount INTEGER NOT NULL CHECK(amount>=0),
    method TEXT NOT NULL,
    resell INTEGER NOT NULL,
    at TEXT NOT NULL,
    reason TEXT,
    cash_id INTEGER REFERENCES cash_sessions(id)
);

CREATE TABLE IF NOT EXISTS stock_moves (
    id INTEGER PRIMARY KEY,
    product_id INTEGER NOT NULL REFERENCES products(id),
    at TEXT NOT NULL,
    delta INTEGER NOT NULL,
    kind TEXT NOT NULL,
    reason TEXT NOT NULL,
    actor TEXT NOT NULL,
    sale_id INTEGER REFERENCES sales(id)
);

CREATE INDEX IF NOT EXISTS idx_moves_product
ON stock_moves(product_id,at);

CREATE TABLE IF NOT EXISTS cash_moves (
    id INTEGER PRIMARY KEY,
    cash_id INTEGER NOT NULL REFERENCES cash_sessions(id),
    at TEXT NOT NULL,
    amount INTEGER NOT NULL,
    kind TEXT NOT NULL,
    reason TEXT NOT NULL,
    actor TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS accounts (
    id INTEGER PRIMARY KEY,
    direction TEXT NOT NULL CHECK(direction IN ('PAY','RECEIVE')),
    description TEXT NOT NULL,
    category TEXT,
    classification TEXT NOT NULL DEFAULT 'OPERATING'
        CHECK(classification IN ('OPERATING','INVENTORY','OWNER')),
    amount INTEGER NOT NULL CHECK(amount>0),
    due TEXT NOT NULL,
    paid_at TEXT,
    method TEXT,
    recurrence INTEGER NOT NULL DEFAULT 0,
    next_created INTEGER NOT NULL DEFAULT 0,
    cash_id INTEGER REFERENCES cash_sessions(id)
);

CREATE TABLE IF NOT EXISTS expenses (
    id INTEGER PRIMARY KEY,
    at TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT,
    classification TEXT NOT NULL DEFAULT 'OPERATING'
        CHECK(classification IN ('OPERATING','INVENTORY','OWNER')),
    amount INTEGER NOT NULL CHECK(amount>0),
    method TEXT NOT NULL,
    cash_id INTEGER REFERENCES cash_sessions(id),
    account_id INTEGER UNIQUE REFERENCES accounts(id)
);

CREATE TABLE IF NOT EXISTS fiscal_docs (
    id INTEGER PRIMARY KEY,
    sale_id INTEGER NOT NULL UNIQUE REFERENCES sales(id),
    status TEXT NOT NULL,
    environment TEXT NOT NULL,
    protocol TEXT,
    xml TEXT,
    at TEXT NOT NULL,
    detail TEXT
);

CREATE INDEX IF NOT EXISTS idx_sales_at
ON sales(at,status);

CREATE INDEX IF NOT EXISTS idx_accounts_due
ON accounts(due,paid_at);

INSERT OR IGNORE INTO settings VALUES ('store_name','Soel Variedades');
INSERT OR IGNORE INTO settings VALUES ('alert_days','5');
INSERT OR IGNORE INTO settings VALUES ('cnpj','');
INSERT OR IGNORE INTO settings VALUES ('fiscal_mode','DISABLED');
