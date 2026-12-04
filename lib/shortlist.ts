/**
 * Your shortlist: programmes and hostels you've saved with ♡, kept on this device (no login). The list page,
 * /shortlist?p=a,b&h=c, is also how you share it: the same link shows the same list on a parent's phone.
 */
const STORAGE_KEY = "srm-shortlist";
export type ShortKind = "p" | "h";
export type Shortlist = { p: string[]; h: string[] };

const listeners = new Set<() => void>();
let snapshot: string | null = null;

function load(): string {
  if (snapshot !== null) return snapshot;
  try {
    snapshot = localStorage.getItem(STORAGE_KEY) ?? "";
  } catch {
    // Storage blocked: the list lasts for this page view only.
    snapshot = "";
  }
  return snapshot;
}

function save(list: Shortlist): void {
  snapshot = [...list.p.map((s) => `p:${s}`), ...list.h.map((s) => `h:${s}`)].join(",");
  try {
    localStorage.setItem(STORAGE_KEY, snapshot);
  } catch {
    // Storage blocked: see load().
  }
  listeners.forEach((fn) => fn());
}

/** "p:btech-cse,h:paari" → { p: ["btech-cse"], h: ["paari"] } */
export function parseShortlist(value: string): Shortlist {
  const list: Shortlist = { p: [], h: [] };
  for (const item of value ? value.split(",") : []) {
    const [kind, slug] = item.split(":");
    if ((kind === "p" || kind === "h") && slug && !list[kind].includes(slug)) list[kind].push(slug);
  }
  return list;
}
export const readShortlistSnapshot = () => load();
export const serverShortlistSnapshot = () => "";

export function subscribeShortlist(onChange: () => void): () => void {
  // Keeps other open tabs in step.
  const onStorage = (e: StorageEvent) => {
    if (e.key !== STORAGE_KEY) return;
    snapshot = null;
    onChange();
  };
  listeners.add(onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onStorage);
  };
}

export function toggleShortlist(kind: ShortKind, slug: string): void {
  const list = parseShortlist(load());
  list[kind] = list[kind].includes(slug) ? list[kind].filter((s) => s !== slug) : [...list[kind], slug];
  save(list);
}

/** Add everything from a shared list to your own (keeps what you already had). */
export function mergeShortlist(add: Shortlist): void {
  const list = parseShortlist(load());
  save({ p: [...new Set([...list.p, ...add.p])], h: [...new Set([...list.h, ...add.h])] });
}

export const clearShortlist = () => save({ p: [], h: [] });

/** The shareable link for a list (path only; add the origin and locale prefix where it's used). */
export const shortlistQuery = (list: Shortlist) =>
  [list.p.length ? `p=${list.p.map(encodeURIComponent).join(",")}` : "", list.h.length ? `h=${list.h.map(encodeURIComponent).join(",")}` : ""]
    .filter(Boolean)
    .join("&");
