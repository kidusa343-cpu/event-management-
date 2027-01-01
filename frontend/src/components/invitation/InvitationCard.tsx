import { useId } from 'react';
import { DRAWINGS } from './art';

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

/** How long the longest word of a title is, so that its size lets the word stand on one line. Ethiopic letters are wider than Latin ones. */
function longestWord(title: string): number | undefined {
  const lengths = title.split(/\s+|(?<=[-–—])/).map((word) => Array.from(word).reduce((n, letter) => n + (/\p{Script=Ethiopic}/u.test(letter) ? 1.5 : 1), 0));
  const longest = Math.max(...lengths);
  return longest <= 6 ? undefined : WORD_STEPS.find((step) => step >= longest) ?? 24;
}

/**
 * One invitation, in its own design. The same card is the small picture in the design list, the live preview
 * in the editor and the invitation a guest opens: its type and drawings are sized from the card's own width.
 */
export function InvitationCard({ face, still = false, heading: Heading = 'h2' }: { face: InvitationFace; still?: boolean; heading?: 'h1' | 'h2' }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const { Back, Art, Foot } = DRAWINGS[face.design] ?? {};
  const art = { uid, title: face.title };
  const facts = [
    { label: 'Date', value: face.date },
    { label: 'Time', value: face.time },
    { label: 'Place', value: face.place },
  ].filter((f) => f.value);
  return (
    <article className={`inv${still ? ' inv--still' : ''}`} data-design={face.design} data-long={face.title.length > 26 || undefined} data-word={longestWord(face.title)}>
      <div className="inv__page">
        {Back && <div className="inv__back" aria-hidden="true"><Back {...art} /></div>}
        {Art && <div className="inv__art" aria-hidden="true"><Art {...art} /></div>}
        <header className="inv__head">
          <p className="inv__intro">{face.intro}</p>
          <Heading className="inv__title">{face.title}</Heading>
        </header>
        <div className="inv__letter">
          <p className="inv__greeting">{face.greeting}</p>
          <p className="inv__message">{face.message}</p>
        </div>
        {face.pictureUrl && <figure className="inv__picture"><img src={face.pictureUrl} alt="" /></figure>}
        {facts.length > 0 && (
          <dl className="inv__facts">
            {facts.map((f) => <div key={f.label} data-fact={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}
          </dl>
        )}
        {Foot && <div className="inv__foot" aria-hidden="true"><Foot {...art} /></div>}
      </div>
    </article>
  );
}
