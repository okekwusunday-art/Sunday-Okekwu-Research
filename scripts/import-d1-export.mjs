import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { runMigrations } from "../railway-db.js";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const exportPath = process.argv[2];
const apply = process.argv.includes("--apply");
const databasePath = process.env.GKE_DATABASE_PATH || "/data/gke.sqlite";

if (!exportPath || !fs.existsSync(exportPath)) {
  process.stderr.write("Usage: node scripts/import-d1-export.mjs ./gke-data.sql [--apply]\n");
  process.exit(2);
}
if (!apply) process.stdout.write("DRY RUN: checking the D1 export without changing the Railway database.\n");

const sql = fs.readFileSync(exportPath, "utf8");
if (!sql.trim()) throw new Error("The D1 export file is empty.");
if (sql.length > 1024 * 1024 * 1024) throw new Error("The D1 export exceeds the 1 GiB safety limit.");

const source = new Database(":memory:");
source.pragma("foreign_keys = OFF");
runMigrations(source, path.join(ROOT, "migrations"));
source.exec(`CREATE TABLE IF NOT EXISTS d1_migrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
)`);
source.exec(sql);

const violations = source.pragma("foreign_key_check");
if (violations.length) throw new Error("The D1 export contains foreign-key violations: " + JSON.stringify(violations.slice(0, 10)));

const tables = source.prepare(
  "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT IN ('d1_migrations','_gke_migrations') ORDER BY rowid"
).all().map(row => row.name);
const counts = tables.map(table => ({
  table,
  rows: Number(source.prepare('SELECT COUNT(*) AS n FROM "' + table.replace(/"/g, '""') + '"').get().n)
}));
for (const item of counts) process.stdout.write(item.table + ": " + item.rows + " rows in D1 export\n");

if (apply) {
  const target = new Database(databasePath);
  target.pragma("foreign_keys = ON");
  runMigrations(target, path.join(ROOT, "migrations"));
  const protectedTables = tables.filter(table => table !== "platform_settings");
  for (const table of protectedTables) {
    const exists = target.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table);
    if (!exists) continue;
    const count = Number(target.prepare('SELECT COUNT(*) AS n FROM "' + table.replace(/"/g, '""') + '"').get().n);
    if (count !== 0) throw new Error("Railway table " + table + " already contains data. Refusing to overwrite it.");
  }

  target.pragma("foreign_keys = OFF");
  const transfer = target.transaction(() => {
    for (const table of tables) {
      const exists = target.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table);
      if (!exists) continue;
      const q = table.replace(/"/g, '""');
      const sourceColumns = source.pragma('table_info("' + q + '")').map(column => column.name);
      const targetColumns = new Set(target.pragma('table_info("' + q + '")').map(column => column.name));
      const columns = sourceColumns.filter(column => targetColumns.has(column));
      if (!columns.length) continue;
      const quoted = columns.map(column => '"' + column.replace(/"/g, '""') + '"').join(",");
      const placeholders = columns.map(() => "?").join(",");
      const insert = target.prepare('INSERT OR REPLACE INTO "' + q + '" (' + quoted + ') VALUES (' + placeholders + ')');
      const rows = source.prepare('SELECT ' + quoted + ' FROM "' + q + '"').all();
      for (const row of rows) insert.run(...columns.map(column => row[column]));
    }
    const fkErrors = target.pragma("foreign_key_check");
    if (fkErrors.length) throw new Error("Railway foreign-key validation failed: " + JSON.stringify(fkErrors.slice(0, 10)));
  });
  transfer();
  target.pragma("foreign_keys = ON");
  const finalErrors = target.pragma("foreign_key_check");
  if (finalErrors.length) throw new Error("Post-import foreign-key validation failed: " + JSON.stringify(finalErrors.slice(0, 10)));
  process.stdout.write("D1 data import completed. Foreign-key validation passed.\n");
  target.close();
} else {
  process.stdout.write("No Railway data was changed. Repeat with --apply only after confirming the target is the intended fresh Railway database.\n");
}
source.close();
