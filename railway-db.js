import fs from "node:fs";
import path from "node:path";

/**
 * Small compatibility layer for the subset of Cloudflare D1 used by GKE.
 * It deliberately preserves SQLite semantics so the existing SQL migrations
 * and API handlers do not need a risky wholesale SQL rewrite.
 */
export function createD1Adapter(database) {
  function prepare(sql) {
    const statement = database.prepare(sql);
    let values = [];
    const result = {
      bind(...args) {
        values = args;
        return result;
      },
      async first(columnName) {
        const row = statement.get(...values);
        if (row == null) return null;
        return columnName ? row[columnName] ?? null : row;
      },
      async all() {
        if (statement.reader) {
          return { success: true, results: statement.all(...values), meta: { changes: 0 } };
        }
        const info = statement.run(...values);
        return { success: true, results: [], meta: { changes: info.changes, last_row_id: info.lastInsertRowid } };
      },
      async run() {
        if (statement.reader) {
          return { success: true, results: statement.all(...values), meta: { changes: 0 } };
        }
        const info = statement.run(...values);
        return { success: true, meta: { changes: info.changes, last_row_id: info.lastInsertRowid } };
      },
      _execute() {
        if (statement.reader) {
          return { success: true, results: statement.all(...values), meta: { changes: 0 } };
        }
        const info = statement.run(...values);
        return { success: true, meta: { changes: info.changes, last_row_id: info.lastInsertRowid } };
      }
    };
    return result;
  }

  return {
    prepare,
    async batch(statements) {
      if (!Array.isArray(statements)) throw new TypeError("D1 batch expects an array of prepared statements.");
      const execute = database.transaction(() => statements.map(statement => statement._execute()));
      return execute();
    }
  };
}

export function runMigrations(database, migrationsDirectory) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS _gke_migrations (
      name TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )
  `);

  const applied = new Set(
    database.prepare("SELECT name FROM _gke_migrations").all().map(row => row.name)
  );
  const files = fs.readdirSync(migrationsDirectory)
    .filter(name => /^\\d+_[a-zA-Z0-9_-]+\\.sql$/.test(name))
    .sort();

  if (!files.length) throw new Error("No numbered GKE SQL migrations were found.");

  for (const name of files) {
    if (applied.has(name)) continue;
    const sql = fs.readFileSync(path.join(migrationsDirectory, name), "utf8");
    const apply = database.transaction(() => {
      database.exec(sql);
      database.prepare("INSERT INTO _gke_migrations(name) VALUES (?)").run(name);
    });
    apply();
    process.stdout.write("Applied GKE migration " + name + "\n");
  }
}
