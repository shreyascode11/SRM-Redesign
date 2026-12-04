/**
 * The programme quiz: five quick answers → the three programmes that fit best, each with the reasons. A pure
 * module: it only reads what the programme pages publish (tags, college, level, fees, duration), so it runs in the
 * browser with no server. Subjects are a soft hint, never a filter: every result shows SRM's own eligibility line.
 */
export type QuizProgramme = { slug: string; college: string; level: string; tags: string[]; fee: number | null; years: number | null };

/** What you enjoy → the programme tags that match it. */
export const INTERESTS = {
  code: ["computers", "coding", "software", "programming", "apps", "it", "ai", "data", "machine learning", "computer science", "web", "data science", "analytics", "cyber security"],
  machines: ["mechanical", "machines", "robots", "robotics", "automation", "drones", "cars", "vehicles", "automobile", "racing", "aerospace", "aircraft", "space", "rockets", "manufacturing", "engines"],
  electronics: ["electronics", "chips", "vlsi", "embedded", "iot", "hardware", "electrical", "power", "energy", "renewable", "solar", "ev", "wireless", "communication"],
  healing: ["medicine", "doctor", "health", "hospital", "medical", "surgery", "dental", "dentist", "nursing", "nurse", "care", "pharmacy", "clinical", "drugs"],
  law: ["law", "lawyer", "legal", "justice", "court", "politics", "corporate law"],
  business: ["business", "management", "marketing", "finance", "startup", "entrepreneur", "leadership", "commerce", "mba"],
  design: ["design", "architecture", "architect", "buildings", "drawing", "creative", "product design", "ux", "art", "interior", "construction", "cities", "civil", "bridges", "infrastructure"],
  nature: ["agriculture", "farming", "food", "plants", "environment", "rural", "horticulture", "gardening", "landscape", "sustainability"],
  biology: ["biology", "biotechnology", "genetics", "bioinformatics", "lab", "chemistry"],
  media: ["journalism", "media", "film", "writing", "news", "communication"],
} as const;
export type Interest = keyof typeof INTERESTS;

/** Class 12 subjects → the colleges whose programmes usually ask for them (a hint; eligibility is shown to check). */
const SUBJECT_COLLEGES: Record<Subject, string[]> = {
  pcm: ["engineering", "architecture", "science-humanities"],
  pcb: ["medicine", "dental", "pharmacy", "nursing", "agriculture"],
  commerce: ["management", "law"],
  arts: ["law", "science-humanities", "architecture"],
  unsure: [],
};
export type Subject = "pcm" | "pcb" | "commerce" | "arts" | "unsure";
/** Biotechnology takes Biology students too (SRM's B.Tech eligibility lists it). */
const SUBJECT_TAGS: Partial<Record<Subject, string[]>> = { pcb: ["biotechnology"] };

export type Budget = 150000 | 300000 | 500000 | 0;
export type Length = "short" | "four" | "long" | "any";

export type Answers = { level: "UG" | "PG"; interests: Interest[]; subject: Subject; budget: Budget; length: Length };
export type Reason = { kind: "interest"; interest: Interest } | { kind: "subject" } | { kind: "budget" } | { kind: "length" };
export type Match = { slug: string; score: number; reasons: Reason[] };

const fitsLength = (years: number | null, length: Length) =>
  years === null || length === "any" ? null : length === "short" ? years <= 3 : length === "four" ? years === 4 : years >= 5;

/** Every programme at your level, best fit first. */
export function scoreQuiz(all: QuizProgramme[], a: Answers): Match[] {
  return all
    .filter((p) => p.level === a.level)
    .map((p) => {
      const reasons: Reason[] = [];
      let score = 0;
      for (const i of a.interests) {
        const hits = p.tags.filter((t) => (INTERESTS[i] as readonly string[]).includes(t)).length;
        if (hits) {
          score += 2 + Math.min(hits, 4) * 0.5;
          reasons.push({ kind: "interest", interest: i });
        }
      }
      if (SUBJECT_COLLEGES[a.subject].includes(p.college) || SUBJECT_TAGS[a.subject]?.some((t) => p.tags.includes(t))) {
        score += 1.5;
        reasons.push({ kind: "subject" });
      }
      // Fees SRM hasn't published (MBBS) never count against a programme.
      if (a.budget && p.fee !== null) {
        if (p.fee <= a.budget) {
          score += 1;
          reasons.push({ kind: "budget" });
        } else score -= 1.5 * Math.min(2, (p.fee - a.budget) / a.budget + 0.5);
      }
      const len = fitsLength(p.years, a.length);
      if (len === true) {
        score += 0.75;
        reasons.push({ kind: "length" });
      } else if (len === false) score -= 0.5;
      return { slug: p.slug, score, reasons };
    })
    .sort((x, y) => y.score - x.score);
}
