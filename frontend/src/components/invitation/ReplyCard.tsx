'use client';

import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import { ROUTES, invitationAnswerSchema, type GuestAnswer, type PublicInvitation } from '@event-platform/shared';
import { ApiError, apiRequest, userMessageFor } from '@/lib/api-client';
import { copyText } from '@/lib/copy';
import { lookOf } from '@/lib/invitation-art';
import { rememberedAnswer } from '@/lib/remembered-answer';
import { Seal } from './Seal';

const ANSWERS: readonly { value: GuestAnswer; label: string; means: string; noted: string }[] = [
  { value: 'ATTENDING', label: 'Accept', means: 'with pleasure', noted: 'You are coming' },
  { value: 'MAYBE', label: 'Maybe', means: 'not sure yet', noted: 'You are not sure yet' },
  { value: 'DECLINED', label: 'Decline', means: 'with regret', noted: 'You cannot come' },
];
const others = (n: number) => (n === 0 ? 'Just me' : n === 1 ? 'One more person' : `${n} more people`);

function messageFor(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'NOT_FOUND') return 'This invitation is not available any more. Please ask your host for a new link.';
    if (error.code === 'CONFLICT') return error.message;
    if (error.code === 'VALIDATION_ERROR') return error.details?.[0]?.message ?? 'Please check your answer and send it again.';
  }
  return userMessageFor(error);
}

interface Props {
  token: string;
  invitation: PublicInvitation;
  /** The guest has just joined through the shared link, and this is their own one now. */
  joined: boolean;
  onAnswered: (next: { token: string; invitation: PublicInvitation }) => void;
}

/** The answer at the foot of the letter: accept, maybe or decline, and what the host needs to know. */
export function ReplyCard({ token, invitation, joined, onAnswered }: Props) {
  const { guest, closed } = invitation;
  const noted = ANSWERS.find((a) => a.value === guest?.rsvp);
  const [changing, setChanging] = useState(false);
  const [sent, setSent] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);

  // The form is gone after sending: reading goes on at the confirmation.
  useEffect(() => {
    if (sent) heading.current?.focus();
  }, [sent]);

  return (
    <section className="inv-reply" aria-label="Your answer">
      {closed ? (
        <>
          <h2>This event has taken place</h2>
          <p>{noted ? `Your answer was: ${noted.label}.` : 'Answers can no longer be sent.'}</p>
        </>
      ) : noted && guest && !changing ? (
        <>
          <Seal key={noted.value} design={invitation.design} title={invitation.title} />
          <h2 ref={heading} tabIndex={-1}>{noted.noted}</h2>
          <p>{noted.value === 'DECLINED' ? `Thank you for letting your host know, ${guest.name}.` : `Thank you, ${guest.name}. Your host can see your answer.`}</p>
          {(guest.plusOnes > 0 || guest.dietary) && (
            <dl>
              {guest.plusOnes > 0 && <div><dt>With you</dt><dd>{others(guest.plusOnes)}</dd></div>}
              {guest.dietary && <div><dt>Dietary needs</dt><dd>{guest.dietary}</dd></div>}
            </dl>
          )}
          <p className="inv-reply__note">{joined ? 'This page is now yours alone. Keep its link to change your answer later.' : 'Plans change: open this link again any time before the event to change your answer.'}</p>
          <div className="inv-reply__row">
            <button type="button" className="button button--primary" onClick={() => { setChanging(true); setSent(false); }}>Change my answer</button>
            {joined && <CopyLink />}
          </div>
        </>
      ) : (
        <ReplyForm
          token={token}
          invitation={invitation}
          onSent={(next) => {
            onAnswered(next);
            setChanging(false);
            setSent(true);
          }}
        />
      )}
    </section>
  );
}

function ReplyForm({ token, invitation, onSent }: { token: string; invitation: PublicInvitation; onSent: Props['onAnswered'] }) {
  const { guest, question, plusOnesAllowed, askDietary } = invitation;
  const [answer, setAnswer] = useState<GuestAnswer | null>(guest && guest.rsvp !== 'PENDING' ? guest.rsvp : null);
  const [name, setName] = useState(guest?.name ?? '');
  const [plusOnes, setPlusOnes] = useState(guest?.plusOnes ?? 0);
  const [dietary, setDietary] = useState(guest?.dietary ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const before = useSyncExternalStore(() => () => undefined, () => (guest ? null : rememberedAnswer(token)), () => null);
  const asksName = !guest || guest.mayRename;
  const coming = answer !== null && answer !== 'DECLINED';

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!answer) return setError('Choose Accept, Maybe or Decline.');
    if (asksName && !name.trim()) return setError('Please tell us your name.');
    setBusy(true);
    setError(null);
    try {
      onSent(await apiRequest('POST', ROUTES.rsvp.invitation(token), {
        body: { answer, ...(asksName ? { name: name.trim() } : {}), plusOnes: coming ? plusOnes : 0, dietary: coming && askDietary ? dietary.trim() || null : null },
        schema: invitationAnswerSchema,
      }));
    } catch (cause) {
      setError(messageFor(cause));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate data-wax={lookOf(invitation.design).seal}>
      {before && <p className="inv-reply__note">You have answered from this device before. <a href={`/rsvp/${before}`}>See or change that answer</a>, or answer for somebody else here.</p>}
      <fieldset>
        <legend>{question}</legend>
        <div className="inv-reply__answers">
          {ANSWERS.map((a) => (
            <label key={a.value}>
              <input type="radio" name="answer" value={a.value} checked={answer === a.value} onChange={() => { setAnswer(a.value); setError(null); }} />
              <span><b>{a.label}</b> <small>{a.means}</small><i aria-hidden="true" /></span>
            </label>
          ))}
        </div>
      </fieldset>
      {asksName && <div className="field"><label htmlFor="rsvp-name">Your name</label><input id="rsvp-name" value={name} maxLength={120} autoComplete="name" onChange={(e) => setName(e.target.value)} /></div>}
      {coming && plusOnesAllowed > 0 && (
        <div className="field">
          <label htmlFor="rsvp-plus">Who is coming with you?</label>
          <select id="rsvp-plus" value={plusOnes} onChange={(e) => setPlusOnes(Number(e.target.value))}>
            {Array.from({ length: plusOnesAllowed + 1 }, (_, n) => <option key={n} value={n}>{others(n)}</option>)}
          </select>
        </div>
      )}
      {coming && askDietary && <div className="field"><label htmlFor="rsvp-diet">Dietary needs (if any)</label><input id="rsvp-diet" value={dietary} maxLength={300} placeholder="Vegetarian, halal, an allergy…" onChange={(e) => setDietary(e.target.value)} /></div>}
      {error && <p className="field-error" role="alert">{error}</p>}
      <button type="submit" className="button button--primary" disabled={busy}>{busy ? 'Sending…' : 'Send my answer'}</button>
    </form>
  );
}

function CopyLink() {
  const [copied, setCopied] = useState<boolean | null>(null);
  return (
    <>
      <button type="button" className="button button--ghost" onClick={async () => setCopied(await copyText(window.location.href))}>Copy my link</button>
      <span role="status">{copied === null ? '' : copied ? 'Copied' : 'Copy it from the address bar instead'}</span>
    </>
  );
}
