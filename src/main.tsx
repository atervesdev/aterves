import React from "react";
import ReactDOM from "react-dom/client";
import "./styles/index.css";
import { registerBuiltinModules } from "./modules";
import App from "./App";

registerBuiltinModules();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
