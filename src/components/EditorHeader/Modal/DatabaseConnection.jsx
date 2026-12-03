import { Banner, Button } from "@douyinfe/semi-ui";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { DB } from "../../../data/constants";
import { databases } from "../../../data/databases";
import { parseSchemaQuery } from "../../../utils/importFrom/schemaQuery";

const inputClass =
  "block w-full rounded-md border border-[var(--semi-color-border)] bg-[var(--semi-color-bg-1)] px-3 py-2 text-[var(--semi-color-text-0)]";

function SchemaPreview({ schema }) {
  const { t } = useTranslation();
  const [tableIndex, setTableIndex] = useState(0);
  const table = schema.tables[tableIndex];
  if (!table) {
    return (
      <Banner
        type="info"
        fullMode={false}
        description={t("database_empty_schema")}
      />
    );
  }

  const references = schema.relationships.filter(
    (relationship) => relationship.startTableName === table.name,
  );
  return (
    <section
      className="min-w-0 space-y-3"
      aria-label={t("database_schema_preview")}
    >
      <label className="block text-sm font-medium">
        {t("database_schema_preview")} ·{" "}
        {t("import_db_tables", { count: schema.tables.length })}
        <select
          aria-label={t("select_a_table")}
          className={`${inputClass} mt-1 font-mono`}
          value={tableIndex}
          onChange={(event) => setTableIndex(Number(event.target.value))}
        >
          {schema.tables.map((item, index) => (
            <option key={index} value={index}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      {table.comment && <p className="text-sm break-words">{table.comment}</p>}
      <div className="max-h-72 overflow-auto rounded-md border border-[var(--semi-color-border)]">
        <table className="w-full text-left text-sm">
          <thead className="sticky top-0 bg-[var(--semi-color-fill-0)] backdrop-blur">
            <tr>
              {["column", "type", "database_column_attributes", "default"].map(
                (label) => (
                  <th key={label} scope="col" className="px-3 py-2 font-medium">
                    {t(label)}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {table.fields.map((field) => (
              <tr
                key={field.name}
                className="border-t border-[var(--semi-color-border)] align-top"
              >
                <th
                  scope="row"
                  className="px-3 py-2 text-left font-mono font-medium"
                  title={field.comment}
                >
                  {field.name}
                </th>
                <td
                  className="px-3 py-2 font-mono"
                  title={field.values?.join(", ")}
                >
                  {field.type}
                  {field.size && `(${field.size})`}
                  {field.unsigned && " UNSIGNED"}
                  {field.isArray && "[]"}
                </td>
                <td className="px-3 py-2">
                  {[
                    field.primary && t("primary_key"),
                    field.unique && t("unique"),
                    t(field.notNull ? "not_null" : "nullable"),
                    field.increment && t("autoincrement"),
                  ]
                    .filter(Boolean)
                    .join(", ")}
                </td>
                <td className="max-w-48 break-all px-3 py-2 font-mono">
                  {field.default}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {references.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer">
            {t("foreign_key")} ({references.length})
          </summary>
          <ul className="mt-1 space-y-1 break-all font-mono">
            {references.map((ref) => (
              <li key={`${ref.name}:${ref.startFieldNames.join(",")}`}>
                {ref.startFieldNames.join(", ")} → {ref.endTableName} (
                {ref.endFieldNames.join(", ")})
              </li>
            ))}
          </ul>
        </details>
      )}
      {table.indices?.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer">
            {t("indices")} ({table.indices.length})
          </summary>
          <ul className="mt-1 space-y-1 break-all font-mono">
            {table.indices.map((index) => (
              <li key={index.name}>
                {index.name} ({index.fields.join(", ")})
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

export default function DatabaseConnection({
  sourceDb,
  setSchema,
  teamServer,
}) {
  const { t } = useTranslation();
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const request = useRef(null);

  useEffect(() => () => request.current?.abort(), []);

  const connect = async (event) => {
    event.preventDefault();
    if (request.current) return;

    const values = new FormData(event.currentTarget);
    const controller = new AbortController();
    request.current = controller;
    setSchema("");
    setPreview(null);
    setError("");
    setLoading(true);

    try {
      const response = await fetch("/api/database-schema", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          dialect: sourceDb,
          host: values.get("host").trim(),
          port: Number(values.get("port")),
          database: values.get("database"),
          user: values.get("user"),
          password: values.get("password"),
          tls: values.has("tls"),
        }),
      });
      const result = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok) {
        setError(result.error || "database_connection_failed");
        return;
      }

      const raw = JSON.stringify(result.schema);
      const schema = parseSchemaQuery(raw);
      setPreview(schema);
      if (schema.tables.length > 0) setSchema(raw);
    } catch {
      if (!controller.signal.aborted) setError("database_connection_failed");
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  return (
    <div className="grid gap-6 py-3 md:grid-cols-[minmax(16rem,1fr)_minmax(0,2fr)]">
      <form
        autoComplete="off"
        className="min-w-0 space-y-3"
        onSubmit={connect}
        onChange={() => {
          if (preview) {
            setPreview(null);
            setSchema("");
          }
          if (error) setError("");
        }}
      >
        <p className="text-sm text-[var(--semi-color-text-1)]">
          {t(
            teamServer ? "database_connect_team_hint" : "database_connect_hint",
            { database: databases[sourceDb].name },
          )}
        </p>
        <fieldset disabled={loading} className="min-w-0 space-y-3">
          <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-3">
            <label className="block text-sm font-medium">
              {t("database_host")}
              <input
                name="host"
                className={`${inputClass} mt-1`}
                defaultValue={teamServer ? "host.docker.internal" : "127.0.0.1"}
                maxLength={253}
                required
              />
            </label>
            <label className="block text-sm font-medium">
              {t("database_port")}
              <input
                name="port"
                className={`${inputClass} mt-1`}
                type="number"
                min={1}
                max={65535}
                defaultValue={sourceDb === DB.POSTGRES ? 5432 : 3306}
                required
              />
            </label>
          </div>
          <label className="block text-sm font-medium">
            {t("database")}
            <input
              name="database"
              className={`${inputClass} mt-1`}
              maxLength={255}
              required
            />
          </label>
          <label className="block text-sm font-medium">
            {t("database_user")}
            <input
              name="user"
              className={`${inputClass} mt-1`}
              maxLength={255}
              required
            />
          </label>
          <label className="block text-sm font-medium">
            {t("database_password")}
            <input
              name="password"
              className={`${inputClass} mt-1`}
              type="password"
              maxLength={1024}
            />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              name="tls"
              className="accent-[var(--semi-color-primary)]"
              type="checkbox"
            />
            {t("database_tls")}
          </label>
          <Button htmlType="submit" theme="solid" loading={loading}>
            {t("database_read_schema")}
          </Button>
        </fieldset>
      </form>
      <div className="min-w-0" aria-live="polite">
        {error && (
          <Banner type="danger" fullMode={false} description={t(error)} />
        )}
        {preview && <SchemaPreview schema={preview} />}
      </div>
    </div>
  );
}
