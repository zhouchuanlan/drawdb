import { useMemo } from "react";
import { useSelect } from "../../../hooks";
import { TreeSelect } from "@douyinfe/semi-ui";
import { IconSearch } from "@douyinfe/semi-icons";
import { ObjectType } from "../../../data/constants";
import { useTranslation } from "react-i18next";

export default function SearchBar({ tables, locateTable }) {
  const { setSelectedElement } = useSelect();
  const { t } = useTranslation();

  const treeData = useMemo(() => {
    return tables.map(({ id, name: parentName, fields }) => {
      const key = `table-${id}`;
      const children = fields?.map(({ name }, j) => ({
        tableId: id,
        fieldIndex: j,
        label: name,
        value: `${key}-field-${j}`,
        key: `${key}-field-${j}`,
      }));

      return {
        tableId: id,
        label: parentName,
        value: key,
        key,
        children,
      };
    });
  }, [tables]);

  return (
    <TreeSelect
      searchPosition="trigger"
      dropdownStyle={{ maxHeight: 400, overflow: "auto" }}
      treeData={treeData}
      prefix={<IconSearch />}
      emptyContent={<div className="p-3 popover-theme">{t("not_found")}</div>}
      filterTreeNode
      placeholder={t("search_tables_and_fields")}
      onSelect={(_, selected, node) => {
        if (!selected) return;
        const { tableId, fieldIndex } = node;

        setSelectedElement((prev) => ({
          ...prev,
          id: tableId,
          open: true,
          element: ObjectType.TABLE,
        }));
        locateTable(tableId);
        requestAnimationFrame(() => {
          const tableElementId = `scroll_table_${tableId}`;
          const field =
            fieldIndex === undefined
              ? null
              : document.getElementById(
                  `${tableElementId}_input_${fieldIndex}`,
                );
          const element = field ?? document.getElementById(tableElementId);
          element?.scrollIntoView({ behavior: "smooth", block: "nearest" });
          field?.focus({ preventScroll: true });
        });
      }}
      className="w-full"
    />
  );
}
