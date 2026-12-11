import { useEffect, useState } from "react";
import { useSession } from "./session";

export async function projectApi(path = "", body, method = "POST") {
  const res = await fetch("/api/projects" + path, {
    cache: "no-store",
    ...(body && {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
  const result = await res.json();
  if (!res.ok) throw new Error(result.error || "项目服务暂不可用");
  return result;
}
export function useProjects() {
  const email = useSession();
  const [version, setVersion] = useState(0);
  const [data, setData] = useState(null);
  useEffect(() => {
    if (!email) return;
    let active = true;
    projectApi()
      .then((value) => {
        if (active) setData({ ...value, email });
      })
      .catch(() => {
        if (active) setData({ email, error: "无法加载项目，请重试" });
      });
    return () => {
      active = false;
    };
  }, [email, version]);
  return {
    ...(email && data?.email === email ? data : null),
    reload: () => setVersion((v) => v + 1),
  };
}

export function useDiagramProjects(bookmarks) {
  const email = useSession();
  const ids = [...new Set(bookmarks.map((row) => row.diagramId))]
    .sort()
    .join(",");
  const [labels, setLabels] = useState(null);
  useEffect(() => {
    if (!email || !ids) return;
    let request = 0;
    async function load() {
      const current = ++request;
      const diagramIds = ids.split(",");
      const names = {};
      try {
        // A hundred UUIDs fit within the project API's 4 KiB request limit.
        for (
          let i = 0;
          current === request && i < diagramIds.length;
          i += 100
        ) {
          Object.assign(
            names,
            await projectApi("/diagram-labels", {
              ids: diagramIds.slice(i, i + 100),
              includePermissions: true,
            }),
          );
        }
        if (current === request) setLabels({ email, ids, names });
      } catch {
        if (current === request) setLabels(null);
      }
    }
    load();
    window.addEventListener("focus", load);
    window.addEventListener("online", load);
    return () => {
      request++;
      window.removeEventListener("focus", load);
      window.removeEventListener("online", load);
    };
  }, [email, ids]);
  return labels?.email === email && labels?.ids === ids
    ? labels.names
    : undefined;
}
