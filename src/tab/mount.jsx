import { createElement } from "react";
import { createRoot } from "react-dom/client";
import TabApp from "./TabApp.jsx";

let root = null;

export function mountTab(el, onExit) {
  if (root) {
    root.unmount();
    root = null;
  }
  root = createRoot(el);
  root.render(createElement(TabApp, { onExit }));
}

export function unmountTab() {
  if (root) {
    root.unmount();
    root = null;
  }
}
