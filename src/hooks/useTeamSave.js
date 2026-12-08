import { useCallback, useEffect, useRef, useState } from "react";
import { db } from "../data/db";
import { teamRequest } from "../api/teamDiagrams";
import { State } from "../data/constants";

export default function useTeamSave(team, document, autosave, setLastSaved) {
  const revision = useRef(team?.revision);
  const saved = useRef(null);
  const latest = useRef(null);
  const writing = useRef(false);
  const blocked = useRef(false);
  const [saveState, setSaveState] = useState(State.NONE);
  const [problem, setProblem] = useState("");
  const writable = team && team.role !== "view";
  const flush = useCallback(async () => {
    if (!writable || !latest.current || blocked.current || writing.current)
      return;
    writing.current = true;
    setProblem("");
    try {
      while (latest.current !== saved.current) {
        const document = latest.current;
        setSaveState(State.SAVING);
        const result = await teamRequest({
          id: team.id,
          token: team.token,
          method: "PUT",
          body: { document, revision: revision.current },
        });
        revision.current = result.revision;
        saved.current = document;
        db.teamBookmarks
          .update([team.id, team.role], {
            name: document.title,
            database: document.database,
          })
          .catch(() => {});
        setLastSaved(new Date().toLocaleString());
      }
      setSaveState(State.SAVED);
    } catch (err) {
      blocked.current = [409, 403, 404].includes(err.status);
      setProblem(
        err.status === 409
          ? "team_conflict"
          : blocked.current
            ? "team_invalid_link"
            : err.status === 413
              ? "team_too_large"
              : "team_save_failed",
      );
      setSaveState(State.ERROR);
    } finally {
      writing.current = false;
    }
  }, [team, writable, setLastSaved]);

  useEffect(() => {
    if (!writable || !document) return;
    latest.current = document;
    if (!saved.current) {
      saved.current = document;
      return;
    }
    if (blocked.current || saved.current === document) return;
    if (!writing.current) setSaveState(State.UNSAVED);
    if (!autosave) return;
    const timer = setTimeout(flush, 650);
    return () => clearTimeout(timer);
  }, [autosave, document, flush, writable]);

  useEffect(() => {
    if (!writable) return;
    const warn = (event) => {
      if (latest.current === saved.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [writable]);
  return { flush, problem, saveState };
}
