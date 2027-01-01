'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { INVITATION_WORDS, LISTING_PHOTO_MIME_TYPES, designsFor, invitationWords, type GuestInvitation, type InvitationWord } from '@event-platform/shared';
import { useWorkspace } from '@/components/workspace/WorkspaceContext';
import { userMessageFor } from '@/lib/api-client';
import { faceFor } from '@/lib/invitation';
import { PhotoError, preparePhoto } from '@/lib/photo';
import { uploadFile, workspaceApi, workspaceMessageFor } from '@/lib/workspace-api';
import { FullDialog } from './FullDialog';
import { InvitationCard } from './InvitationCard';
import { InvitationPreview } from './InvitationPreview';

type Words = Record<InvitationWord, string>;
type Picture = { kind: 'none' } | { kind: 'saved'; id: string; url: string } | { kind: 'new'; file: File; url: string };

const wordsOf = (i: GuestInvitation): Words => {
  const w = invitationWords(i);
  return { ...w, time: w.time ?? '', place: w.place ?? '' };
};

/** Words that are still what the event says by itself are not the planner's own: they keep following the event. */
function ownWords(words: Words, automatic: GuestInvitation['automatic']): GuestInvitation['own'] {
  const own = {} as GuestInvitation['own'];
  for (const w of INVITATION_WORDS) {
    const text = words[w].trim();
    own[w] = text === (automatic[w] ?? '') || (w === 'title' && !text) ? null : text;
  }
  return own;
}

export function InvitationEditor({ invitation, sampleName, onClose }: { invitation: GuestInvitation; sampleName: string | null; onClose: () => void }) {
  const { workspace, save } = useWorkspace();
  const [design, setDesign] = useState(invitation.design);
  const [words, setWords] = useState<Words>(() => wordsOf(invitation));
  const [picture, setPicture] = useState<Picture>(invitation.picture ? { kind: 'saved', id: invitation.picture.id, url: invitation.picture.url } : { kind: 'none' });
  const [maxPlusOnes, setMaxPlusOnes] = useState(invitation.maxPlusOnes);
  const [askDietary, setAskDietary] = useState(invitation.askDietary);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [seen, setSeen] = useState(false);

  useEffect(() => (picture.kind === 'new' ? () => URL.revokeObjectURL(picture.url) : undefined), [picture]);

  const own = ownWords(words, invitation.automatic);
  const draft = { ...invitation, design, own };
  const pictureUrl = picture.kind === 'none' ? null : picture.url;
  const face = faceFor(draft, sampleName, pictureUrl);
  const changed =
    design !== invitation.design ||
    INVITATION_WORDS.some((w) => own[w] !== invitation.own[w]) ||
    (picture.kind === 'saved' ? picture.id : picture.kind === 'new' ? 'new' : null) !== (invitation.picture?.id ?? null) ||
    maxPlusOnes !== invitation.maxPlusOnes ||
    askDietary !== invitation.askDietary;

  const field = (w: InvitationWord) => ({ id: `inv-${w}`, value: words[w], onChange: (e: { target: { value: string } }) => setWords((all) => ({ ...all, [w]: e.target.value })) });

  async function choosePicture(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      const ready = new File([await preparePhoto(file)], file.name.replace(/\.[^.]*$/, '') + '.jpg', { type: 'image/jpeg' });
      setPicture({ kind: 'new', file: ready, url: URL.createObjectURL(ready) });
    } catch (e) {
      setError(e instanceof PhotoError ? e.message : 'That picture could not be opened. Try another one.');
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      let pictureId = picture.kind === 'saved' ? picture.id : null;
      if (picture.kind === 'new') {
        const file = await uploadFile(workspace.id, picture.file);
        pictureId = file.id;
        setPicture({ kind: 'saved', id: file.id, url: file.url }); // not sent again if the next step fails
      }
      await workspaceApi.saveGuestInvitation(workspace.id, { design, ...own, pictureId, maxPlusOnes, askDietary, version: invitation.version });
      void save(async () => true, { toast: 'Invitation saved' });
      onClose();
    } catch (cause) {
      setError(workspaceMessageFor(cause, userMessageFor));
      setBusy(false);
    }
  }

  function close() {
    if (!changed || window.confirm('Close without saving your changes?')) onClose();
  }

  return (
    <FullDialog label="Your invitation" className="ie" onClose={close}>
      <form className="ie__form" onSubmit={onSubmit}>
        <header className="ie__bar">
          <h2>Your invitation</h2>
          <div className="ie__actions">
            <button type="button" className="button button--ghost button--small" onClick={close}>Close</button>
            <button type="button" className="button button--ghost button--small" onClick={() => setSeen(true)}>See it as a guest</button>
            <button type="submit" className="button button--primary button--small" disabled={busy}>{busy ? 'Saving…' : 'Save invitation'}</button>
          </div>
          {error && <p className="field-error" role="alert">{error}</p>}
        </header>

        <fieldset className="ie__designs">
          <legend>Choose a design</legend>
          <div className="ie__choices">
            {designsFor(invitation.kind).map((d) => (
              <label key={d.key} className="ie-choice">
                <input type="radio" name="design" value={d.key} checked={design === d.key} onChange={() => setDesign(d.key)} />
                <span className="ie-choice__card" aria-hidden="true"><InvitationCard still face={faceFor({ ...draft, design: d.key }, sampleName, null)} /></span>
                <span className="ie-choice__name">{d.name}</span>
                <span className="ie-choice__blurb">{d.blurb}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="ie__fields">
          <fieldset className="ie__words">
            <legend>The words</legend>
            <div className="field"><label htmlFor="inv-title">Title</label><input {...field('title')} maxLength={120} placeholder={invitation.automatic.title} /></div>
            <div className="field"><label htmlFor="inv-intro">Line above the title</label><input {...field('intro')} maxLength={160} /></div>
            <div className="field">
              <label htmlFor="inv-greeting">Greeting</label>
              <input {...field('greeting')} maxLength={60} aria-describedby="inv-greeting-hint" />
              <p className="field-hint" id="inv-greeting-hint">Every guest’s own name follows it: “{face.greeting}”</p>
            </div>
            <div className="field"><label htmlFor="inv-message">Message</label><textarea {...field('message')} rows={5} maxLength={1200} /></div>
            <div className="field-row">
              <div className="field"><label htmlFor="inv-time">Time</label><input {...field('time')} maxLength={80} placeholder="18:00" /></div>
              <div className="field"><label htmlFor="inv-place">Place</label><input {...field('place')} maxLength={200} placeholder="Where guests should go" /></div>
            </div>
            <p className="field-hint">{face.date ? <>The date, {face.date}, comes from your event.</> : <>Your event has no date yet. Set it under “Edit details” and it appears here.</>}</p>
          </fieldset>

          <fieldset className="ie__words">
            <legend>A picture, if you like</legend>
            {pictureUrl && <img src={pictureUrl} alt="The picture on your invitation" className="ie__picture" />}
            <div className="ws-row">
              <label className="button button--ghost button--small ie__file">
                {pictureUrl ? 'Choose another picture' : 'Add a picture'}
                <input type="file" accept={LISTING_PHOTO_MIME_TYPES.join(',')} className="visually-hidden" onChange={(e) => { void choosePicture(e.target.files?.[0]); e.target.value = ''; }} />
              </label>
              {pictureUrl && <button type="button" className="link-button" onClick={() => setPicture({ kind: 'none' })}>Remove the picture</button>}
            </div>
          </fieldset>

          <fieldset className="ie__words">
            <legend>When guests answer</legend>
            <div className="field">
              <label htmlFor="inv-plus">Guests may bring</label>
              <select id="inv-plus" value={maxPlusOnes} onChange={(e) => setMaxPlusOnes(Number(e.target.value))}>
                {[...new Set([0, 1, 2, 3, 4, 5, 6, 8, 10, maxPlusOnes])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n === 0 ? 'Nobody else' : n === 1 ? 'One more person' : `Up to ${n} people`}</option>)}
              </select>
            </div>
            <label className="checkbox"><input type="checkbox" checked={askDietary} onChange={(e) => setAskDietary(e.target.checked)} /> Ask about dietary needs</label>
          </fieldset>
        </div>

        <section className="ie-preview" aria-label="Preview">
          <InvitationCard key={design} face={face} />
        </section>
      </form>
      {seen && <InvitationPreview kind={invitation.kind} face={face} guestName={sampleName} onClose={() => setSeen(false)} />}
    </FullDialog>
  );
}
