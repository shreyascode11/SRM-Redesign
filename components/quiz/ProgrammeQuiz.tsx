"use client";

import { useTranslations } from "next-intl";
import { useMemo, useRef, useState } from "react";
import { SaveHeart } from "@/components/shortlist/SaveHeart";
import { compareHref } from "@/lib/compare";
import { Link } from "@/lib/i18n";
import { INTERESTS, scoreQuiz, type Answers, type Budget, type Interest, type Length, type QuizProgramme, type Reason, type Subject } from "@/lib/quiz";

export type QuizCard = QuizProgramme & { name: string; collegeName: string; feeLabel: string | null; duration: string | null; eligibility: string };

const INTEREST_ICON: Record<Interest, string> = {
  code: "💻",
  machines: "🤖",
  electronics: "⚡",
  healing: "🩺",
  law: "⚖️",
  business: "📈",
  design: "📐",
  nature: "🌱",
  biology: "🧬",
  media: "🎬",
};
const SUBJECTS: { id: Subject; icon: string }[] = [
  { id: "pcm", icon: "📏" },
  { id: "pcb", icon: "🔬" },
  { id: "commerce", icon: "💼" },
  { id: "arts", icon: "📚" },
  { id: "unsure", icon: "🤔" },
];
const BUDGETS: { id: Budget; icon: string }[] = [
  { id: 150000, icon: "🪙" },
  { id: 300000, icon: "💰" },
  { id: 500000, icon: "💎" },
  { id: 0, icon: "🤷" },
];
const LENGTHS: { id: Length; icon: string }[] = [
  { id: "short", icon: "3️⃣" },
  { id: "four", icon: "4️⃣" },
  { id: "long", icon: "5️⃣" },
  { id: "any", icon: "🤷" },
];
const STEPS = 5;

/**
 * Five questions, one at a time, like levels in a game; then the three programmes that fit best, each with the
 * reasons and SRM's own eligibility line to check. Nothing leaves the browser.
 */
export function ProgrammeQuiz({ programmes }: { programmes: QuizCard[] }) {
  const t = useTranslations("Quiz");
  const [step, setStep] = useState(0);
  const [a, setA] = useState<Answers>({ level: "UG", interests: [], subject: "unsure", budget: 0, length: "any" });
  const top = useRef<HTMLDivElement>(null);

  const go = (n: number) => {
    setStep(n);
    // Keep the question in view and move focus to it, for keyboards and screen readers.
    requestAnimationFrame(() => {
      top.current?.scrollIntoView({ block: "start", behavior: "smooth" });
      top.current?.focus({ preventScroll: true });
    });
  };
  const next = () => go(step + 1);
  const set = (patch: Partial<Answers>) => {
    setA((x) => ({ ...x, ...patch }));
    next();
  };

  const results = useMemo(() => {
    if (step < STEPS) return null;
    const all = scoreQuiz(programmes, a);
    const hits = all.filter((m) => m.reasons.some((r) => r.kind === "interest"));
    return { list: (hits.length ? hits : all).slice(0, 3), exact: hits.length >= 1 };
  }, [step, programmes, a]);

  const option = (key: string, icon: string, label: string, onClick: () => void, pressed?: boolean) => (
    <li key={key}>
      <button
        type="button"
        aria-pressed={pressed}
        onClick={onClick}
        className="quiz-option flex min-h-16 w-full items-center gap-3 rounded-2xl border-2 border-[var(--line)] bg-[var(--bg)] px-4 py-3 text-left text-lg font-semibold text-[var(--fg)] hover:border-[var(--fg)] aria-pressed:border-[#623562] aria-pressed:bg-[#ecd2f3] aria-pressed:text-[#1a1018]"
      >
        <span aria-hidden="true" className="text-2xl">
          {icon}
        </span>
        {label}
      </button>
    </li>
  );

  const reason = (r: Reason) =>
    r.kind === "interest" ? `${INTEREST_ICON[r.interest]} ${t(`interests.${r.interest}`)}` : r.kind === "subject" ? t("why.subject") : r.kind === "budget" ? t("why.budget") : t("why.length");

  return (
    <div ref={top} tabIndex={-1} className="scroll-mt-24 outline-none">
      {step < STEPS ? (
        <>
          <div className="flex items-center justify-between gap-4 text-sm font-semibold">
            <span>{t("level", { n: step + 1, total: STEPS })}</span>
            {step > 0 ? (
              <button type="button" onClick={() => go(step - 1)} className="inline-flex min-h-11 items-center underline underline-offset-4">
                ← {t("back")}
              </button>
            ) : null}
          </div>
          <div aria-hidden="true" className="mt-3 h-2 overflow-hidden rounded-full bg-[var(--line-subtle)]">
            <div className="h-full rounded-full bg-[#623562] transition-[width] duration-500" style={{ width: `${(step / STEPS) * 100}%` }} />
          </div>
          <fieldset className="mt-8">
            <legend className="grail-num text-[clamp(1.8rem,4vw,3rem)] leading-tight uppercase">{t(`q${(step + 1) as 1 | 2 | 3 | 4 | 5}`)}</legend>
            {step === 1 ? <p className="mt-2 text-[var(--fg-muted)]">{t("pickTwo")}</p> : null}
            <ul className={`mt-6 grid gap-3 ${step === 1 ? "sm:grid-cols-2" : "sm:grid-cols-2 lg:max-w-3xl"}`}>
              {step === 0 ? [option("UG", "🎓", t("ug"), () => set({ level: "UG" })), option("PG", "📜", t("pg"), () => set({ level: "PG" }))] : null}
              {step === 1
                ? (Object.keys(INTERESTS) as Interest[]).map((i) =>
                    option(
                      i,
                      INTEREST_ICON[i],
                      t(`interests.${i}`),
                      () =>
                        setA((x) => ({
                          ...x,
                          interests: x.interests.includes(i) ? x.interests.filter((y) => y !== i) : [...x.interests.slice(-1), i],
                        })),
                      a.interests.includes(i),
                    ),
                  )
                : null}
              {step === 2 ? SUBJECTS.map((s) => option(s.id, s.icon, t(`subjects.${s.id}`), () => set({ subject: s.id }))) : null}
              {step === 3 ? BUDGETS.map((b) => option(String(b.id), b.icon, t(`budgets.${b.id}`), () => set({ budget: b.id }))) : null}
              {step === 4 ? LENGTHS.map((l) => option(l.id, l.icon, t(`lengths.${l.id}`), () => set({ length: l.id }))) : null}
            </ul>
            {step === 1 ? (
              <button type="button" disabled={!a.interests.length} onClick={next} className="grail-cta mt-6 disabled:opacity-50">
                {t("next")} ▸
              </button>
            ) : null}
          </fieldset>
        </>
      ) : results ? (
        <div className="flex flex-col gap-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-sm font-semibold">{t("done")}</p>
              <h3 className="grail-num mt-1 text-[clamp(1.8rem,4vw,3rem)] leading-tight uppercase">{t("resultsTitle")}</h3>
              {!results.exact ? <p className="mt-2 text-[var(--fg-muted)]">{t("noExact")}</p> : null}
            </div>
            <button type="button" onClick={() => go(0)} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
              ↺ {t("again")}
            </button>
          </div>
          <ol className="grid gap-4 lg:grid-cols-3">
            {results.list.map((m, i) => {
              const p = programmes.find((x) => x.slug === m.slug)!;
              return (
                <li key={m.slug} className={`grail-paper flex flex-col gap-3 p-6 ${i === 0 ? "ring-4 ring-[#623562]" : ""}`}>
                  <p className="text-xs font-semibold tracking-wide text-[var(--fg-muted)] uppercase">{i === 0 ? t("best") : t("alsoFits", { n: i + 1 })}</p>
                  <h4 className="text-2xl leading-snug font-semibold">
                    <Link href={`/programmes/${p.slug}`} className="text-[var(--fg)]">
                      {p.name}
                    </Link>
                  </h4>
                  <p className="text-sm text-[var(--fg-muted)]">{[p.collegeName, p.duration].filter(Boolean).join(" · ")}</p>
                  {m.reasons.length ? (
                    <ul aria-label={t("whyLabel")} className="flex flex-wrap gap-2">
                      {m.reasons.map((r, k) => (
                        <li key={k} className="rounded-full bg-[#ecd2f3] px-3 py-1 text-xs font-semibold text-[#1a1018]">
                          {reason(r)}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  <p className="font-semibold">{p.feeLabel ?? t("feeAsk")}</p>
                  {p.eligibility ? (
                    <details className="text-sm">
                      <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold">{t("eligibility")}</summary>
                      <p className="text-[var(--fg-muted)]">{p.eligibility}</p>
                    </details>
                  ) : null}
                  <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line-subtle)] pt-3">
                    <Link href={`/programmes/${p.slug}`} className="inline-flex min-h-11 items-center font-semibold">
                      {t("open")} →
                    </Link>
                    <SaveHeart kind="p" slug={p.slug} name={p.name} />
                  </div>
                </li>
              );
            })}
          </ol>
          <div className="flex flex-wrap gap-3">
            {results.list.length >= 2 ? (
              <Link href={compareHref(results.list.map((m) => m.slug))} className="grail-cta">
                {t("compare")}
              </Link>
            ) : null}
            <Link href="/shortlist" className="inline-flex min-h-12 items-center rounded-full border border-[var(--line)] px-6 font-semibold text-[var(--fg)] no-underline hover:border-[var(--fg)]">
              ♡ {t("toShortlist")}
            </Link>
          </div>
          <p className="text-sm text-[var(--fg-muted)]">{t("note")}</p>
        </div>
      ) : null}
    </div>
  );
}
