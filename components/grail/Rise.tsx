import { Fragment } from "react";

const LATIN = /^[\x20-\x7e₹’'…]+$/;

/** Widths of the display serif's capitals, figures and marks, in hundredths of an em (measured in the browser). */
const CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789&.,'’?!-:₹";
const WIDTHS = [
  67, 64, 71, 80, 60, 56, 82, 78, 30, 30, 72, 55, 94, 72, 87, 58, 86, 64, 50, 68, 71, 67, 99, 70, 63, 56, 65, 32, 49, 52, 59, 54, 61, 50, 61,
  60, 75, 24, 21, 18, 18, 44, 22, 30, 22, 69,
];
const width = (ch: string) => WIDTHS[CHARS.indexOf(ch)] ?? 75;

/** How wide a word is set, in em (with a little to spare). Tamil and Devanagari: about 0.55em a character. */
const wordEm = (word: string) =>
  LATIN.test(word) ? ([...word.toUpperCase()].reduce((sum, ch) => sum + width(ch), 0) / 100) * 1.04 : [...word].length * 0.55;

/**
 * A display headline whose letters rise into place one after another ("rise", 620 ms, staggered).
 * Latin words are split into letters; Tamil and Devanagari move a whole word at a time, because splitting their
 * letters would break the script. The text stays plain in the DOM, so screen readers read it normally.
 * `onLoad` animates at once (the hero); otherwise GrailMotion starts it when the heading scrolls into view.
 */
export function Rise({
  as: Tag = "h2",
  text,
  id,
  className = "",
  onLoad = false,
  style,
}: {
  as?: "h1" | "h2" | "h3";
  text: string;
  id?: string;
  className?: string;
  onLoad?: boolean;
  style?: React.CSSProperties;
}) {
  let i = 0;
  const words = text.split(" ");
  // How wide the longest word runs, in em: on a phone the whole heading shrinks until that word fits on one line.
  const fit = Math.max(...words.map(wordEm));
  return (
    <Tag id={id} style={style} data-rise={onLoad ? "load" : ""} className={`grail-display ${className}`}>
      <span className="grail-fit" style={{ "--fit": fit.toFixed(2) } as React.CSSProperties}>
        {words.map((word, w) => (
          <Fragment key={w}>
            <span className="grail-word">
              {LATIN.test(word)
                ? [...word].map((ch, c) => (
                    <span key={c} className="grail-letter" style={{ "--i": i++ } as React.CSSProperties}>
                      {ch}
                    </span>
                  ))
                : (
                    <span className="grail-letter" style={{ "--i": (i += 3) } as React.CSSProperties}>
                      {word}
                    </span>
                  )}
            </span>
            {w < words.length - 1 ? " " : null}
          </Fragment>
        ))}
      </span>
    </Tag>
  );
}
