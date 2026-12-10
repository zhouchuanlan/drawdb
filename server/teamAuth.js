/* eslint-env node */
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

export const hashPassword = promisify(scrypt);
export const usersTable = `CREATE TABLE IF NOT EXISTS drawdb_users (
  email text PRIMARY KEY, salt text NOT NULL, password_hash text NOT NULL
)`;
const sessionHash = (token) => createHash("sha256").update(token).digest("hex");
const tokenFrom = (req) =>
  /(?:^|;\s*)drawdb_session=([\w-]{43})(?:;|$)/.exec(
    req.headers.cookie || "",
  )?.[1];

export function createTeamAuth(pool) {
  let ready;
  const attempts = new Map();
  async function initialize() {
    ready ??= (async () => {
      await pool.query(usersTable);
      await pool.query(`CREATE TABLE IF NOT EXISTS drawdb_sessions (
        digest text PRIMARY KEY, email text NOT NULL REFERENCES drawdb_users(email) ON DELETE CASCADE,
        expires_at timestamptz NOT NULL
      )`);
    })().catch((error) => {
      ready = null;
      throw error;
    });
    return ready;
  }

  async function currentUser(req) {
    const token = tokenFrom(req);
    if (!token) return null;
    await initialize();
    const result = await pool.query(
      "SELECT email FROM drawdb_sessions WHERE digest=$1 AND expires_at > now()",
      [sessionHash(token)],
    );
    return result.rows[0]?.email;
  }

  async function handle(req, res, send) {
    if (req.method === "GET")
      return send(200, { email: (await currentUser(req)) || null });
    if (!["POST", "DELETE"].includes(req.method)) return send(405, {});
    const origin = req.headers.origin;
    if (
      ![`http://${req.headers.host}`, `https://${req.headers.host}`].includes(
        origin,
      )
    )
      return send(403, {});
    const cookie = `; Path=/; HttpOnly; SameSite=Lax${origin.startsWith("https:") ? "; Secure" : ""}`;
    if (req.method === "DELETE") {
      const token = tokenFrom(req);
      if (token) {
        await initialize();
        await pool.query("DELETE FROM drawdb_sessions WHERE digest=$1", [
          sessionHash(token),
        ]);
      }
      res.setHeader("Set-Cookie", "drawdb_session=; Max-Age=0" + cookie);
      return send(200, {});
    }
    if (req.headers["content-type"]?.split(";")[0] !== "application/json")
      return send(415, {});
    const chunks = [];
    let size = 0;
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      size += chunk.length;
      if (size > 4096) {
        req.resume();
        return send(413, {});
      }
      chunks.push(chunk);
    }
    let body;
    try {
      body = JSON.parse(Buffer.concat(chunks).toString());
    } catch {
      return send(400, {});
    }
    if (typeof body?.email !== "string" || typeof body.password !== "string")
      return send(400, {});
    const email = body.email.trim().toLowerCase();
    const now = Date.now();
    for (const [key, entry] of attempts)
      if (entry.until <= now) attempts.delete(key);
    const attempt = attempts.get(email) || { count: 0, until: now + 60000 };
    if (attempt.count >= 8 || attempts.size >= 1024) return send(429, {});
    attempt.count++;
    attempts.set(email, attempt);
    await initialize();
    const {
      rows: [user],
    } = await pool.query("SELECT * FROM drawdb_users WHERE email=$1", [email]);
    const hash = await hashPassword(
      body.password,
      user?.salt || "drawdb-missing-user",
      64,
    );
    if (!user || !timingSafeEqual(Buffer.from(user.password_hash, "hex"), hash))
      return send(401, {});
    const token = randomBytes(32).toString("base64url");
    await pool.query("DELETE FROM drawdb_sessions WHERE expires_at <= now()");
    await pool.query(
      "INSERT INTO drawdb_sessions VALUES ($1,$2,now() + interval '12 hours')",
      [sessionHash(token), email],
    );
    attempts.delete(email);
    res.setHeader(
      "Set-Cookie",
      `drawdb_session=${token}; Max-Age=43200${cookie}`,
    );
    send(200, { email });
  }
  return { currentUser, handle };
}
