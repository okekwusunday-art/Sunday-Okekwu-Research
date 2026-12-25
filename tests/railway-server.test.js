import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

async function freePort() {
  const server = net.createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

test("Railway runtime serves pages and routes API requests to the existing handlers", async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "gke-railway-"));
  const databasePath = path.join(directory, "gke.sqlite");
  const port = await freePort();
  const child = spawn(process.execPath, ["server.mjs"], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), GKE_DATABASE_PATH: databasePath },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let logs = "";
  child.stdout.on("data", chunk => { logs += chunk.toString(); });
  child.stderr.on("data", chunk => { logs += chunk.toString(); });
  const base = "http://127.0.0.1:" + port;

  try {
    let ready = false;
    for (let attempt = 0; attempt < 80; attempt++) {
      if (child.exitCode !== null) throw new Error("Railway server exited before ready:\n" + logs);
      try {
        const response = await fetch(base + "/healthz");
        if (response.status === 200) { ready = true; break; }
      } catch {}
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.ok(ready, "server did not become ready:\n" + logs);

    const page = await fetch(base + "/");
    assert.equal(page.status, 200);
    assert.match(await page.text(), /Global Knowledge Exchange/i);

    const healthResponse = await fetch(base + "/api/health");
    assert.equal(healthResponse.status, 200);
    const health = await healthResponse.json();
    assert.equal(health.status, "database_ready");
    assert.equal(health.requiredTables.expected, 23);
    assert.equal(health.requiredTables.present, 23);

    const supportResponse = await fetch(base + "/api/support", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Railway test",
        email: "railway-test@example.com",
        category: "technical",
        subject: "Runtime integration test",
        message: "This is an automated test of the GKE Railway API runtime."
      })
    });
    assert.equal(supportResponse.status, 201);
    const support = await supportResponse.json();
    assert.equal(support.ok, true);
    assert.ok(support.reference);

    const sqlite = new Database(databasePath, { readonly: true });
    assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM support_tickets").get().n, 1);
    sqlite.close();
  } finally {
    child.kill("SIGTERM");
    await Promise.race([once(child, "exit"), new Promise(resolve => setTimeout(resolve, 3000))]);
    if (child.exitCode === null) child.kill("SIGKILL");
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
