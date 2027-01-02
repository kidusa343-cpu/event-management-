import { initialsOf, lookOf } from '@/lib/invitation-art';

/** The wax seal of a design with the initials of the event pressed into it; blank when there is no event. */
export function Seal({ design, title }: { design: string; title: string | null }) {
  const { seal } = lookOf(design);
  return (
    <span className="inv-seal" data-wax={seal} aria-hidden="true">
      <img src={`/invitations/seal-${seal}.webp`} alt="" decoding="async" draggable={false} />
      {title !== null && <span>{initialsOf(title).filter(Boolean).join('')}</span>}
    </span>
  );
}
