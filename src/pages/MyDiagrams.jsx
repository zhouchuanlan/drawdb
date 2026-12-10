import { db } from "../data/db";
import { teamRequest } from "../api/teamDiagrams";
import { SOURCE } from "../components/EditorHeader/Modal/Open/diagram";
import { ProjectMenu } from "./Projects";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Button, Modal } from "@douyinfe/semi-ui";
import { useTranslation } from "react-i18next";
import WorkspacePage from "../components/WorkspacePage";
import Open from "../components/EditorHeader/Modal/Open";

import { signOut, useSession } from "../api/session";

export default function MyDiagrams() {
  const { t } = useTranslation();
  const [selectedPath, setSelectedPath] = useState("");
  const email = useSession();
  const [logoutError, setLogoutError] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  async function deleteDiagram() {
    if (!deleteTarget || deleting) return;
    const entry = deleteTarget;
    setDeleting(true);
    setDeleteError("");
    try {
      if (entry.source === SOURCE.team) {
        await teamRequest({
          id: entry.diagramId,
          token: entry.token,
          method: "DELETE",
        });
        await db.teamBookmarks.where({ diagramId: entry.diagramId }).delete();
      } else {
        await db.diagrams.where("diagramId").equals(entry.diagramId).delete();
      }
      setDeleteTarget(null);
      setSelectedPath("");
    } catch (err) {
      setDeleteError(
        err.status === 404
          ? "图表不存在或你没有删除权限。"
          : "删除失败，请刷新后重试。",
      );
    } finally {
      setDeleting(false);
    }
  }
  return (
    <WorkspacePage navigation={email && <ProjectMenu />}>
      <div>
        <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
          <h1 className="text-2xl font-semibold">{t("my_diagrams")}</h1>
          <Link to="/editor/templates/blank" className="workspace-create-link">
            {t("create_new_diagram")}
          </Link>
        </div>
        <div className="mb-5 flex flex-wrap items-center gap-3 break-all">
          {email ? (
            <>
              <span>{email}</span>
              <Button
                onClick={async () => {
                  try {
                    await signOut();
                    window.location.replace("/");
                  } catch {
                    setLogoutError(true);
                  }
                }}
              >
                退出登录
              </Button>
            </>
          ) : (
            <Link to="/login">登录团队工作区</Link>
          )}
          {logoutError && <span role="alert">退出失败，请重试</span>}
        </div>
        <Open
          selectedPath={selectedPath}
          setSelectedPath={setSelectedPath}
          renderActions={(entry) => (
            <div className="flex items-center justify-end gap-3 mt-4">
              {(entry?.source === SOURCE.local ||
                (entry?.source === SOURCE.team &&
                  (entry.role === "owner" || entry.projectAdmin))) && (
                <Button
                  type="danger"
                  disabled={deleting}
                  onClick={() => {
                    setDeleteError("");
                    setDeleteTarget(entry);
                  }}
                >
                  {t("delete_diagram")}
                </Button>
              )}
              <Button
                theme="solid"
                disabled={!entry || deleting}
                onClick={() => window.location.assign(entry.path)}
              >
                {t("open_diagram")}
              </Button>
            </div>
          )}
        />
      </div>
      <Modal
        visible={Boolean(deleteTarget)}
        title={t("delete_diagram")}
        centered
        width="min(420px, calc(100vw - 32px))"
        okType="danger"
        okText={t("delete")}
        cancelText={t("cancel")}
        confirmLoading={deleting}
        cancelButtonProps={{ disabled: deleting }}
        closable={!deleting}
        closeOnEsc={!deleting}
        maskClosable={!deleting}
        onCancel={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        onOk={deleteDiagram}
      >
        {deleteTarget && (
          <div className="space-y-2">
            <p className="font-semibold break-words">{deleteTarget.name}</p>
            <p>
              {deleteTarget.source === SOURCE.team
                ? [t("team_diagram"), deleteTarget.projectName]
                    .filter(Boolean)
                    .join(" · ")
                : t("local")}
            </p>
            <p>{t("are_you_sure_delete_diagram")}</p>
            {deleteError && (
              <p role="alert" className="text-red-600">
                {deleteError}
              </p>
            )}
          </div>
        )}
      </Modal>
    </WorkspacePage>
  );
}
