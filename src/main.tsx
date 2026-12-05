import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { ThemedToaster } from "./components/themed-toaster";
import "./index.css";

// Suppress the native webview context menu everywhere except editable text fields.
document.addEventListener("contextmenu", (e) => {
  const target = e.target as HTMLElement | null;
  const editable = target?.closest(
    'input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=button]):not([type=submit]):not([type=file]), textarea, [contenteditable=""], [contenteditable="true"]',
  );
  if (!editable) e.preventDefault();
});

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
    <ThemedToaster />
  </React.StrictMode>,
);
