import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";
import { GrailChapter, GrailHero, GrailPage } from "@/components/grail/GrailPage";
import { ProgrammeQuiz, type QuizCard } from "@/components/quiz/ProgrammeQuiz";
import { getContent } from "@/lib/content";
import type { Locale } from "@/lib/i18n";
import { isTodo } from "@/lib/todo";
import { alternatesFor, socialFor } from "@/lib/page-metadata";

type Params = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Quiz" });
  return {
    title: `${t("title")} — SRMIST`,
    description: t("intro"),
    alternates: alternatesFor(locale, "/quiz"),
    ...socialFor(locale, { title: t("title"), description: t("intro"), path: "/quiz" }),
  };
}

/** "Which programme fits you?": five quick answers, scored in the browser against the programme pages' own data. */
export default async function QuizPage({ params }: Params) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Quiz");
  const p = await getTranslations("Pages");
  const f = await getTranslations("Pages.finder");
  const { programmes, getCollege } = getContent(locale);
  const inr = new Intl.NumberFormat("en-IN");
  const all = await getMessages();

  const cards: QuizCard[] = programmes.map((x) => {
    const fee = typeof x.feesPerYearINR === "number" ? x.feesPerYearINR : null;
    const years = typeof x.durationYears === "number" ? x.durationYears : null;
    return {
      slug: x.slug,
      name: x.name,
      college: x.college,
      collegeName: getCollege(x.college)?.name ?? "",
      level: x.level,
      tags: x.tags,
      fee,
      years,
      feeLabel: fee ? f("perYear", { amount: inr.format(fee) }) : null,
      duration: years ? p("years", { count: years }) : null,
      eligibility: isTodo(x.eligibility) ? "" : x.eligibility,
    };
  });

  return (
    <GrailPage>
      <GrailHero kicker={t("kicker")} title={t("title")} lead={<p>{t("intro")}</p>} />
      <GrailChapter tone="light" kicker={t("kicker")} level={2} title={t("playTitle")} titleId="quiz-play">
        {/* The quiz's words go to the browser only on this page (the layout sends a small common set). */}
        <NextIntlClientProvider messages={{ Quiz: all.Quiz, Shortlist: all.Shortlist }}>
          <ProgrammeQuiz programmes={cards} />
        </NextIntlClientProvider>
      </GrailChapter>
    </GrailPage>
  );
}
