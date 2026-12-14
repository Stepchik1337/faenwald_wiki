import { AiLab } from "./AiLab";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "@hw/faenwald-uikit/theme.css";
import "./index.css";

document.documentElement.classList.add("dark");
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {new URLSearchParams(location.search).has("aiLab") ? <AiLab /> : <App />}
  </StrictMode>,
);
