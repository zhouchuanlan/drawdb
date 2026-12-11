import { useDiagramProjects } from "../../../../api/projects";
import { useMemo, useState } from "react";
import { Banner, Spin } from "@douyinfe/semi-ui";
import { useTranslation } from "react-i18next";
import { useDiagramList } from "./hooks/useDiagramList";
import {
  ALL,
  SOURCE,
  databaseOptions,
  filterDiagrams,
  mergeDiagrams,
  nextSort,
  sortDiagrams,
} from "./diagram";
import DiagramFilters from "./components/DiagramFilters";
import DiagramTable from "./components/DiagramTable";

const DEFAULT_SORT = { key: "lastOpened", dir: "desc" };

function InfoBanner({ type, children }) {
  return (
    <Banner
      fullMode={false}
      type={type}
      bordered
      icon={null}
      closeIcon={null}
      description={<div>{children}</div>}
    />
  );
}

export default function Open({ selectedPath, setSelectedPath, renderActions }) {
  const { t } = useTranslation();
  const {
    loading,
    error,
    cloud,
    local,
    bookmarks,
    cloudEnabled,
    currentUserId,
  } = useDiagramList();

  const [query, setQuery] = useState("");
  const [database, setDatabase] = useState(ALL);
  const [source, setSource] = useState(ALL);
  const [sort, setSort] = useState(DEFAULT_SORT);

  const clearFilters = () => {
    setQuery("");
    setDatabase(ALL);
    setSource(ALL);
  };

  const projects = useDiagramProjects(bookmarks);
  const diagrams = useMemo(
    () => mergeDiagrams(cloud, local, bookmarks, projects),
    [cloud, local, bookmarks, projects],
  );
  const hasTeam = diagrams.some((entry) => entry.source === SOURCE.team);
  const activeSource = source === SOURCE.team && !hasTeam ? ALL : source;
  const dbOptions = useMemo(() => databaseOptions(diagrams, t), [diagrams, t]);
  const visible = useMemo(
    () =>
      sortDiagrams(
        filterDiagrams(diagrams, { query, database, source: activeSource }),
        sort,
      ),
    [diagrams, query, database, activeSource, sort],
  );

  const showOwner =
    cloudEnabled &&
    visible.some(
      (entry) =>
        entry.owner && String(entry.owner.id) !== String(currentUserId),
    );

  if (loading) {
    return (
      <div className="flex justify-center py-10">
        <Spin />
      </div>
    );
  }

  if (error) return <InfoBanner type="danger">{error}</InfoBanner>;

  if (diagrams.length === 0) {
    return <InfoBanner type="info">{t("no_saved_diagrams")}</InfoBanner>;
  }

  return (
    <div className="flex flex-col">
      <DiagramFilters
        query={query}
        onQueryChange={setQuery}
        database={database}
        onDatabaseChange={setDatabase}
        databaseOptions={dbOptions}
        source={activeSource}
        onSourceChange={setSource}
        cloudEnabled={cloudEnabled}
        hasTeam={hasTeam}
        onClear={clearFilters}
      />
      <div className="max-h-[360px] overflow-auto">
        {visible.length > 0 ? (
          <DiagramTable
            entries={visible}
            sort={sort}
            onSort={(key) => setSort((current) => nextSort(current, key))}
            selectedPath={selectedPath}
            onSelect={setSelectedPath}
            showType={cloudEnabled || hasTeam}
            showOwner={showOwner}
            currentUserId={currentUserId}
          />
        ) : (
          <div className="text-sm text-zinc-500 dark:text-zinc-400 px-1 py-6 text-center">
            {t("no_diagrams_match_filters")}
          </div>
        )}
      </div>
      {renderActions?.(visible.find((entry) => entry.path === selectedPath))}
    </div>
  );
}
