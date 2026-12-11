import { useProjects } from "../../../api/projects";
import { Banner, Button, Input, Popconfirm, Toast } from "@douyinfe/semi-ui";
import { useContext, useState } from "react";
import { useTranslation } from "react-i18next";
import { IdContext } from "../../Workspace";
import { teamRequest, teamUrl } from "../../../api/teamDiagrams";
import { currentEmail } from "../../../api/session";
import { saveTeamBookmark } from "../../../data/db";
import { useTransform } from "../../../hooks";

export default function TeamShare() {
  const { t } = useTranslation();
  const { team, teamDocument, teamLinks, setTeamLinks, sourceLocalDiagramId } =
    useContext(IdContext);
  const { transform } = useTransform();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const { projects, error: projectError, reload } = useProjects();
  const available = projects?.filter((p) => p.admin !== null) || [];
  const [chosen, setChosen] = useState("");
  const projectId =
    available.find((p) => p.id === chosen)?.id || available[0]?.id;
  async function publish() {
    setBusy(true);
    setError("");
    try {
      if (team) {
        const result = await teamRequest({
          id: team.id,
          token: team.token,
          method: "POST",
          action: "rotate",
        });
        setTeamLinks(result.links);
      } else {
        const email = currentEmail();
        const result = await teamRequest({
          method: "POST",
          body: { projectId, document: { ...teamDocument, transform } },
        });
        if (sourceLocalDiagramId) {
          await saveTeamBookmark({
            diagramId: result.id,
            email,
            token: result.owner,
            role: "owner",
            name: teamDocument.title,
            database: teamDocument.database,
            lastOpened: new Date(),
            sourceLocalDiagramId,
          }).catch(() => console.warn("Could not link the local diagram"));
        }
        window.location.assign(teamUrl(result.id, result.owner));
      }
    } catch (err) {
      setError(err.status === 413 ? "team_too_large" : "team_unavailable");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      {error && (
        <Banner type="danger" description={t(error)} closeIcon={null} />
      )}
      {!team ? (
        <>
          <p>{t("team_publish_hint")}</p>
          <label>
            发布到项目{" "}
            <select
              value={projectId || ""}
              onChange={(e) => setChosen(e.target.value)}
            >
              {available.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          {projectError ? (
            <button onClick={reload}>{projectError}</button>
          ) : (
            projects && !available.length && <p>请先使用邀请链接加入项目。</p>
          )}
          <Button
            disabled={!projectId}
            theme="solid"
            loading={busy}
            onClick={publish}
          >
            {t("team_publish")}
          </Button>
        </>
      ) : (
        <>
          <p>
            {t(team.role === "owner" ? "team_owner_hint" : "team_member_hint")}
          </p>
          {Object.entries(teamLinks).map(([role, token]) => {
            const url = teamUrl(team.id, token);
            return (
              <div key={role}>
                <label htmlFor={`team-${role}`}>
                  {t(role === "edit" ? "team_edit_link" : "team_view_link")}
                </label>
                <div className="flex gap-2">
                  <Input
                    id={`team-${role}`}
                    value={url}
                    readonly
                    onFocus={(e) => e.target.select()}
                  />
                  <Button
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(url);
                        Toast.success(t("copied_to_clipboard"));
                      } catch {
                        document.getElementById(`team-${role}`)?.select();
                        Toast.info(t("team_copy_manually"));
                      }
                    }}
                  >
                    {t("copy_link")}
                  </Button>
                </div>
              </div>
            );
          })}
          {team.role === "owner" && (
            <Popconfirm title={t("team_rotate_confirm")} onConfirm={publish}>
              <Button type="danger" loading={busy}>
                {t("team_rotate")}
              </Button>
            </Popconfirm>
          )}
        </>
      )}
    </div>
  );
}
