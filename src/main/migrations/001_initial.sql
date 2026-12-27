CREATE TABLE IF NOT EXISTS accounts(
    id INTEGER PRIMARY KEY,
    source TEXT NOT NULL,              -- manual | file | plaid | snaptrade | coinbase
    connection TEXT,                   -- which login it came through
    external_id TEXT NOT NULL,
    name TEXT NOT NULL,
    institution TEXT,
    grp TEXT NOT NULL,                 -- cash | investments | retirement | crypto | debt
    wrapper TEXT,                      -- TFSA, RRSP, FHSA, Work plan...
    currency TEXT NOT NULL DEFAULT 'CAD',
    balance REAL NOT NULL DEFAULT 0,   -- always positive for debts: what is owed
    share_pct REAL NOT NULL DEFAULT 100,
    interest_rate REAL,
    included INTEGER NOT NULL DEFAULT 1,
    gone INTEGER NOT NULL DEFAULT 0,   -- the bank stopped returning it
    as_of TEXT NOT NULL,
    edited INTEGER NOT NULL DEFAULT 0, -- the user renamed/regrouped it; syncs keep that
    UNIQUE(source, external_id));
CREATE TABLE IF NOT EXISTS holdings(
    id INTEGER PRIMARY KEY,
    account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    symbol TEXT, name TEXT, units REAL, price REAL, currency TEXT);
CREATE TABLE IF NOT EXISTS transactions(
    id INTEGER PRIMARY KEY,
    account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    external_id TEXT NOT NULL, date TEXT NOT NULL, description TEXT,
    amount REAL NOT NULL,              -- positive = money in, negative = money out
    category TEXT,
    UNIQUE(account_id, external_id));
CREATE TABLE IF NOT EXISTS assets(
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL, category TEXT NOT NULL, details TEXT,
    purchase_price REAL, purchase_date TEXT,
    value REAL NOT NULL, valued_on TEXT NOT NULL,
    yearly_change_pct REAL NOT NULL,
    recheck_days INTEGER NOT NULL);   -- no longer read, see days_between_checks in the settings
CREATE TABLE IF NOT EXISTS valuations(
    id INTEGER PRIMARY KEY,
    asset_id INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
    date TEXT NOT NULL, value REAL NOT NULL, low REAL, high REAL,
    source TEXT NOT NULL, note TEXT);
CREATE TABLE IF NOT EXISTS goals(
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL, target REAL NOT NULL, target_date TEXT NOT NULL,
    saved REAL NOT NULL DEFAULT 0,
    account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
    monthly REAL NOT NULL DEFAULT 0, return_pct REAL NOT NULL DEFAULT 2.5);
CREATE TABLE IF NOT EXISTS snapshots(date TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS connections(
    id TEXT PRIMARY KEY, kind TEXT NOT NULL, name TEXT,
    cursor TEXT, status TEXT NOT NULL DEFAULT 'ok', message TEXT, last_ok TEXT);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
