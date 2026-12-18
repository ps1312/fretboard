// Lightweight local-only usage analytics stored in localStorage.
const STORAGE_KEY = "fretboard.analytics";

function load() {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        return {
          total: parsed.total || 0,
          since: parsed.since || new Date().toISOString(),
          features: parsed.features || {},
          keys: parsed.keys || {},
          items: parsed.items || {},
        };
      }
    }
  } catch {}
  return { total: 0, since: new Date().toISOString(), features: {}, keys: {}, items: {} };
}

function save(data) {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    }
  } catch {}
}

export function track(feature, { key, item } = {}) {
  if (!feature) return;
  const data = load();
  data.total++;
  data.features[feature] = (data.features[feature] || 0) + 1;
  if (key) data.keys[key] = (data.keys[key] || 0) + 1;
  if (item) data.items[item] = (data.items[item] || 0) + 1;
  save(data);
}

export function getStats() {
  const data = load();
  const sortEntries = (obj) =>
    Object.entries(obj).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return {
    total: data.total,
    since: data.since,
    features: sortEntries(data.features),
    keys: sortEntries(data.keys),
    items: sortEntries(data.items),
  };
}

export function resetStats() {
  const fresh = { total: 0, since: new Date().toISOString(), features: {}, keys: {}, items: {} };
  save(fresh);
  return getStats();
}
