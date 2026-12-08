/* eslint-env node */
import { createServer } from "node:http";
import { schemaHandler } from "./databaseSchema.js";
import { createTeamApi } from "./teamDiagrams.js";

const api = createTeamApi({
  connectionString: process.env.DRAWDB_DATABASE_URL,
});
const targets = (process.env.DRAWDB_SCHEMA_TARGETS ?? "")
  .split(",")
  .map((target) => target.trim().toLowerCase())
  .filter(Boolean);
const readSchema = schemaHandler(new Set(targets));
const server = createServer((req, res) =>
  readSchema(req, res, () =>
    api.handle(req, res, () => {
      res.writeHead(404);
      res.end();
    }),
  ),
);
server.listen(3001);
process.on("SIGTERM", () => server.close(() => api.close()));
