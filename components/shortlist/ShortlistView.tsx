"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState, useSyncExternalStore } from "react";
import { compareHref, MAX_COMPARE } from "@/lib/compare";
import { Link } from "@/lib/i18n";
import {
  clearShortlist,
  mergeShortlist,
  parseShortlist,
  readShortlistSnapshot,
  serverShortlistSnapshot,
  shortlistQuery,
  subscribeShortlist,
  type Shortlist,
} from "@/lib/shortlist";
import { SaveHeart } from "./SaveHeart";

export type ShortProgramme = { slug: string; name: string; college: string; facts: string; fee: string | null; total: string | null };
export type ShortHostel = { slug: string; name: string; group: string; facts: string };

const pill = "inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-[var(--line)] px-5 font-semibold text-[var(--fg)] no-underline hover:border-[var(--fg)]";

/** The list itself: yours, or one shared with you by link (?p=…&h=…), with ways to send it on. */
export function ShortlistView({ programmes, hostels }: { programmes: ShortProgramme[]; hostels: ShortHostel[] }) {
  const t = useTranslations("Shortlist");
  const mine = parseShortlist(useSyncExternalStore(subscribeShortlist, readShortlistSnapshot, serverShortlistSnapshot));
  // A shared link: read once from the address bar (only slugs we know are kept).
  const [shared, setShared] = useState<Shortlist | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const pick = (key: string, known: Set<string>) => (q.get(key) ?? "").split(",").filter((s) => known.has(s));
    const list = { p: pick("p", new Set(programmes.map((x) => x.slug))), h: pick("h", new Set(hostels.map((x) => x.slug))) };
    if (list.p.length || list.h.length) setShared(list);
  }, [programmes, hostels]);

  const list = shared ?? mine;
  const progs = list.p.map((s) => programmes.find((x) => x.slug === s)).filter((x): x is ShortProgramme => !!x);
  const hs = list.h.map((s) => hostels.find((x) => x.slug === s)).filter((x): x is ShortHostel => !!x);
  const allSaved = shared ? shared.p.every((s) => mine.p.includes(s)) && shared.h.every((s) => mine.h.includes(s)) : true;

  if (!progs.length && !hs.length) {
    return (
      <div className="grail-paper flex flex-col items-start gap-4 p-6">
        <p className="text-lg">{t("empty")}</p>
        <div className="flex flex-wrap gap-3">
          <Link href="/quiz" className="grail-cta">
            {t("takeQuiz")}
          </Link>
          <Link href="/programmes" className={pill}>
            {t("browseProgrammes")}
          </Link>
          <Link href="/hostels" className={pill}>
            {t("browseHostels")}
          </Link>
        </div>
      </div>
    );
  }

  const url = () => {
    const q = shortlistQuery(list);
    return `${window.location.origin}${window.location.pathname}${q ? `?${q}` : ""}`;
  };
  const text = () => t("shareText", { list: [...progs.map((x) => x.name), ...hs.map((x) => x.name)].join(", ") });
  const whatsapp = () => window.open(`https://wa.me/?text=${encodeURIComponent(`${text()}\n${url()}`)}`, "_blank", "noopener");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt(t("copy"), url());
    }
  };
  const canCompare = progs.length >= 2 && progs.length <= MAX_COMPARE;

  return (
    <div className="flex flex-col gap-10">
      {shared ? (
        <div className="grail-paper flex flex-wrap items-center justify-between gap-4 p-5">
          <p className="font-semibold">{t("shared")}</p>
          <div className="flex flex-wrap gap-3">
            <button type="button" disabled={allSaved} onClick={() => mergeShortlist(shared)} className="grail-cta disabled:opacity-60">
              {allSaved ? t("sharedSaved") : t("sharedSave")}
            </button>
            <button type="button" onClick={() => setShared(null)} className={pill}>
              {t("showMine")}
            </button>
          </div>
        </div>
      ) : null}

      {progs.length ? (
        <section aria-labelledby="short-progs">
          <h3 id="short-progs" className="grail-num text-3xl uppercase">
            {t("programmes", { n: progs.length })}
          </h3>
          <ul className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {progs.map((x) => (
              <li key={x.slug} className="grail-paper flex flex-col gap-2 p-6">
                <p className="text-xs font-semibold tracking-wide text-[var(--fg-muted)] uppercase">{x.facts}</p>
                <h4 className="text-xl leading-snug font-semibold">
                  <Link href={`/programmes/${x.slug}`} className="text-[var(--fg)]">
                    {x.name}
                  </Link>
                </h4>
                <p className="text-sm text-[var(--fg-muted)]">{x.college}</p>
                <div className="mt-auto flex flex-wrap items-end justify-between gap-3 border-t border-[var(--line-subtle)] pt-3">
                  <div className="text-sm">
                    {x.fee ? <p className="font-semibold">{x.fee}</p> : <p className="text-[var(--fg-muted)]">{t("feeAsk")}</p>}
                    {x.total ? <p className="text-[var(--fg-muted)]">{x.total}</p> : null}
                  </div>
                  <SaveHeart kind="p" slug={x.slug} name={x.name} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {hs.length ? (
        <section aria-labelledby="short-hostels">
          <h3 id="short-hostels" className="grail-num text-3xl uppercase">
            {t("hostels", { n: hs.length })}
          </h3>
          <ul className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {hs.map((x) => (
              <li key={x.slug} className="grail-paper flex flex-col gap-2 p-6">
                <p className="text-xs font-semibold tracking-wide text-[var(--fg-muted)] uppercase">{x.group}</p>
                <h4 className="text-xl leading-snug font-semibold">
                  <Link href={`/hostels#${x.slug}`} className="text-[var(--fg)]">
                    {x.name}
                  </Link>
                </h4>
                {x.facts ? <p className="text-sm text-[var(--fg-muted)]">{x.facts}</p> : null}
                <div className="mt-auto flex justify-end border-t border-[var(--line-subtle)] pt-3">
                  <SaveHeart kind="h" slug={x.slug} name={x.name} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="short-send" className="flex flex-col gap-4">
        <h3 id="short-send" className="text-xl font-semibold">
          {t("sendTitle")}
        </h3>
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={whatsapp} className="grail-cta">
            {t("whatsapp")}
          </button>
          <button type="button" onClick={copy} className={pill}>
            {copied ? t("copied") : t("copy")}
          </button>
          {canCompare ? (
            <Link href={compareHref(progs.map((x) => x.slug))} className={pill}>
              {t("compare")}
            </Link>
          ) : null}
          {!shared ? (
            <button type="button" onClick={() => window.confirm(t("clearConfirm")) && clearShortlist()} className={pill}>
              {t("clear")}
            </button>
          ) : null}
        </div>
        <p aria-live="polite" className="sr-only">
          {copied ? t("copied") : ""}
        </p>
      </section>
    </div>
  );
}
