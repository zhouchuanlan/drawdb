import { useState } from "react";
import { Select } from "@douyinfe/semi-ui";
import { IconEditStroked } from "@douyinfe/semi-icons";
import { useTranslation } from "react-i18next";
import { fieldNameColors } from "../../../data/constants";
import { useDiagram, useLayout, useSettings } from "../../../hooks";
import { FieldNameColorPicker } from "./FieldDetails";

export default function FieldColorsTab() {
  const { tables } = useDiagram();
  const { layout } = useLayout();
  const { settings } = useSettings();
  const { t } = useTranslation();
  const [filter, setFilter] = useState("marked");
  const [editing, setEditing] = useState(null);
  const counts = { marked: 0, unmarked: 0 };
  const groups = [];

  for (const table of tables) {
    const fields = table.fields.filter(({ nameColor }) => {
      const key = nameColor || "unmarked";
      counts[key] = (counts[key] ?? 0) + 1;
      if (nameColor) counts.marked++;
      return filter === "marked" ? !!nameColor : key === filter;
    });
    if (fields.length) groups.push({ table, fields });
  }

  const options = [
    ["marked", t("marked_fields")],
    ...Object.keys(fieldNameColors).map((key) => [
      key,
      t(`field_colors.${key}`),
    ]),
    ["unmarked", t("unmarked_fields")],
  ];

  return (
    <>
      <Select
        className="w-full"
        aria-label={t("field_name_color")}
        value={filter}
        onChange={(value) => {
          setEditing(null);
          setFilter(value);
        }}
      >
        {/* Semi Select refreshes child options when their keys change. */}
        {options.map(([key, label]) => (
          <Select.Option
            key={`${key}-${counts[key] ?? 0}-${settings.mode}-${label}`}
            value={key}
          >
            <span className="inline-flex items-center gap-2">
              {fieldNameColors[key] && (
                <span
                  className="h-3 w-3 rounded-full"
                  style={{
                    backgroundColor: fieldNameColors[key][settings.mode],
                  }}
                />
              )}
              {label} ({counts[key] ?? 0})
            </span>
          </Select.Option>
        ))}
      </Select>
      <div className="my-3 text-xs opacity-70" role="status">
        {t("field_color_summary", {
          tables: groups.length,
          fields: counts[filter] ?? 0,
        })}
      </div>
      {!groups.length && (
        <div className="py-6 text-center opacity-60">
          {t("no_matching_fields")}
        </div>
      )}
      {groups.map(({ table, fields }) => (
        <section key={table.id} className="mb-3">
          <h3 className="flex items-center gap-2 border-b border-color py-1 font-semibold">
            <span
              className="h-4 w-1 shrink-0 rounded"
              style={{ backgroundColor: table.color }}
            />
            <span className="truncate" title={table.name}>
              {table.name || t("unnamed_field_item")}
            </span>
            <span className="text-xs font-normal opacity-60">
              {fields.length}
            </span>
          </h3>
          {fields.map((field) => {
            const open =
              editing?.tableId === table.id && editing.fieldId === field.id;
            const color = fieldNameColors[field.nameColor]?.[settings.mode];
            return (
              <div key={field.id}>
                <button
                  type="button"
                  disabled={layout.readOnly}
                  aria-expanded={open}
                  className="flex w-full items-center gap-2 rounded px-2 py-2 text-start enabled:hover:bg-zinc-500/10"
                  onClick={() =>
                    setEditing(
                      open ? null : { tableId: table.id, fieldId: field.id },
                    )
                  }
                >
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full border border-zinc-400"
                    style={{ backgroundColor: color, borderColor: color }}
                  />
                  <span className="flex-1 break-all" style={{ color }}>
                    {field.name || t("unnamed_field_item")}
                  </span>
                  <span className="max-w-[30%] truncate text-xs opacity-60">
                    {field.type}
                  </span>
                  {!layout.readOnly && (
                    <IconEditStroked className="opacity-60" size="small" />
                  )}
                </button>
                {open && (
                  <div className="max-w-[260px] px-3 py-1">
                    <FieldNameColorPicker
                      data={field}
                      table={table}
                      onPick={() => setEditing(null)}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </section>
      ))}
    </>
  );
}
