import type { ReactNode } from 'react';
import type { InvitationKind } from '@event-platform/shared';
import { initialsOf, times } from './art/kit';

/**
 * What an invitation arrives in. Each kind of event is opened in its own way: an envelope with a wax seal, a
 * ring box, a present, an album, a diploma, a ticket that tears … The pieces are HTML so that they turn in real
 * 3D; styles/invitation-covers.css moves them when the stage's `data-state` becomes "opening".
 */
const pieces = (n: number) => times(n, (i) => <i key={i} />);

const OBJECTS: Readonly<Record<InvitationKind, (title: string) => ReactNode>> = {
  WEDDING: (title) => (
    <span className="cv-envelope">
      <span className="cv-envelope__back" />
      <span className="cv-envelope__card" />
      <span className="cv-envelope__front" />
      <span className="cv-envelope__flap"><span /><span /></span>
      <span className="cv-envelope__seal">{initialsOf(title).filter(Boolean).join('')}</span>
    </span>
  ),
  ENGAGEMENT: () => (
    <span className="cv-box">
      <span className="cv-box__base" />
      <span className="cv-box__ring"><i /></span>
      <span className="cv-box__front" />
      <span className="cv-box__lid" />
    </span>
  ),
  ANNIVERSARY: (title) => (
    <span className="cv-album">
      <span className="cv-album__page" />
      <span className="cv-album__leaf" />
      <span className="cv-album__cover"><span>{initialsOf(title).filter(Boolean).join(' & ')}</span></span>
    </span>
  ),
  BIRTHDAY: () => (
    <span className="cv-gift">
      <span className="cv-gift__burst">{pieces(16)}</span>
      <span className="cv-gift__box" />
      <span className="cv-gift__lid"><i /><i /></span>
    </span>
  ),
  GRADUATION: () => (
    <span className="cv-scroll">
      <span className="cv-scroll__paper" />
      <span className="cv-scroll__roll" />
      <span className="cv-scroll__roll" />
      <span className="cv-scroll__ribbon"><i /><i /></span>
    </span>
  ),
  CONCERT: (title) => (
    <span className="cv-ticket">
      <span className="cv-ticket__half"><b>Admit one</b><span>{title}</span></span>
      <span className="cv-ticket__half"><b>Live</b></span>
    </span>
  ),
  CORPORATE: () => <span className="cv-blinds">{pieces(6)}</span>,
  GATHERING: () => (
    <span className="cv-door">
      <span className="cv-door__light" />
      <span className="cv-door__leaf" />
      <span className="cv-door__leaf" />
    </span>
  ),
  PARTY: () => <span className="cv-curtain"><i /><i /></span>,
  TRIP: () => (
    <span className="cv-window">
      <span className="cv-window__sky"><i /><i /></span>
      <span className="cv-window__shade" />
      <span className="cv-window__frame" />
    </span>
  ),
  OCCASION: () => (
    <span className="cv-parcel">
      <span className="cv-parcel__inside" />
      <span className="cv-parcel__flap" />
      <span className="cv-parcel__flap" />
      <span className="cv-parcel__bow"><i /><i /><b /></span>
    </span>
  ),
};

export function CoverObject({ kind, title }: { kind: InvitationKind; title: string }) {
  return <span className="inv-cover__object" aria-hidden="true">{OBJECTS[kind](title)}</span>;
}
