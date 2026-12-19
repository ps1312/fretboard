import { useEffect, useMemo, useRef } from "react";
import {
  Tldraw,
  Box,
  createTLStore,
  createShapeId,
  getSnapshot,
  loadSnapshot,
  defaultShapeUtils,
  defaultBindingUtils,
  defaultAssetUtils,
  useEditor,
  useValue,
  DefaultSizeStyle,
} from "tldraw";
import "tldraw/tldraw.css";
import { StaffShapeUtil, STAFF_TYPE } from "./StaffShapeUtil.jsx";
import "./tab.css";

const SAVE_KEY = "fretboard.notation.v1";
const shapeUtils = [StaffShapeUtil];

// Center a staff sheet in the viewport, fitting it if it's larger than the screen.
function centerStaff(editor, id) {
  const shape = editor.getShape(id);
  if (!shape) return;
  const { w, h } = shape.props;
  editor.zoomToBounds(new Box(0, 0, w, h), { inset: 24, targetZoom: 1 });
}

// Make sure the current page has a music-staff sheet behind the ink. New pages
// (and a fresh document) start empty, so each one gets its own centered staves.
function ensureStaff(editor) {
  const staff = editor.getCurrentPageShapes().find((s) => s.type === STAFF_TYPE);
  if (staff) {
    // Keep an existing sheet's height in sync if the line count changed.
    const expectedH = editor.getShapeUtil(STAFF_TYPE).getDefaultProps().h;
    if (staff.props && Math.abs(staff.props.h - expectedH) > 0.5) {
      editor.updateShape({ id: staff.id, type: STAFF_TYPE, props: { ...staff.props, h: expectedH } });
    }
    return;
  }
  const id = createShapeId();
  editor.run(
    () => {
      editor.createShape({ id, type: STAFF_TYPE, x: 0, y: 0, isLocked: true });
      editor.sendToBack([id]);
      editor.selectNone();
    },
    { history: "ignore" }
  );
  // Center the fresh sheet once layout has settled (new page / first open).
  requestAnimationFrame(() => {
    try {
      centerStaff(editor, id);
    } catch {}
  });
}

// Keeps every page stocked with staves, including pages created mid-session.
function StaffSync() {
  const editor = useEditor();
  const pageId = useValue("staff page", () => editor.getCurrentPageId(), [editor]);
  useEffect(() => {
    ensureStaff(editor);
  }, [editor, pageId]);
  return null;
}

function PageBar() {
  const editor = useEditor();
  const pages = useValue("pages", () => editor.getPages(), [editor]);
  const currentId = useValue("current page", () => editor.getCurrentPageId(), [editor]);
  const total = pages.length;
  const idx = Math.max(0, pages.findIndex((p) => p.id === currentId));

  const go = (i) => {
    if (total < 2) return;
    const next = pages[(i + total) % total];
    if (next) editor.setCurrentPage(next.id);
  };

  const add = () => {
    const before = new Set(editor.getPages().map((p) => p.id));
    editor.createPage({ name: `Page ${total + 1}` });
    const created = editor.getPages().find((p) => !before.has(p.id));
    if (created) editor.setCurrentPage(created.id);
  };

  const remove = () => {
    if (total < 2) return;
    if (!window.confirm(`Delete page ${idx + 1}? This can't be undone.`)) return;
    editor.deletePage(currentId);
  };

  const fileRef = useRef(null);

  const exportJson = () => {
    try {
      const snap = getSnapshot(editor.store);
      const blob = new Blob([JSON.stringify(snap)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "fretboard-notation.json";
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      window.alert("Could not export notations.");
    }
  };

  const importJson = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const snap = JSON.parse(text);
      loadSnapshot(editor.store, snap);
      localStorage.setItem(SAVE_KEY, JSON.stringify(getSnapshot(editor.store)));
      ensureStaff(editor);
    } catch {
      window.alert("Could not import that file. Please choose a valid fretboard-notation.json export.");
    }
  };

  return (
    <div className="page-bar" role="group" aria-label="Pages">
      <button type="button" onClick={() => go(idx - 1)} disabled={total < 2} aria-label="Previous page">
        ‹
      </button>
      <span className="page-count">Page {idx + 1} / {total}</span>
      <button type="button" onClick={() => go(idx + 1)} disabled={total < 2} aria-label="Next page">
        ›
      </button>
      <span className="page-sep" aria-hidden="true" />
      <button type="button" className="page-add" onClick={add}>
        + Page
      </button>
      <button type="button" className="page-del" onClick={remove} disabled={total < 2}>
        Delete
      </button>
      <span className="page-sep" aria-hidden="true" />
      <button type="button" onClick={exportJson} title="Download notations as JSON">
        Export
      </button>
      <button type="button" onClick={() => fileRef.current?.click()} title="Load notations from JSON">
        Import
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        style={{ display: "none" }}
        onChange={importJson}
      />
    </div>
  );
}

export default function TabApp({ onExit }) {
  const store = useMemo(() => {
    // A schema built from only our custom shape would be missing the built-in
    // shapes and their migrations, so include tldraw's defaults here. <Tldraw>
    // merges the custom util with its own defaults for rendering.
    const store = createTLStore({
      shapeUtils: [...defaultShapeUtils, StaffShapeUtil],
      bindingUtils: defaultBindingUtils,
      assetUtils: defaultAssetUtils,
    });
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) loadSnapshot(store, JSON.parse(raw));
    } catch {}
    return store;
  }, []);

  useEffect(() => {
    const save = () => {
      try {
        localStorage.setItem(SAVE_KEY, JSON.stringify(getSnapshot(store)));
      } catch {}
    };
    let timer;
    const unlisten = store.listen(() => {
      clearTimeout(timer);
      timer = setTimeout(save, 400);
    });
    window.addEventListener("pagehide", save);
    return () => {
      unlisten();
      clearTimeout(timer);
      window.removeEventListener("pagehide", save);
      save();
    };
  }, [store]);

  return (
    <div className="tab-shell">
      <Tldraw
        store={store}
        shapeUtils={shapeUtils}
        colorScheme="dark"
        onMount={(editor) => {
          editor.user.updateUserPreferences({ colorScheme: "dark" });
          ensureStaff(editor);
          editor.setCurrentTool("draw");
          editor.setStyleForNextShapes(DefaultSizeStyle, "s");
        }}
      >
        <StaffSync />
        <PageBar />
      </Tldraw>
      <div className="tab-hint">Draw over the staves · space or hand tool to pan · ⌘Z / Ctrl+Z to undo</div>
      <button type="button" className="tab-exit" onClick={onExit} aria-label="Close notation view">
        ✕
      </button>
    </div>
  );
}
