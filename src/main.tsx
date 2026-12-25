import React from "react";
import ReactDOM from "react-dom/client";
import "./styles/index.css";
import { registerBuiltinModules } from "./modules";
import { initAtervesHostSdk } from "./core/pluginSdk";
import App from "./App";

initAtervesHostSdk();
registerBuiltinModules();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
