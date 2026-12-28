// A tiny server between the HTML page and the database.
//
//   HTML page  ->  this server  ->  PostgreSQL
//
// The page can never talk to the database directly. Only this server holds the
// password, and it reads it from the DATABASE_URL environment variable. The
// password is never written in code or sent to the browser.

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import pg from "pg";

const PORT = Number(process.env.PORT ?? 3000);
const DATABASE_URL = process.env.DATABASE_URL;
const MAX_BODY_BYTES = 2048;

if (!DATABASE_URL) {
  console.error("DATABASE_URL is not set. Add it in your hosting settings.");
  process.exit(1);
}

const pool = new pg.Pool({
  connectionString: DATABASE_URL,
  max: 5,
  connectionTimeoutMillis: 5000,
});
pool.on("error", (err) => console.error("Database pool error:", err.code));

const here = dirname(fileURLToPath(import.meta.url));

function send(res, status, body, type = "application/json") {
  res.writeHead(status, {
    "Content-Type": `${type}; charset=utf-8`,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
  });
  res.end(typeof body === "string" ? body : JSON.stringify(body));
}

// Reads the request body, but stops if it is bigger than we allow
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error("Body too large"), { status: 413 }));
        req.pause(); // stop reading. The connection is closed after we reply.
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

async function setupTable() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS visitors (
      id         serial PRIMARY KEY,
      name       text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `);
}

const server = createServer(async (req, res) => {
  const { pathname } = new URL(req.url ?? "/", "http://localhost");

  try {
    if (req.method === "GET" && pathname === "/") {
      const html = await readFile(join(here, "public", "index.html"), "utf8");
      return send(res, 200, html, "text/html");
    }

    if (req.method === "GET" && pathname === "/health") {
      await pool.query("SELECT 1"); // proves the database is reachable
      return send(res, 200, { ok: true });
    }

    if (req.method === "GET" && pathname === "/api/visitors") {
      const { rows } = await pool.query(
        "SELECT id, name, created_at FROM visitors ORDER BY id DESC LIMIT 20",
      );
      return send(res, 200, rows);
    }

    if (req.method === "POST" && pathname === "/api/visitors") {
      let data;
      try {
        data = JSON.parse(await readBody(req));
      } catch (err) {
        if (err.status === 413) {
          // Reply first, then close the connection so the rest isn't uploaded
          res.shouldKeepAlive = false;
          res.once("finish", () => req.destroy());
          return send(res, 413, { error: "Too big." });
        }
        return send(res, 400, { error: "Send JSON like {\"name\":\"Ada\"}." });
      }

      const name = typeof data?.name === "string" ? data.name.trim() : "";
      if (name.length < 1 || name.length > 50) {
        return send(res, 400, { error: "Name must be 1 to 50 characters." });
      }

      // The $1 placeholder keeps the name as plain data, so it can never
      // be run as SQL.
      const { rows } = await pool.query(
        "INSERT INTO visitors (name) VALUES ($1) RETURNING id, name, created_at",
        [name],
      );
      return send(res, 201, rows[0]);
    }

    return send(res, 404, { error: "Not found." });
  } catch (err) {
    console.error("Request failed:", err.code ?? err.message);
    return send(res, 500, { error: "Something went wrong." });
  }
});

await setupTable();
server.listen(PORT, () => console.log(`hello-db is running on port ${PORT}`));

// Lets the host stop the app cleanly
for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, () => {
    server.close(() => pool.end().then(() => process.exit(0)));
  });
}
