"use client";

import { useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";
import { parseShortlist, readShortlistSnapshot, serverShortlistSnapshot, subscribeShortlist, toggleShortlist, type ShortKind } from "@/lib/shortlist";

/** ♡ Save a programme or hostel to your shortlist. A real toggle (aria-pressed); hidden without JavaScript. */
export function SaveHeart({ kind, slug, name, className = "" }: { kind: ShortKind; slug: string; name: string; className?: string }) {
  const t = useTranslations("Shortlist");
  const list = parseShortlist(useSyncExternalStore(subscribeShortlist, readShortlistSnapshot, serverShortlistSnapshot));
  const on = list[kind].includes(slug);
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => toggleShortlist(kind, slug)}
      className={`needs-js inline-flex min-h-11 items-center gap-2 text-sm font-semibold ${className}`}
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" className={`size-5 shrink-0 transition-transform ${on ? "scale-110 text-[#e0245e]" : ""}`}>
        <path
          d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2z"
          fill={on ? "currentColor" : "none"}
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      </svg>
      {on ? t("saved") : t("save")}
      <span className="sr-only">: {name}</span>
    </button>
  );
}
