import type { OfficeIcon } from "@/domain/office-navigation";
const paths: Record<
  | OfficeIcon
  | "menu"
  | "close"
  | "help"
  | "external"
  | "search"
  | "profile"
  | "map"
  | "pin"
  | "up"
  | "down"
  | "save"
  | "send"
  | "reset"
  | "login"
  | "logout"
  | "download"
  | "edit"
  | "copy"
  | "star"
  | "archive"
  | "filter"
  | "compare"
  | "trash"
  | "check",
  string
> = {
  profile:
    "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2Z",
  map: "m2 5 7-3 6 3 7-3v17l-7 3-6-3-7 3ZM9 2v17m6-14v17",
  pin: "m14 2 8 8-3 1-5 5-1 5L3 11l5-1 5-5zM8 16l-6 6",
  up: "M12 20V4m-7 7 7-7 7 7",
  down: "M12 4v16m-7-7 7 7 7-7",
  save: "M3 3h14l4 4v14H3ZM7 3v6h9V3M7 21v-8h10v8",
  send: "m2 10 20-8-8 20-3-9-9-3Zm9 3L22 2",
  reset: "M4 10a8 8 0 1 1 1 7M4 4v6h6",
  login: "M14 3h6v18h-6M2 12h13m-5-5 5 5-5 5",
  logout: "M10 3H4v18h6m-2-9h14m-5-5 5 5-5 5",
  download: "M12 2v13m-5-5 5 5 5-5M4 15v6h16v-6",
  edit: "m4 15 13-13 5 5L9 20l-7 2ZM14 5l5 5",
  copy: "M8 8h13v13H8ZM4 16H3V3h13v1",
  star: "m12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z",
  archive: "M2 4h20v5H2Zm2 5v12h16V9M9 13h6",
  filter: "M2 4h20l-8 9v6l-4 2v-8Z",
  compare: "M12 2v20M3 7h6v10H3Zm12-3h6v16h-6Z",
  trash: "M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7",
  check: "m4 12 5 5L20 6",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6",
  home: "M3 10l9-7 9 7v11H3z M9 21v-7h6v7",
  flag: "M5 22V3m0 1h14l-3 5 3 5H5",
  scroll: "M6 4h13v13H7a2 2 0 0 0 0 4h12M6 4a2 2 0 0 0-2 2v13m5-11h7m-7 4h7",
  chart: "M4 20h17M6 17v-6m5 6V7m5 10V4m5 13V9",
  calendar: "M3 6h18v15H3zM7 3v6m10-6v6M3 11h18",
  scales: "M12 3v17M7 21h10M4 7h16M6 7l-4 8h8zm12 0l-4 8h8z",
  sliders: "M4 6h5m5 0h6M4 12h10m5 0h1M4 18h2m5 0h9M9 4v4m5 2v4m-8 2v4",
  book: "M12 6c-3-3-6-3-10-2v15c4-1 7-1 10 2 3-3 6-3 10-2V4c-4-1-7-1-10 2zm0 0v15",
  plus: "M12 5v14M5 12h14",
  layers: "M12 3l10 5-10 5L2 8zm-10 9l10 5 10-5M2 16l10 5 10-5",
  users:
    "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-4M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0zm5-4a4 4 0 0 1 0 8",
  shield: "M12 22c4-2 8-5 8-11V5l-8-3-8 3v6c0 6 4 9 8 11zm0-13v5",
  list: "M8 5h13M8 12h13M8 19h13M3 5h1m-1 7h1m-1 7h1",
  menu: "M4 6h16M4 12h16M4 18h16",
  close: "m6 6 12 12M18 6 6 18",
  help: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0zM9 8a3 3 0 1 1 4 3c-1 1-1 2-1 3m0 3h.01",
  external: "M13 3h8v8m0-8L10 14m11 1v6H3V3h6",
};

export function ActionIcon({ name }: { name: keyof typeof paths }) {
  return (
    <span aria-hidden="true" className="action-icon">
      <WorkspaceIcon name={name} />
    </span>
  );
}

export function WorkspaceIcon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.55"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
