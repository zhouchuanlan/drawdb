export const defaultBlue = "#175e7a";
export const defaultNoteTheme = "#fcf7ac";
export const defaultRelationshipColor = "#808080";
export const noteWidth = 180;
export const noteRadius = 3;
export const noteFold = 24;
export const darkBgTheme = "#16161A";
export const fieldNameColors = {
  red: { light: "#be123c", dark: "#fb7185" },
  orange: { light: "#b45309", dark: "#fbbf24" },
  yellow: { light: "#887000", dark: "#fde047" },
  lime: { light: "#4d7c0f", dark: "#a3e635" },
  green: { light: "#047857", dark: "#34d399" },
  cyan: { light: "#0e7490", dark: "#22d3ee" },
  blue: { light: "#1d4ed8", dark: "#60a5fa" },
  indigo: { light: "#4338ca", dark: "#818cf8" },
  purple: { light: "#7e22ce", dark: "#c084fc" },
  pink: { light: "#be185d", dark: "#f472b6" },
  brown: { light: "#854d36", dark: "#d6a47e" },
  gray: { light: "#52525b", dark: "#a1a1aa" },
};
export const stringColor = "text-orange-500";
export const intColor = "text-yellow-500";
export const decimalColor = "text-lime-500";
export const booleanColor = "text-violet-500";
export const binaryColor = "text-emerald-500";
export const enumSetColor = "text-sky-500";
export const documentColor = "text-indigo-500";
export const networkIdColor = "text-rose-500";
export const geometricColor = "text-fuchsia-500";
export const vectorColor = "text-slate-500";
export const otherColor = "text-zinc-500";
export const dateColor = "text-cyan-500";
export const tableHeaderHeight = 50;
export const tableWidth = 220;
export const minTableWidth = 180;
export const maxTableWidth = 480;
export const gridSize = 24;
export const gridCircleRadius = 0.85;
export const tableFieldHeight = 36;
export const tableColorStripHeight = 7;
export const pngExportPixelRatio = 4;
export const minAreaSize = 120;
export const keyboardPanStep = 60;

export const Cardinality = {
  ONE_TO_ONE: "one_to_one",
  ONE_TO_MANY: "one_to_many",
  MANY_TO_ONE: "many_to_one",
};

export const Constraint = {
  NONE: "No action",
  RESTRICT: "Restrict",
  CASCADE: "Cascade",
  SET_NULL: "Set null",
  SET_DEFAULT: "Set default",
};

export const Tab = {
  TABLES: "1",
  RELATIONSHIPS: "2",
  AREAS: "3",
  NOTES: "4",
  TYPES: "5",
  ENUMS: "6",
  VIEWS: "7",
  SQL_HEADER: "8",
  FIELD_COLORS: "9",
};

export const ObjectType = {
  NONE: 0,
  TABLE: 1,
  AREA: 2,
  NOTE: 3,
  RELATIONSHIP: 4,
  TYPE: 5,
  ENUM: 6,
  DBML: 7,
  VIEW: 8,
};

export const Action = {
  ADD: 0,
  MOVE: 1,
  DELETE: 2,
  EDIT: 3,
};

export const State = {
  NONE: 0,
  SAVING: 1,
  SAVED: 2,
  LOADING: 3,
  ERROR: 4,
  FAILED_TO_LOAD: 5,
  UNSAVED: 6,
};

export const MODAL = {
  NONE: 0,
  IMG: 1,
  CODE: 2,
  IMPORT: 3,
  RENAME: 4,
  OPEN: 5,
  SAVEAS: 6,
  IMPORT_SRC: 8,
  LANGUAGE: 10,
  SHARE: 11,
  CONFIG_CUSTOM_TYPES: 12,
  IMPORT_DB: 13,
};

export const STATUS = {
  NONE: 0,
  WARNING: 1,
  ERROR: 2,
  OK: 3,
};

export const SIDESHEET = {
  NONE: 0,
  TIMELINE: 1,
  VERSIONS: 2,
};

export const DB = {
  MYSQL: "mysql",
  POSTGRES: "postgresql",
  MSSQL: "transactsql",
  SQLITE: "sqlite",
  MARIADB: "mariadb",
  ORACLESQL: "oraclesql",
  GENERIC: "generic",
};

export const IMPORT_FROM = {
  JSON: 0,
  DBML: 1,
};
