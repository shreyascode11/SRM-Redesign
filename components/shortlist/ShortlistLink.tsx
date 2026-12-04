"use client";

import { useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";
import { Link } from "@/lib/i18n";
import { parseShortlist, readShortlistSnapshot, serverShortlistSnapshot, subscribeShortlist } from "@/lib/shortlist";

/** The way to your shortlist: a ♡ with a count in the header, or a full-width button in the phone menu. */
export function ShortlistLink({ full = false, className = "" }: { full?: boolean; className?: string }) {
  const t = useTranslations("Shortlist");
  const list = parseShortlist(useSyncExternalStore(subscribeShortlist, readShortlistSnapshot, serverShortlistSnapshot));
  const n = list.p.length + list.h.length;
  const heart = (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={`size-5 shrink-0 ${n ? "text-[#e0245e]" : ""}`}>
      <path
        d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2z"
        fill={n ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
  if (full)
    return (
      <Link href="/shortlist" className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-line px-6 text-lg font-semibold text-fg no-underline ${className}`}>
        {heart}
        {t("headerLabel", { n })}
      </Link>
    );
  return (
    <Link href="/shortlist" aria-label={t("headerLabel", { n })} className={`relative inline-flex min-h-11 min-w-11 items-center justify-center rounded-full text-fg no-underline hover:bg-line-subtle ${className}`}>
      {heart}
      {n ? (
        <span aria-hidden="true" className="absolute top-1 right-0.5 grid min-w-4 place-items-center rounded-full bg-[#e0245e] px-1 text-[10px] leading-4 font-bold text-white">
          {n}
        </span>
      ) : null}
    </Link>
  );
}
