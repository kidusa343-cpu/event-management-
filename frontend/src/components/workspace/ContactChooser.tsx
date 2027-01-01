'use client';

import { useId, useState, useSyncExternalStore, type FormEvent } from 'react';
import { CONTACT_GROUPS, MAX_CONTACTS, readContactCards, samePhone, type ContactGroup, type PhoneContact } from '@event-platform/shared';
import { FullDialog } from '@/components/invitation/FullDialog';
import { userMessageFor } from '@/lib/api-client';
import { canOpenContacts, pickContacts } from '@/lib/contacts';
import { workspaceApi, workspaceMessageFor } from '@/lib/workspace-api';
import { useWorkspace } from './WorkspaceContext';

/** Somebody the planner chose. `from` is the name in the contact list, kept to recognise them by. */
interface Chosen {
  from: string;
  name: string;
  phones: string[];
  phone: string | null;
  group: ContactGroup;
}

const MAX_FILE_BYTES = 30 * 1024 * 1024; // contact files carry the contacts' photos
const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;
const isSame = (a: { from: string; phones: string[] }, b: PhoneContact) =>
  a.phones.length && b.phones.length ? a.phones.some((p) => b.phones.some((q) => samePhone(p, q))) : a.from === b.name;

const never = () => () => undefined;

/**
 * Choosing guests from a contact list. Nothing leaves the browser before "Add guests", and then only the
 * people chosen: a name, a number and a group.
 */
export function ContactChooser({ onClose }: { onClose: () => void }) {
  const { workspace, save } = useWorkspace();
  const canOpen = useSyncExternalStore(never, canOpenContacts, () => false);
  const [chosen, setChosen] = useState<Chosen[]>([]);
  const [file, setFile] = useState<PhoneContact[] | null>(null);
  const [step, setStep] = useState<'start' | 'file' | 'review'>('start');
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  /** Keeps who is chosen already, with the changes made to them. */
  function take(contacts: PhoneContact[]) {
    const fresh = contacts.filter((c, i) => !chosen.some((x) => isSame(x, c)) && !contacts.slice(0, i).some((x) => isSame({ from: x.name, phones: x.phones }, c)));
    const all = [...chosen, ...fresh.map((c): Chosen => ({ from: c.name, name: c.name, phones: c.phones, phone: c.phones[0] ?? null, group: 'Other' }))];
    setChosen(all.slice(0, MAX_CONTACTS));
    setNote(all.length > MAX_CONTACTS ? `Up to ${MAX_CONTACTS} people can be added at once. Add these first, then choose the rest.` : null);
    setStep('review');
  }

  async function openContacts() {
    setError(null);
    setNote(null);
    try {
      const picked = await pickContacts();
      if (picked.length) take(picked);
      else setNote('No contacts were chosen. If your phone did not show any, allow Contacts for your browser in the phone’s settings and try again.');
    } catch {
      setError('Your phone did not open the contact list. Allow Contacts for your browser in the phone’s settings and try again, or use a contacts file.');
    }
  }

  async function openFile(f: File | undefined) {
    if (!f) return;
    setError(null);
    setNote(null);
    if (f.size > MAX_FILE_BYTES) return setError('That file is too large. Export fewer contacts, or leave their photos out.');
    const text = await f.text().catch(() => null);
    if (text === null) return setError('That file could not be read. Save it on this device and choose it again.');
    const found = readContactCards(text);
    if (found.length === 0) return setError('There are no contacts in that file. Choose a contacts file, which ends in .vcf.');
    setFile(found);
    setStep('file');
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (chosen.some((c) => !c.name.trim())) return setError('Everyone needs a name: it is written on their invitation.');
    setBusy(true);
    setError(null);
    try {
      const r = await workspaceApi.addContacts(workspace.id, { contacts: chosen.map(({ name, phone, group }) => ({ name: name.trim(), phone, group })) });
      const added = r.added ? `${r.added} ${r.added === 1 ? 'guest' : 'guests'} added` : 'Nobody new was added';
      const others = r.already.length > 3 ? `${r.already.slice(0, 3).join(', ')} and ${r.already.length - 3} more` : r.already.join(', ');
      void save(async () => true, { toast: others ? `${added}. Already on the list: ${others}` : added });
      onClose();
    } catch (cause) {
      setError(workspaceMessageFor(cause, userMessageFor));
      setBusy(false);
    }
  }

  const change = (who: Chosen, part: Partial<Chosen>) => setChosen((all) => all.map((c) => (c === who ? { ...c, ...part } : c)));
  const close = () => {
    if (chosen.length === 0 || window.confirm('Close without adding the people you chose?')) onClose();
  };
  const messages = (
    <>
      {error && <p className="field-error" role="alert">{error}</p>}
      {note && <p className="notice" role="status">{note}</p>}
    </>
  );

  return (
    <FullDialog label="Guests from your contacts" className="cc" onClose={close}>
      <header className="ie__bar">
        <h2>Guests from your contacts</h2>
        <button type="button" className="button button--ghost button--small" onClick={close}>Close</button>
      </header>

      {step === 'start' && (
        <div className="cc__page">
          {canOpen ? (
            <section className="cc__way">
              <h3>Choose on your phone</h3>
              <p>Your phone shows your contacts and asks which ones to share. This page only receives the people you tick, and keeps only those you add.</p>
              <div className="ws-row"><button type="button" className="button button--primary" onClick={openContacts}>Open my contacts</button></div>
              {messages}
              <ContactsFile onFile={openFile} title="Or use a contacts file" />
            </section>
          ) : (
            <section className="cc__way">
              <p className="notice">
                This browser cannot open your contact list. {typeof window !== 'undefined' && window.isSecureContext === false ? 'Contacts need a secure address, one that starts with https.' : 'Websites can only do that in Chrome on an Android phone: open this page there to choose straight from your contacts. iPhones and computers do not allow it.'}
              </p>
              <ContactsFile onFile={openFile} title="Use a contacts file instead" />
              {messages}
            </section>
          )}
        </div>
      )}

      {step === 'file' && file && (
        <FileList
          contacts={file}
          chosen={chosen}
          onBack={() => setStep(chosen.length ? 'review' : 'start')}
          onDone={take}
        />
      )}

      {step === 'review' && (
        <form className="cc__page" onSubmit={onSubmit} noValidate>
          <div className="cc__sum">
            <h3>{chosen.length ? `${people(chosen.length)} chosen` : 'Nobody chosen yet'}</h3>
            <p className="ws-muted">Write each name as it should stand on the invitation. Your contacts do not say who is family, so everyone starts under Other until you move them.</p>
          </div>
          <div className="ws-row ws-row--between">
            {chosen.length > 1 && (
              <div className="cc__all">
                <span>Everyone to</span>
                {CONTACT_GROUPS.map((g) => <button key={g} type="button" className="chip" aria-label={`All to ${g}`} onClick={() => setChosen((all) => all.map((c) => ({ ...c, group: g })))}>{g}</button>)}
              </div>
            )}
            <button type="button" className="link-button" onClick={() => (file ? setStep('file') : void openContacts())}>Choose more</button>
          </div>
          {messages}
          <div className="cc__people">
            {chosen.map((c, i) => <Person key={`${c.from}-${c.phones.join()}`} person={c} n={i} onChange={(part) => change(c, part)} onRemove={() => setChosen((all) => all.filter((x) => x !== c))} />)}
          </div>
          <div className="cc__foot">
            <span>{CONTACT_GROUPS.map((g) => `${g} ${chosen.filter((c) => c.group === g).length}`).join(', ')}</span>
            <button type="submit" className="button button--primary" disabled={busy || chosen.length === 0}>{busy ? 'Adding…' : `Add ${chosen.length} ${chosen.length === 1 ? 'guest' : 'guests'}`}</button>
          </div>
        </form>
      )}
    </FullDialog>
  );
}

function ContactsFile({ title, onFile }: { title: string; onFile: (f: File | undefined) => void }) {
  return (
    <>
      <h3>{title}</h3>
      <p>The file is read here, in your browser, and is not sent anywhere. You choose who to invite from the list, and only those people are added.</p>
      <div className="ws-row">
        <label className="button button--secondary ie__file">
          Choose a contacts file
          <input type="file" accept=".vcf,text/vcard,text/x-vcard" className="visually-hidden" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
      </div>
      <details className="ws-more">
        <summary>How do I get a contacts file?</summary>
        <dl className="cc__how">
          <div><dt>iPhone</dt><dd>In Contacts, tap Lists, hold a list, tap Export and save it to Files.</dd></div>
          <div><dt>Android</dt><dd>In the Contacts app, find Export to file in the settings or under “Fix &amp; manage”.</dd></div>
          <div><dt>Google Contacts on a computer</dt><dd>Choose Export, then vCard.</dd></div>
        </dl>
      </details>
    </>
  );
}

/** The contacts in a file, to tick. Everything in it is forgotten when the dialog closes. */
function FileList({ contacts, chosen, onBack, onDone }: { contacts: PhoneContact[]; chosen: readonly Chosen[]; onBack: () => void; onDone: (picked: PhoneContact[]) => void }) {
  const [ticked, setTicked] = useState<ReadonlySet<PhoneContact>>(new Set());
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const digits = q.replace(/\D/g, '');
  const open = contacts.filter((c) => !chosen.some((x) => isSame(x, c)));
  const shown = open.filter((c) => !q || c.name.toLowerCase().includes(q) || (digits.length > 2 && c.phones.some((p) => p.replace(/\D/g, '').includes(digits))));
  const n = ticked.size;
  const tick = (c: PhoneContact) =>
    setTicked((all) => {
      const next = new Set(all);
      if (!next.delete(c)) next.add(c);
      return next;
    });
  return (
    <div className="cc__page">
      <div className="cc__sum">
        <h3>Who would you like to invite?</h3>
        <div className="field">
          <label className="visually-hidden" htmlFor="cc-q">Search your contacts</label>
          <input id="cc-q" type="search" placeholder={`Search ${people(open.length)}`} value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
      </div>
      <ul className="cc__list">
        {shown.map((c) => (
          <li key={`${c.name}-${c.phones.join()}`}>
            <label>
              <input type="checkbox" checked={ticked.has(c)} onChange={() => tick(c)} disabled={!ticked.has(c) && n + chosen.length >= MAX_CONTACTS} />
              <span>{c.name}</span>
              <span className="ws-muted">{c.phones[0] ?? 'No phone number'}{c.phones.length > 1 && ` and ${c.phones.length - 1} more`}</span>
            </label>
          </li>
        ))}
      </ul>
      {shown.length === 0 && <p className="ws-muted">{q ? 'No contact matches that.' : 'Everyone in this file is chosen already.'}</p>}
      <div className="cc__foot">
        <button type="button" className="button button--ghost" onClick={onBack}>Back</button>
        <span role="status">{n ? `${people(n)} chosen` : 'Nobody chosen yet'}</span>
        <button type="button" className="button button--primary" disabled={n === 0} onClick={() => onDone(contacts.filter((c) => ticked.has(c)))}>Continue</button>
      </div>
    </div>
  );
}

function Person({ person, n, onChange, onRemove }: { person: Chosen; n: number; onChange: (part: Partial<Chosen>) => void; onRemove: () => void }) {
  const id = useId();
  return (
    <fieldset className="cc-person">
      <legend>{person.from}</legend>
      <div className="field"><label htmlFor={`${id}-name`}>Name on the invitation</label><input id={`${id}-name`} value={person.name} maxLength={120} onChange={(e) => onChange({ name: e.target.value })} /></div>
      {person.phones.length > 1 ? (
        <div className="field">
          <label htmlFor={`${id}-phone`}>Phone number</label>
          <select id={`${id}-phone`} value={person.phone ?? ''} onChange={(e) => onChange({ phone: e.target.value })}>{person.phones.map((p) => <option key={p} value={p}>{p}</option>)}</select>
        </div>
      ) : (
        <p className="cc-person__phone">{person.phone ?? 'No phone number'}</p>
      )}
      <div className="cc-person__groups">
        {CONTACT_GROUPS.map((g) => (
          <label key={g} className="cc-pill"><input type="radio" name={`group-${n}-${id}`} value={g} checked={person.group === g} onChange={() => onChange({ group: g })} /><span>{g}</span></label>
        ))}
      </div>
      <button type="button" className="link-button" aria-label={`Leave out ${person.from}`} onClick={onRemove}>Leave out</button>
    </fieldset>
  );
}
