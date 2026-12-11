import Dexie from "dexie";
import { v4 as uuidv4 } from "uuid";
import { templateSeeds } from "./seeds";

export const db = new Dexie("drawDB");

db.version(67)
  .stores({
    diagrams: "++id, lastModified, loadedFromGistId, diagramId",
    templates: "++id, custom, templateId",
  })
  .upgrade(async (tx) => {
    await tx.diagrams.toCollection().modify((diagram) => {
      if (!diagram.diagramId) {
        diagram.diagramId = uuidv4();
      }
    });
    await tx.templates.toCollection().modify((template) => {
      if (!template.templateId) {
        template.templateId = uuidv4();
      }
    });
  });

db.on("populate", (transaction) => {
  transaction.templates.bulkAdd(templateSeeds).catch((e) => console.log(e));
});

db.version(68).stores({
  teamBookmarks: "[diagramId+role]",
});

export async function saveTeamBookmark(bookmark) {
  await db.transaction("rw", db.teamBookmarks, async () => {
    const existing = await db.teamBookmarks.get([
      bookmark.diagramId,
      bookmark.role,
    ]);
    await db.teamBookmarks.put({
      ...(existing?.email === bookmark.email ? existing : null),
      ...bookmark,
    });
  });
}

const lastDiagramKey = "drawdb:lastDiagram";

export function rememberDiagram(diagramId, role) {
  try {
    localStorage.setItem(lastDiagramKey, JSON.stringify({ diagramId, role }));
  } catch {
    // Browsers with storage disabled can still open a diagram by link.
  }
}

export async function lastDiagramPath(email) {
  try {
    const last = JSON.parse(localStorage.getItem(lastDiagramKey));
    if (!last?.diagramId) return null;
    if (last.role) {
      if (!email) return null;
      const bookmark = await db.teamBookmarks.get([last.diagramId, last.role]);
      return bookmark && (!bookmark.email || bookmark.email === email)
        ? `/editor/team/${bookmark.diagramId}${bookmark.token ? "#" + bookmark.token : ""}`
        : null;
    }
    if (await db.diagrams.get({ diagramId: last.diagramId }))
      return `/editor/diagrams/${last.diagramId}`;
  } catch {
    // Fall back to the most recently saved local diagram.
  }
  return null;
}
