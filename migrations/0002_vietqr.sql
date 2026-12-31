CREATE TABLE IF NOT EXISTS bank_link (id INTEGER PRIMARY KEY, bank TEXT NOT NULL, sealed TEXT NOT NULL, checked INTEGER NOT NULL DEFAULT 0, result TEXT NOT NULL DEFAULT 'ready');
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS qr_orders (bill TEXT NOT NULL, account TEXT NOT NULL, ref TEXT NOT NULL UNIQUE, created INTEGER NOT NULL, lease TEXT NOT NULL, total INTEGER NOT NULL, PRIMARY KEY(bill,account));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS receipt_log (tx TEXT PRIMARY KEY, status TEXT NOT NULL, updated TEXT NOT NULL);
