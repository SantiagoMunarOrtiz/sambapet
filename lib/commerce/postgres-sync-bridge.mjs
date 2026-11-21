import pg from "pg";

const { Client } = pg;

function normalizeSslConnectionString(rawUrl) {
  if (!rawUrl) return "";
  try {
    const u = new URL(rawUrl);
    const sslMode = u.searchParams.get("sslmode");
    if (sslMode === "require" || sslMode === "prefer" || sslMode === "verify-ca") {
      u.searchParams.set("sslmode", "verify-full");
    }
    return u.toString();
  } catch {
    return rawUrl;
  }
}

async function main() {
  const mode = process.argv[2] || "read";
  const tenantId = process.argv[3] || "singleton";
  const rawUrl =
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.DATABASE_URL_UNPOOLED ||
    "";

  if (!rawUrl) {
    process.stdout.write(JSON.stringify({ ok: false, error: "NO_DATABASE_URL" }));
    return;
  }

  const connStr = normalizeSslConnectionString(rawUrl);
  const isLocal = connStr.includes("localhost") || connStr.includes("127.0.0.1");
  const client = new Client({
    connectionString: connStr,
    ssl: isLocal ? false : { rejectUnauthorized: true },
    connectionTimeoutMillis: 8000,
  });

  try {
    await client.connect();
    if (mode === "read") {
      const res = await client.query(
        `SELECT version, state_json, EXTRACT(EPOCH FROM updated_at) * 1000 AS updated_ms
         FROM commerce_state_store
         WHERE id = $1`,
        [tenantId],
      );
      if (res.rows.length === 0) {
        process.stdout.write(JSON.stringify({ ok: true, found: false }));
      } else {
        const row = res.rows[0];
        process.stdout.write(
          JSON.stringify({
            ok: true,
            found: true,
            version: Number(row.version),
            updatedMs: Number(row.updated_ms),
            state: row.state_json,
          }),
        );
      }
    } else if (mode === "version") {
      const res = await client.query(
        `SELECT version, EXTRACT(EPOCH FROM updated_at) * 1000 AS updated_ms
         FROM commerce_state_store
         WHERE id = $1`,
        [tenantId],
      );
      if (res.rows.length === 0) {
        process.stdout.write(JSON.stringify({ ok: true, found: false }));
      } else {
        process.stdout.write(
          JSON.stringify({
            ok: true,
            found: true,
            version: Number(res.rows[0].version),
            updatedMs: Number(res.rows[0].updated_ms),
          }),
        );
      }
    }
  } catch (err) {
    process.stdout.write(
      JSON.stringify({
        ok: false,
        error: err instanceof Error ? err.message : "PG_SYNC_BRIDGE_ERROR",
      }),
    );
  } finally {
    try {
      await client.end();
    } catch {
      // Ignore close error
    }
  }
}

main();
