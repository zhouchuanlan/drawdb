import { useSession } from "../../../../../api/session";
import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { useTranslation } from "react-i18next";
import { db } from "../../../../../data/db";
import { useExtensions } from "../../../../../context/ExtensionsContext";

const DISABLED = { loading: false, error: null, items: [] };

function readError(err) {
  return err?.response?.data?.error || err?.message;
}

export function useDiagramList() {
  const { t } = useTranslation();
  const extensions = useExtensions();
  const cloudList = extensions?.cloudList;
  const email = useSession();
  const cloudEnabled = !!email && typeof cloudList === "function";
  const currentUserId = extensions?.cloudCurrentUserId ?? null;

  const local = useLiveQuery(() => db.diagrams.toArray(), []);
  const bookmarks = useLiveQuery(
    () =>
      email
        ? db.teamBookmarks
            .filter((row) => !row.email || row.email === email)
            .toArray()
        : [],
    [email],
  );
  const [cloud, setCloud] = useState(() =>
    cloudEnabled ? { loading: true, error: null, items: null } : DISABLED,
  );

  useEffect(() => {
    if (!cloudEnabled) {
      setCloud(DISABLED);
      return undefined;
    }
    let cancelled = false;
    setCloud({ loading: true, error: null, items: null });
    cloudList()
      .then((items) => {
        if (!cancelled) setCloud({ loading: false, error: null, items });
      })
      .catch((err) => {
        if (!cancelled)
          setCloud({ loading: false, error: err ?? true, items: null });
      });
    return () => {
      cancelled = true;
    };
  }, [cloudEnabled, cloudList]);

  return {
    loading: cloud.loading || local === undefined || bookmarks === undefined,
    error: cloud.error && (readError(cloud.error) || t("failed_to_load_short")),
    cloud: cloud.items ?? [],
    local: local ?? [],
    bookmarks: email ? bookmarks ?? [] : [],
    cloudEnabled,
    currentUserId,
  };
}
