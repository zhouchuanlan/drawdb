import { useEffect, useState } from "react";
import { useLocation, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { teamRequest } from "../api/teamDiagrams";
import { mergeCustomTypes } from "../utils/customTypes";
import Editor from "./Editor";

export default function TeamEditor() {
  const { id } = useParams();
  const { hash } = useLocation();
  return <TeamSession key={id + hash} id={id} token={hash.slice(1)} />;
}

function TeamSession({ id, token }) {
  const { t } = useTranslation();
  const [team, setTeam] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    if (!/^[\w-]{43}$/.test(token)) {
      setError("team_invalid_link");
      return;
    }
    teamRequest({ id, token, signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return;
        if (result.document.customTypes)
          mergeCustomTypes(result.document.customTypes);
        setTeam({ ...result, id, token });
      })
      .catch((err) => {
        if (!controller.signal.aborted)
          setError(
            err.status === 404 ? "team_invalid_link" : "team_unavailable",
          );
      });
    return () => controller.abort();
  }, [id, token]);

  if (team) return <Editor team={team} />;
  return (
    <main className="p-8 text-center" role="status">
      {t(error || "loading")}
    </main>
  );
}
