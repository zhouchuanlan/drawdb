import { Tag } from "@douyinfe/semi-ui";
import { useTranslation } from "react-i18next";
import SortableHeader from "./SortableHeader";
import {
  SOURCE,
  databaseName,
  formatSize,
  isOwnEntry,
  ownerLabel,
} from "../diagram";

function TypeCell({ entry }) {
  const { t } = useTranslation();
  if (entry.source === SOURCE.team) {
    return (
      <Tag size="small" color="blue">
        <span
          className="inline-block max-w-48 truncate align-bottom"
          title={entry.projectName}
        >
          {entry.projectName || t("team_diagram")}
        </span>{" "}
        · {t({ owner: "owner", edit: "edit", view: "read_only" }[entry.role])}
      </Tag>
    );
  }
  const isCloud = entry.source === SOURCE.cloud;
  return (
    <Tag size="small" color={isCloud ? "cyan" : "grey"}>
      {isCloud ? t("cloud") : t("local")}
    </Tag>
  );
}

function OwnerCell({ entry, currentUserId }) {
  const { t } = useTranslation();
  if (isOwnEntry(entry, currentUserId)) {
    return (
      <Tag size="small" color="blue">
        {t("you")}
      </Tag>
    );
  }
  return <span className="text-sm">{ownerLabel(entry, currentUserId, t)}</span>;
}

function formatTimestamp(date) {
  return date
    ? `${date.toLocaleDateString()} ${date.toLocaleTimeString()}`
    : "";
}

function useColumns({ showType, showOwner, currentUserId }) {
  const { t } = useTranslation();
  return [
    {
      key: "name",
      label: t("name"),
      sortable: true,
      render: ({ entry }) => entry.name,
    },
    showType && {
      key: "type",
      label: t("type"),
      render: ({ entry }) => <TypeCell entry={entry} />,
    },
    showOwner && {
      key: "owner",
      label: t("owner"),
      render: (props) => <OwnerCell {...props} currentUserId={currentUserId} />,
    },
    {
      key: "database",
      label: t("database"),
      render: ({ entry }) => databaseName(entry.database, t),
    },
    {
      key: "lastOpened",
      label: t("recent_activity"),
      sortable: true,
      render: ({ entry }) => formatTimestamp(entry.lastOpened),
    },
    {
      key: "size",
      label: t("size"),
      sortable: true,
      render: ({ entry }) => formatSize(entry.size),
    },
  ].filter(Boolean);
}

export default function DiagramTable({
  entries,
  sort,
  onSort,
  selectedPath,
  onSelect,
  showType,
  showOwner,
  currentUserId,
}) {
  const columns = useColumns({ showType, showOwner, currentUserId });

  return (
    <table className="w-full text-left border-separate border-spacing-x-0">
      <thead>
        <tr>
          {columns.map((column) =>
            column.sortable ? (
              <SortableHeader
                key={column.key}
                label={column.label}
                sortKey={column.key}
                sort={sort}
                onSort={onSort}
                className="sticky top-0 z-10 py-2 px-3 border-b border-zinc-100 dark:border-zinc-700 sidesheet-theme"
              />
            ) : (
              <th
                key={column.key}
                className="sticky top-0 z-10 py-2 px-3 border-b border-zinc-100 dark:border-zinc-700 sidesheet-theme"
              >
                {column.label}
              </th>
            ),
          )}
        </tr>
      </thead>
      <tbody>
        {entries.map((entry) => {
          const selected = selectedPath === entry.path;
          return (
            <tr
              key={`${entry.source}-${entry.diagramId}-${entry.role ?? ""}`}
              className={`cursor-pointer ${selected ? "bg-blue-300/30" : "hover-1"}`}
              onClick={() => onSelect(entry.path)}
            >
              {columns.map((column) => (
                <td key={column.key} className="py-2 px-3">
                  {column.render({ entry })}
                </td>
              ))}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
