import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { GrailChapter, GrailHero, GrailPage } from "@/components/grail/GrailPage";
import { ShortlistView, type ShortHostel, type ShortProgramme } from "@/components/shortlist/ShortlistView";
import { getContent } from "@/lib/content";
import { hostels, type HostelBlock } from "@/lib/hostels";
import type { Locale } from "@/lib/i18n";
import { alternatesFor, socialFor } from "@/lib/page-metadata";

type Params = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Shortlist" });
  return {
    title: `${t("title")} — SRMIST`,
    description: t("intro"),
    alternates: alternatesFor(locale, "/shortlist"),
    ...socialFor(locale, { title: t("title"), description: t("intro"), path: "/shortlist" }),
    // Each list is personal; the page itself isn't worth a search result.
    robots: { index: false },
  };
}

/**
 * Your shortlist: the programmes and hostels you've saved with ♡ (kept on your device), or a list someone shared
 * with you as a link. Every fact on it comes from the programme and hostel pages; nothing new.
 */
export default async function ShortlistPage({ params }: Params) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Shortlist");
  const p = await getTranslations("Pages");
  const f = await getTranslations("Pages.finder");
  const h = await getTranslations("Hostels");
  const { programmes, getCollege } = getContent(locale);
  const inr = new Intl.NumberFormat("en-IN");

  const progs: ShortProgramme[] = programmes.map((x) => {
    const fee = typeof x.feesPerYearINR === "number" ? x.feesPerYearINR : null;
    const years = typeof x.durationYears === "number" ? x.durationYears : null;
    return {
      slug: x.slug,
      name: x.name,
      college: getCollege(x.college)?.name ?? "",
      facts: [x.level === "UG" ? f("ug") : f("pg"), years ? p("years", { count: years }) : null].filter((s): s is string => !!s).join(" · "),
      fee: fee ? f("perYear", { amount: inr.format(fee) }) : null,
      total: fee && years ? t("total", { amount: inr.format(fee * years), years }) : null,
    };
  });
  const block = (b: HostelBlock, group: string): ShortHostel => ({
    slug: b.slug,
    name: b.name,
    group,
    facts: [b.ac ? h(`block.${b.ac}`) : null, b.washroom ? h(`block.washroom.${b.washroom}`) : null, b.sharing ? h("block.sharing", { n: b.sharing }) : null]
      .filter((s): s is string => !!s)
      .join(" · "),
  });
  const hs = [
    ...hostels.women.map((b) => block(b, h("sections.women"))),
    ...hostels.men.map((b) => block(b, h("sections.men"))),
    ...hostels.international.map((b) => block(b, h("sections.international"))),
  ];

  return (
    <GrailPage>
      <GrailHero kicker={t("kicker")} title={t("title")} lead={<p>{t("intro")}</p>} />
      <GrailChapter tone="light" kicker={t("kicker")} level={2} title={t("listTitle")} titleId="shortlist-list">
        <ShortlistView programmes={progs} hostels={hs} />
      </GrailChapter>
    </GrailPage>
  );
}
