/* eslint-env node */
import { isIP } from "node:net";
import { Client } from "pg";
import { createConnection } from "mysql2/promise";
import { DB } from "../src/data/constants.js";
import { postgres } from "../src/utils/importFrom/schemaQuery/postgres.js";
import { mysql } from "../src/utils/importFrom/schemaQuery/mysql.js";
import { mariadb } from "../src/utils/importFrom/schemaQuery/mariadb.js";

const queries = new Map([
  [DB.POSTGRES, postgres.query],
  [DB.MYSQL, mysql.query],
  [DB.MARIADB, mariadb.query],
]);
const loopbackAddresses = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);
const loopbackHost = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/;
const connectTimeout = 5000;
const queryTimeout = 15000;

async function readConnection(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > 8192) {
      req.resume();
      return null;
    }
    chunks.push(chunk);
  }

  const { dialect, host, port, database, user, password, tls } = JSON.parse(
    Buffer.concat(chunks).toString("utf8"),
  );
  if (
    !queries.has(dialect) ||
    typeof host !== "string" ||
    (!isIP(host) && !/^[a-z0-9][a-z0-9.-]*$/i.test(host)) ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    typeof database !== "string" ||
    !database.trim() ||
    typeof user !== "string" ||
    !user.trim() ||
    typeof password !== "string" ||
    typeof tls !== "boolean" ||
    [database, user, password].some((value) => value.includes("\0"))
  ) {
    return null;
  }
  return { dialect, host, port, database, user, password, tls };
}

async function fetchSchema({ dialect, tls, ...options }) {
  const sql = queries.get(dialect);
  if (dialect === DB.POSTGRES) {
    const client = new Client({
      ...options,
      // An empty form password must not fall back to PGPASSWORD or .pgpass.
      password: () => options.password,
      ssl: tls ? { rejectUnauthorized: true } : false,
      connectionTimeoutMillis: connectTimeout,
      statement_timeout: queryTimeout,
      query_timeout: queryTimeout + 1000,
      options: "-c default_transaction_read_only=on -c search_path=pg_catalog",
    });
    client.on("error", () => {});
    try {
      await client.connect();
      const { rows } = await client.query(sql);
      return rows[0]?.drawdb_schema;
    } finally {
      await client.end();
    }
  }

  const client = await createConnection({
    ...options,
    ssl: tls ? { rejectUnauthorized: true, verifyIdentity: true } : undefined,
    connectTimeout,
    jsonStrings: true,
    multipleStatements: false,
  });
  try {
    await client.query({
      sql: "SET SESSION TRANSACTION READ ONLY",
      timeout: queryTimeout,
    });
    const [rows] = await client.query({ sql, timeout: queryTimeout });
    const schema = rows[0]?.drawdb_schema;
    return typeof schema === "string" ? JSON.parse(schema) : schema;
  } finally {
    client.destroy();
  }
}

function send(res, status, result) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(result));
}

// With no target list this handler is available only to the local Vite editor.
export function schemaHandler(targets) {
  return async (req, res, next) => {
    if (req.url !== "/api/database-schema") return next();

    const { host, origin, "content-type": contentType } = req.headers;
    const protocol = req.socket.encrypted ? "https" : "http";
    if (targets) {
      if (
        !host ||
        (origin !== `http://${host}` && origin !== `https://${host}`)
      ) {
        return send(res, 403, { error: "database_connection_origin" });
      }
    } else if (
      !loopbackAddresses.has(req.socket.remoteAddress) ||
      !loopbackHost.test(host ?? "") ||
      origin !== `${protocol}://${host}`
    ) {
      return send(res, 403, { error: "database_connection_local_only" });
    }
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return send(res, 405, { error: "database_connection_invalid" });
    }
    if (contentType?.split(";")[0] !== "application/json") {
      return send(res, 415, { error: "database_connection_invalid" });
    }

    const connection = await readConnection(req).catch(() => null);
    if (!connection) {
      return send(res, 400, { error: "database_connection_invalid" });
    }
    if (targets) {
      const host = connection.host.toLowerCase();
      const address = isIP(host) === 6 ? `[${host}]` : host;
      if (!targets.has(`${address}:${connection.port}`)) {
        return send(res, 403, { error: "database_connection_target" });
      }
    }
    try {
      const schema = await fetchSchema(connection);
      if (
        !Array.isArray(schema?.tables) ||
        !Array.isArray(schema?.relationships)
      ) {
        throw new Error("Invalid schema result");
      }
      return send(res, 200, { schema });
    } catch (error) {
      // Driver errors may contain connection details. Return a fixed message.
      const authFailed = [
        "28P01",
        "28000",
        "ER_ACCESS_DENIED_ERROR",
        "ER_DBACCESS_DENIED_ERROR",
      ].includes(error.code);
      const unavailable = [
        "ECONNREFUSED",
        "ENOTFOUND",
        "EAI_AGAIN",
        "ETIMEDOUT",
        "ENETUNREACH",
        "EHOSTUNREACH",
      ].includes(error.code);
      const reason = authFailed
        ? "database_connection_auth_failed"
        : unavailable
          ? "database_connection_unreachable"
          : "database_connection_failed";
      return send(res, 502, { error: reason });
    }
  };
}

export function databaseSchema() {
  return {
    name: "drawdb-database-schema",
    configureServer(server) {
      server.middlewares.use(schemaHandler());
    },
  };
}
