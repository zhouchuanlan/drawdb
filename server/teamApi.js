/* eslint-env node */
import { createServer } from "node:http";
import { createTeamApi } from "./teamDiagrams.js";

const api = createTeamApi({
  connectionString: process.env.DRAWDB_DATABASE_URL,
});
const server = createServer((req, res) =>
  api.handle(req, res, () => {
    res.writeHead(404);
    res.end();
  }),
);
server.listen(3001);
process.on("SIGTERM", () => server.close(() => api.close()));
