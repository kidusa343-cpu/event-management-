'use client';

import { useEffect, useRef, useState } from 'react';
import { ROUTES, apiPath, type PublicInvitation } from '@event-platform/shared';
import { faceOfPublic } from '@/lib/invitation';
import { rememberAnswer } from '@/lib/remembered-answer';
import { InvitationCard } from './InvitationCard';
import { InvitationStage } from './InvitationStage';
import { ReplyCard } from './ReplyCard';

/** A guest's invitation: the cover they open, the card, and the answer they send back. */
export function PublicInvitationView({ token, invitation }: { token: string; invitation: PublicInvitation }) {
  /** After an answer: how it was noted, and the guest's own link where they came by the shared one. */
  const [noted, setNoted] = useState<{ token: string; invitation: PublicInvitation } | null>(null);
  const [opened, setOpened] = useState(false);
  const [inView, setInView] = useState(false);
  const reply = useRef<HTMLDivElement>(null);
  const now = noted ?? { token, invitation };
  const { kind, design, picture, guest, closed } = now.invitation;
  const waiting = !closed && (!guest || guest.rsvp === 'PENDING');

  // On a phone the answer is below the card: a button leads there until it is on the screen.
  useEffect(() => {
    if (!opened || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry!.isIntersecting));
    observer.observe(reply.current!);
    return () => observer.disconnect();
  }, [opened]);

  function onAnswered(next: { token: string; invitation: PublicInvitation }) {
    setNoted(next);
    if (next.token === now.token) return;
    // From here on this page is the guest's own: loading it again shows their answer, not an empty form.
    rememberAnswer(now.token, next.token);
    window.history.replaceState(null, '', `/rsvp/${next.token}`);
  }

  return (
    <div className="inv-room inv-light inv-room--guest" data-kind={kind} data-design={design}>
      <div className="inv-room__card">
        <InvitationStage kind={kind} title={now.invitation.title} guestName={invitation.guest?.name ?? null} onOpened={() => setOpened(true)}>
          <InvitationCard heading="h1" face={faceOfPublic(now.invitation, picture && `${apiPath(ROUTES.rsvp.picture(now.token))}?v=${picture}`)} />
        </InvitationStage>
      </div>
      <div className="inv-room__reply" id="reply" ref={reply} inert={!opened}>
        <ReplyCard token={now.token} invitation={now.invitation} joined={noted !== null && noted.token !== token} onAnswered={onAnswered} />
      </div>
      {opened && waiting && !inView && <a className="inv-room__answer" href="#reply">Answer the invitation</a>}
    </div>
  );
}
