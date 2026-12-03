import { useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@douyinfe/semi-ui";
import { useTranslation } from "react-i18next";
import { useThemedPage } from "../hooks";
import Open from "../components/EditorHeader/Modal/Open";

export default function MyDiagrams() {
  const { t } = useTranslation();
  const [selectedPath, setSelectedPath] = useState("");
  useThemedPage();
  return (
    <main className="theme min-h-screen p-6">
      <div className="mx-auto max-w-4xl">
        <div className="flex items-center justify-between py-5">
          <h1 className="text-2xl font-semibold">{t("my_diagrams")}</h1>
          <Link to="/editor/templates/blank" className="underline">
            {t("create_new_diagram")}
          </Link>
        </div>
        <Open selectedPath={selectedPath} setSelectedPath={setSelectedPath} />
        <div className="flex justify-end mt-4">
          <Button
            theme="solid"
            disabled={!selectedPath}
            onClick={() => window.location.assign(selectedPath)}
          >
            {t("open_diagram")}
          </Button>
        </div>
      </div>
    </main>
  );
}
