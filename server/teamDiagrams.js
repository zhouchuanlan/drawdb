/* eslint-env node */
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { DB } from "../src/data/constants.js";

import { projectRequest, projectSchema } from "./projects.js";
import { createTeamAuth } from "./teamAuth.js";

const base = "/api/team-diagrams";
const idPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const digest = (value) => createHash("sha256").update(value).digest("hex");
const membershipCondition = (emailParam) =>
  `(project_id IS NULL OR EXISTS (SELECT 1 FROM drawdb_members m WHERE m.project_id=drawdb_shared_diagrams.project_id AND m.email=${emailParam}))`;
const derive = (key, label) =>
  createHmac("sha256", key).update(label).digest("base64url");
const secret = () => randomBytes(32).toString("base64url");

function accessLinks(owner, salt) {
  const edit = derive(owner, salt);
  return { edit, view: derive(edit, "view") };
}

async function readDocument(req) {
  if (req.headers["content-type"]?.split(";")[0] !== "application/json")
    throw new HttpError(415);
  let size = 0;
  const chunks = [];
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > 8 * 1024 * 1024) {
      req.resume();
      throw new HttpError(413);
    }
    chunks.push(chunk);
  }
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString());
  } catch {
    throw new HttpError(400);
  }
  const doc = body?.document;
  if (
    !doc ||
    typeof doc.title !== "string" ||
    !Object.values(DB).includes(doc.database) ||
    !["tables", "relationships", "notes", "subjectAreas", "views"].every((k) =>
      Array.isArray(doc[k]),
    ) ||
    !doc.tables.every(
      (t) =>
        t &&
        typeof t.name === "string" &&
        Array.isArray(t.fields) &&
        t.fields.every((f) => typeof f?.type === "string"),
    ) ||
    !["types", "enums"].every(
      (k) => doc[k] === undefined || Array.isArray(doc[k]),
    )
  )
    throw new HttpError(400);
  return body;
}

class HttpError extends Error {
  constructor(status) {
    super();
    this.status = status;
  }
}

export function createTeamApi(options) {
  const pool = new Pool({ connectionTimeoutMillis: 5000, ...options });
  pool.on("error", (err) =>
    console.error("Team database connection failed", err.code),
  );
  const auth = createTeamAuth(pool);
  let schema;
  async function handle(req, res, next) {
    const path = req.url.split("?")[0];
    const projects =
      path === "/api/projects" || path.startsWith("/api/projects/");
    const session = path === "/api/session";
    const protectedSchema = path === "/api/database-schema";
    if (
      !projects &&
      !session &&
      !protectedSchema &&
      path !== base &&
      !path.startsWith(base + "/")
    )
      return next();
    const send = (status, body) => {
      res.writeHead(status, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify(body));
    };
    try {
      if (session) return await auth.handle(req, res, send);
      const email = await auth.currentUser(req);
      if (!email && !(projects && path === "/api/projects/accept"))
        return send(401, {});
      if (protectedSchema) return next();

      schema ??= pool
        .query(
          `${projectSchema}
CREATE TABLE IF NOT EXISTS drawdb_shared_diagrams (
        id uuid PRIMARY KEY, document jsonb NOT NULL, revision integer NOT NULL DEFAULT 1,
        owner_hash text NOT NULL, edit_hash text NOT NULL, view_hash text NOT NULL, salt text NOT NULL
      ); ALTER TABLE drawdb_shared_diagrams ADD COLUMN IF NOT EXISTS project_id uuid REFERENCES drawdb_projects(id);`,
        )
        .catch((err) => {
          schema = null;
          throw err;
        });
      await schema;
      if (projects) return await projectRequest(pool, req, path, email, send);
      const [, id, action, ...extra] = path.slice(base.length).split("/");
      if (extra.length || (id !== undefined && !idPattern.test(id)))
        throw new HttpError(404);
      if (!id && req.method === "POST") {
        const { document, projectId } = await readDocument(req);
        if (!idPattern.test(projectId)) throw new HttpError(400);
        const id = randomUUID(),
          owner = secret(),
          salt = secret();
        const { edit, view } = accessLinks(owner, salt);
        const inserted = await pool.query(
          "INSERT INTO drawdb_shared_diagrams (id, document, owner_hash, edit_hash, view_hash, salt,project_id) SELECT $1,$2,$3,$4,$5,$6,project_id FROM drawdb_members WHERE project_id=$7 AND email=$8",
          [
            id,
            document,
            digest(owner),
            digest(edit),
            digest(view),
            salt,
            projectId,
            email,
          ],
        );
        if (!inserted.rowCount) throw new HttpError(403);
        return send(201, { id, owner });
      }
      if (!id) throw new HttpError(405);
      if (!req.headers.authorization && !action && req.method === "GET") {
        const {
          rows: [diagram],
        } = await pool.query(
          `SELECT d.document,d.revision FROM drawdb_shared_diagrams d
           JOIN drawdb_members m ON m.project_id=d.project_id
           WHERE d.id=$1 AND m.email=$2`,
          [id, email],
        );
        if (!diagram) throw new HttpError(404);
        return send(200, { ...diagram, role: "view", links: { view: "" } });
      }
      const token = /^Bearer ([\w-]{43})$/.exec(
        req.headers.authorization ?? "",
      )?.[1];
      if (!action && req.method === "DELETE") {
        if (
          ![
            `https://${req.headers.host}`,
            `http://${req.headers.host}`,
          ].includes(req.headers.origin)
        )
          throw new HttpError(403);
        const deleted = await pool.query(
          `DELETE FROM drawdb_shared_diagrams WHERE id=$1 AND (
              (owner_hash=$2 AND ${membershipCondition("$3")})
              OR EXISTS (SELECT 1 FROM drawdb_members m
                         WHERE m.project_id=drawdb_shared_diagrams.project_id AND m.email=$3 AND m.admin)
            )`,
          [id, token ? digest(token) : null, email],
        );
        if (!deleted.rowCount) throw new HttpError(404);
        return send(200, {});
      }
      if (!token) throw new HttpError(404);
      const hash = digest(token);
      const roleSql =
        "CASE $2 WHEN owner_hash THEN 'owner' WHEN edit_hash THEN 'edit' WHEN view_hash THEN 'view' END";
      const {
        rows: [row],
      } = await pool.query(
        `SELECT ${roleSql} AS role, salt, revision ${req.method === "GET" ? ", document" : ""}
         FROM drawdb_shared_diagrams WHERE id=$1 AND $2 IN (owner_hash, edit_hash, view_hash) AND ${membershipCondition("$3")}`,
        [id, hash, email],
      );
      if (!row) throw new HttpError(404);
      if (!action && req.method === "GET") {
        const links =
          row.role === "owner"
            ? accessLinks(token, row.salt)
            : row.role === "edit"
              ? { edit: token, view: derive(token, "view") }
              : { view: token };
        return send(200, {
          document: row.document,
          revision: row.revision,
          role: row.role,
          links,
        });
      }
      if (action === "rotate" && req.method === "POST") {
        if (row.role !== "owner") throw new HttpError(403);
        const salt = secret();
        const links = accessLinks(token, salt);
        const rotated = await pool.query(
          `UPDATE drawdb_shared_diagrams SET salt=$3, edit_hash=$4, view_hash=$5 WHERE id=$1 AND owner_hash=$2 AND ${membershipCondition("$6")}`,
          [id, hash, salt, digest(links.edit), digest(links.view), email],
        );
        if (!rotated.rowCount) throw new HttpError(404);
        return send(200, { links });
      }
      if (action || req.method !== "PUT") throw new HttpError(405);
      if (row.role === "view") throw new HttpError(403);
      const { document, revision } = await readDocument(req);
      if (!Number.isSafeInteger(revision) || revision < 1)
        throw new HttpError(400);
      const update = await pool.query(
        `UPDATE drawdb_shared_diagrams SET document=$3, revision=revision+1
        WHERE id=$1 AND $2 IN (owner_hash,edit_hash) AND revision=$4 AND ${membershipCondition("$5")} RETURNING revision`,
        [id, hash, document, revision, email],
      );
      if (!update.rowCount) throw new HttpError(409);
      send(200, update.rows[0]);
    } catch (err) {
      if (!(err instanceof HttpError) && !err.publicMessage)
        console.error("Team storage request failed", err.code);
      send(err.status ?? 503, { error: err.publicMessage });
    }
  }
  return { handle, close: () => pool.end() };
}
