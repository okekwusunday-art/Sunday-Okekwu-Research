import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { createD1Adapter, runMigrations } from "../railway-db.js";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

test("all existing GKE SQLite migrations apply cleanly", () => {
  const sqlite = new Database(":memory:");
  sqlite.pragma("foreign_keys = ON");
  runMigrations(sqlite, path.join(ROOT, "migrations"));

  const required = [
    "accounts", "account_roles", "author_profiles", "books", "articles",
    "article_books", "seller_profiles", "products", "orders",
    "affiliate_referrals", "financial_ledger", "audit_events",
    "imported_articles", "site_publications", "password_credentials",
    "auth_sessions", "support_tickets", "account_reviews", "affiliate_codes",
    "affiliate_clicks", "password_reset_tokens", "founder_email_codes",
    "platform_settings"
  ];
  const present = new Set(sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(row => row.name));
  for (const table of required) assert.ok(present.has(table), "missing table: " + table);

  const commission = sqlite.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='platform_commission_percent'").get();
  assert.equal(commission.setting_value, "10");
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM _gke_migrations").get().n, 10);
  sqlite.close();
});

test("D1 adapter supports bind, first, all, run and atomic batch", async () => {
  const sqlite = new Database(":memory:");
  sqlite.exec("CREATE TABLE sample (id TEXT PRIMARY KEY, value TEXT NOT NULL)");
  const d1 = createD1Adapter(sqlite);

  await d1.prepare("INSERT INTO sample(id,value) VALUES(?,?)").bind("a", "alpha").run();
  assert.equal((await d1.prepare("SELECT value FROM sample WHERE id=?").bind("a").first()).value, "alpha");
  assert.equal((await d1.prepare("SELECT id FROM sample ORDER BY id").all()).results.length, 1);

  const results = await d1.batch([
    d1.prepare("INSERT INTO sample(id,value) VALUES(?,?)").bind("b", "beta"),
    d1.prepare("INSERT INTO sample(id,value) VALUES(?,?)").bind("c", "gamma")
  ]);
  assert.equal(results.length, 2);
  assert.equal(results[0].meta.changes, 1);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM sample").get().n, 3);

  assert.throws(() => {
    d1.batch([
      d1.prepare("INSERT INTO sample(id,value) VALUES(?,?)").bind("d", "delta"),
      d1.prepare("INSERT INTO sample(id,value) VALUES(?,?)").bind("a", "duplicate")
    ]);
  });
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM sample").get().n, 3);
  sqlite.close();
});
