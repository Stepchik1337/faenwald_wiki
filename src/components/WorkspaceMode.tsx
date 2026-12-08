"use client";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
type View = {
  working: boolean;
  ready: boolean;
  setWorking: (value: boolean) => void;
};
const ViewContext = createContext<View>({
  working: false,
  ready: false,
  setWorking: () => {},
});
export function WikiViewProvider({ children }: { children: ReactNode }) {
  const path = usePathname();
  const editing = path.startsWith("/admin");
  const [preference, setPreference] = useState(false),
    [ready, setReady] = useState(false);
  useEffect(() => {
    localStorage.removeItem("theme");
    delete document.documentElement.dataset.theme;
    setPreference(localStorage.getItem("wiki-mode") === "work");
    setReady(true);
  }, []);
  const working = editing || preference;
  useEffect(() => {
    document.documentElement.dataset.mode = working ? "work" : "reading";
    document.documentElement.dataset.page = path.startsWith("/a/")
      ? "article"
      : path.startsWith("/admin/guide")
        ? "guide"
        : "browse";
  }, [working, path]);
  function setWorking(value: boolean) {
    localStorage.setItem("wiki-mode", value ? "work" : "reading");
    setPreference(value);
  }
  return (
    <ViewContext.Provider value={{ working, ready, setWorking }}>
      {children}
    </ViewContext.Provider>
  );
}
export function useWikiView() {
  return useContext(ViewContext);
}
export function WorkspaceMode() {
  const { working, ready, setWorking } = useWikiView();
  const path = usePathname();
  return (
    <button
      className="mode-switch"
      disabled={!ready}
      aria-pressed={working}
      onClick={() => {
        setWorking(!working);
        if (path.startsWith("/admin")) location.assign("/");
      }}
    >
      {working ? "Погрузиться в чтение" : "Обзор и инструменты"}
    </button>
  );
}
