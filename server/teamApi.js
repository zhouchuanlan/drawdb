/* eslint-env node */
import { createServer } from "node:http";
import { schemaHandler } from "./databaseSchema.js";
import { createTeamApi } from "./teamDiagrams.js";

const api = createTeamApi({
  connectionString: process.env.DRAWDB_DATABASE_URL,
});
const readSchema = schemaHandler({ teamServer: true });
const server = createServer((req, res) =>
  api.handle(req, res, () =>
    readSchema(req, res, () => {
      res.writeHead(404);
      res.end();
    }),
  ),
);
server.listen(3001);
process.on("SIGTERM", () => server.close(() => api.close()));
