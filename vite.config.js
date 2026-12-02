import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { databaseSchema } from "./server/databaseSchema.js";
import { createTeamApi } from "./server/teamDiagrams.js";

export default defineConfig(({ mode }) => {
  const { DRAWDB_DATABASE_URL: connectionString } = loadEnv(
    mode,
    ".",
    "DRAWDB_",
  );
  function teamStorage(server) {
    if (!connectionString) return;
    const api = createTeamApi({ connectionString });
    server.middlewares.use(api.handle);
    server.httpServer?.once("close", api.close);
  }
  return {
    define: {
      "import.meta.env.VITE_TEAM_SHARING": JSON.stringify(
        Boolean(connectionString),
      ),
    },
    plugins: [
      react(),
      databaseSchema(),
      {
        name: "drawdb-team-storage",
        configureServer: teamStorage,
        configurePreviewServer: teamStorage,
      },
    ],
  };
});
