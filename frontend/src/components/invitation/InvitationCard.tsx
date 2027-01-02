import type { ReactNode } from 'react';
import { lookOf } from '@/lib/invitation-art';
import { DesignPicture } from './DesignPicture';

/** Everything an invitation says, ready to show. */
export interface InvitationFace {
  /** Key of the design (shared/src/catalog/invitation.ts). */
  design: string;
  title: string;
  intro: string;
  /** The greeting with the guest's name in it. */
  greeting: string;
  message: string;
  date: string | null;
  time: string | null;
  place: string | null;
  pictureUrl: string | null;
}

/** The word lengths the stylesheet has a size for. Words of up to six letters fit every design as it is. */
const WORD_STEPS = [7, 8, 9, 10, 11, 12, 14, 16, 18, 20, 24] as const;

/**
 * How long the longest word of a title is, so that its size lets the word stand on one line. Ethiopic letters are
 * wider than Latin ones; a line of Chinese or Japanese may end after any letter, so there every letter is a word.
 */
function longestWord(title: string): number | undefined {
  const lengths = title.split(/\s+|(?<=[-–—\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])/u).map((word) => Array.from(word).reduce((n, letter) => n + (/\p{Script=Ethiopic}/u.test(letter) ? 1.5 : 1), 0));
  const longest = Math.max(...lengths);
  return longest <= 6 ? undefined : WORD_STEPS.find((step) => step >= longest) ?? 24;
}

/** Which letters a title needs: more than every typeface has (Ł, ş, Ж), or those of a script that is neither slanted nor set tightly (Arabic, Hebrew, Devanagari, Han, Ethiopic). */
function lettersOf(title: string): 'extended' | 'other' | undefined {
  if (/(?![\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}])\p{L}/u.test(title)) return 'other';
  return /(?![A-Za-zÀ-ÿŒœı])\p{L}/u.test(title) ? 'extended' : undefined;
}

/**
 * One invitation, in its own design: a front, which is a picture with the title set into it, and the letter inside.
 * The same card is the small picture in the design list (`still`: the front alone), the live preview in the editor
 * and, as a whole page (`page`), what a guest opens. On the front everything is sized from the front itself.
 */
export function InvitationCard({ face, still = false, page = false, heading: Heading = 'h2', children }: {
  face: InvitationFace;
  still?: boolean;
  page?: boolean;
  heading?: 'h1' | 'h2';
  /** What follows the letter on the same paper: the guest's answer. */
  children?: ReactNode;
}) {
  const { light } = lookOf(face.design);
  const facts = [
    { label: 'Date', value: face.date },
    { label: 'Time', value: face.time },
    { label: 'Place', value: face.place },
  ].filter((f) => f.value);
  return (
    <article className={`inv${still ? ' inv--still' : ''}${page ? ' inv--page' : ''}`} data-design={face.design} data-long={face.title.length > 26 || undefined} data-word={longestWord(face.title)} data-letters={lettersOf(face.title)}>
      <div className="inv__front">
        <div className="inv__plate" aria-hidden="true">
          <DesignPicture design={face.design} sizes={still ? '15rem' : page ? '(min-width: 40rem) and (min-aspect-ratio: 1/1) max(46vw, 67vh), max(100vw, 67vh)' : '27rem'} />
          {light && !still && <span className={`inv__light inv__light--${light}`} />}
        </div>
        <header className="inv__head">
          <p className="inv__intro" dir="auto">{face.intro}</p>
          <Heading className="inv__title" dir="auto">{face.title}</Heading>
          {face.date && <p className="inv__when" aria-hidden="true">{face.date.replace(/^\p{L}+, /u, '')}</p>}
        </header>
      </div>
      {!still && (
        <div className="inv__inside">
          <div className="inv__sheet">
            <div className="inv__letter">
              <p className="inv__greeting" dir="auto">{face.greeting}</p>
              <p className="inv__message" dir="auto">{face.message}</p>
            </div>
            {face.pictureUrl && <figure className="inv__picture"><img src={face.pictureUrl} alt="" /></figure>}
            {facts.length > 0 && (
              <dl className="inv__facts">
                {facts.map((f) => <div key={f.label} data-fact={f.label}><dt>{f.label}</dt><dd dir="auto">{f.value}</dd></div>)}
              </dl>
            )}
            {children}
          </div>
        </div>
      )}
    </article>
  );
}
