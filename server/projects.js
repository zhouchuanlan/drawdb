/* eslint-env node */
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { hashPassword, usersTable } from "./teamAuth.js";

export const adminsTable = `CREATE TABLE IF NOT EXISTS drawdb_system_admins (
 email text PRIMARY KEY REFERENCES drawdb_users(email) ON DELETE CASCADE)`;
export const projectSchema = `
${usersTable};
${adminsTable};
CREATE TABLE IF NOT EXISTS drawdb_projects (id uuid PRIMARY KEY, name text NOT NULL);
CREATE TABLE IF NOT EXISTS drawdb_members (
 project_id uuid REFERENCES drawdb_projects(id) ON DELETE CASCADE,
 email text REFERENCES drawdb_users(email) ON DELETE CASCADE,
 admin boolean NOT NULL DEFAULT false, PRIMARY KEY(project_id,email));
CREATE TABLE IF NOT EXISTS drawdb_invitations (
 digest text PRIMARY KEY, project_id uuid NOT NULL REFERENCES drawdb_projects(id) ON DELETE CASCADE,
 email text NOT NULL, expires_at timestamptz NOT NULL);`;
const digest = (value) => createHash("sha256").update(value).digest("hex");
const fail = (status, message) => {
  throw Object.assign(new Error(message), { status, publicMessage: message });
};
const validEmail = (value) =>
  typeof value === "string" &&
  value.length <= 254 &&
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
async function json(req) {
  if (req.headers["content-type"]?.split(";")[0] !== "application/json")
    fail(415, "需要 JSON 请求");
  let size = 0;
  const chunks = [];
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > 4096) {
      req.resume();
      fail(413, "请求过大");
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString()) || {};
  } catch {
    fail(400, "请求无效");
  }
}

async function transaction(pool, fn) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

export async function projectRequest(pool, req, path, email, send) {
  const method = req.method;
  if (
    method !== "GET" &&
    ![`https://${req.headers.host}`, `http://${req.headers.host}`].includes(
      req.headers.origin,
    )
  )
    fail(403, "请求来源无效");
  if (path === "/api/projects/accept" && method === "POST") {
    const body = await json(req);
    if (typeof body.token !== "string" || !/^[\w-]{43}$/.test(body.token))
      fail(400, "邀请无效");
    const projectId = await transaction(pool, async (client) => {
      const {
        rows: [invite],
      } = await client.query(
        "DELETE FROM drawdb_invitations WHERE digest=$1 AND expires_at>now() RETURNING project_id,email",
        [digest(body.token)],
      );
      if (!invite) fail(410, "邀请已过期或已被使用");
      if (email && email !== invite.email)
        fail(403, "请使用受邀邮箱的账号登录");
      if (!email) {
        if (
          !validEmail(body.email) ||
          body.email.trim().toLowerCase() !== invite.email
        )
          fail(400, "请填写受邀邮箱");
        if (
          typeof body.password !== "string" ||
          body.password.length < 12 ||
          Buffer.byteLength(body.password) > 1024
        )
          fail(400, "密码至少需要 12 个字符，最多 1024 字节");
        const salt = randomBytes(16).toString("hex");
        const hash = await hashPassword(body.password, salt, 64);
        const insert = await client.query(
          "INSERT INTO drawdb_users VALUES ($1,$2,$3) ON CONFLICT DO NOTHING",
          [invite.email, salt, hash.toString("hex")],
        );
        if (!insert.rowCount) fail(409, "该邮箱已有账号，请先登录再加入项目");
      }
      await client.query(
        "INSERT INTO drawdb_members(project_id,email) VALUES ($1,$2) ON CONFLICT DO NOTHING",
        [invite.project_id, invite.email],
      );
      return invite.project_id;
    });
    return send(200, { projectId });
  }
  if (!email) fail(401, "请先登录");
  if (path === "/api/projects/diagram-labels" && method === "POST") {
    const { ids, includePermissions } = await json(req);
    if (
      !Array.isArray(ids) ||
      ids.length > 100 ||
      !ids.every(
        (id) =>
          typeof id === "string" &&
          /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id),
      )
    )
      fail(400, "图表编号无效");
    const { rows } = await pool.query(
      `SELECT d.id, p.name, m.admin FROM drawdb_shared_diagrams d
       JOIN drawdb_projects p ON p.id=d.project_id
       JOIN drawdb_members m ON m.project_id=p.id
       WHERE m.email=$1 AND d.id=ANY($2::uuid[])`,
      [email, ids],
    );
    return send(
      200,
      Object.fromEntries(
        rows.map((row) => [
          row.id,
          includePermissions === true
            ? { name: row.name, admin: row.admin }
            : row.name,
        ]),
      ),
    );
  }
  const { rowCount } = await pool.query(
    "SELECT 1 FROM drawdb_system_admins WHERE email=$1",
    [email],
  );
  const systemAdmin = !!rowCount;
  if (path === "/api/projects" && method === "GET") {
    const { rows } = await pool.query(
      "SELECT p.id,p.name,m.admin FROM drawdb_projects p LEFT JOIN drawdb_members m ON m.project_id=p.id AND m.email=$1 WHERE $2 OR m.email IS NOT NULL ORDER BY p.name,p.id",
      [email, systemAdmin],
    );
    return send(200, { systemAdmin, projects: rows });
  }
  if (path === "/api/projects" && method === "POST") {
    if (!systemAdmin) fail(403, "需要系统管理员权限");
    const { name } = await json(req);
    if (typeof name !== "string" || !name.trim() || name.trim().length > 100)
      fail(400, "项目名称需要 1 到 100 个字符");
    const id = randomUUID();
    await transaction(pool, async (client) => {
      await client.query("INSERT INTO drawdb_projects VALUES ($1,$2)", [
        id,
        name.trim(),
      ]);
      await client.query("INSERT INTO drawdb_members VALUES ($1,$2,true)", [
        id,
        email,
      ]);
    });
    return send(201, { id });
  }
  const match =
    /^\/api\/projects\/([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})\/(members|invites|diagrams)$/.exec(
      path,
    );
  if (!match) fail(404, "项目不存在");
  const [, id, action] = match;
  const {
    rows: [project],
  } = await pool.query(
    "SELECT m.admin FROM drawdb_projects p LEFT JOIN drawdb_members m ON m.project_id=p.id AND m.email=$2 WHERE p.id=$1",
    [id, email],
  );
  if (action === "diagrams") {
    if (project?.admin == null) fail(403, "需要项目成员权限");
    if (method !== "GET") fail(405, "请求无效");
    const { rows } = await pool.query(
      `SELECT d.id, d.document->>'title' AS title
       FROM drawdb_shared_diagrams d JOIN drawdb_members m ON m.project_id=d.project_id
       WHERE d.project_id=$1 AND m.email=$2 ORDER BY title,d.id`,
      [id, email],
    );
    return send(200, { diagrams: rows });
  }
  if (!project || !(systemAdmin || project.admin))
    fail(403, "需要项目管理权限");
  if (action === "members" && method === "GET")
    return send(200, {
      members: (
        await pool.query(
          "SELECT email,admin FROM drawdb_members WHERE project_id=$1 ORDER BY email",
          [id],
        )
      ).rows,
    });
  const removing = action === "members" && method === "DELETE";
  if (!removing && method !== "POST") fail(405, "请求无效");
  const body = await json(req);
  if (!validEmail(body.email)) fail(400, "请输入有效邮箱");
  const target = body.email.trim().toLowerCase();
  if (removing) {
    if (target === email) fail(403, "无法移除自己");
    await transaction(pool, async (client) => {
      await client.query(
        "DELETE FROM drawdb_invitations WHERE project_id=$1 AND email=$2",
        [id, target],
      );
      const result = await client.query(
        `DELETE FROM drawdb_members WHERE project_id=$1 AND email=$2 AND NOT admin
         AND (EXISTS (SELECT 1 FROM drawdb_members actor WHERE actor.project_id=$1 AND actor.email=$3 AND actor.admin)
           OR EXISTS (SELECT 1 FROM drawdb_system_admins WHERE email=$3))`,
        [id, target, email],
      );
      if (!result.rowCount)
        fail(409, "未能移除，请确认成员仍在项目中且为普通成员");
    });
    return send(200, {});
  }
  if (action === "members") {
    if (!systemAdmin) fail(403, "只有系统管理员可以任命团队管理员");
    if (typeof body.admin !== "boolean") fail(400, "角色无效");
    const result = await pool.query(
      "UPDATE drawdb_members SET admin=$3 WHERE project_id=$1 AND email=$2",
      [id, target, body.admin],
    );
    if (!result.rowCount) fail(404, "成员不存在");
    return send(200, {});
  }
  const token = randomBytes(32).toString("base64url");
  await pool.query(
    "INSERT INTO drawdb_invitations VALUES ($1,$2,$3,now()+interval '7 days')",
    [digest(token), id, target],
  );
  return send(201, { token });
}
