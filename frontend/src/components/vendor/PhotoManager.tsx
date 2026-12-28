'use client';

import { useEffect, useRef, useState, type DragEvent } from 'react';
import { LISTING_PHOTO_MIME_TYPES } from '@event-platform/shared';
import { Picture } from '@/components/Picture';
import { plural } from '@/lib/business';
import { businessApi, businessMessageFor, isSignedOut, type PhotoInput } from '@/lib/business-api';
import { PhotoError, preparePhoto } from '@/lib/photo';
import { useBusiness } from './BusinessContext';
import { Icon } from './Icon';

const ACCEPT = LISTING_PHOTO_MIME_TYPES.join(',');

/**
 * Photos of a listing or of one option. The first is the cover. Each new photo is prepared in the
 * browser, uploaded one after another, and handed back through `onChange` once they are all in.
 */
export function PhotoManager({ photos, max, disabled = false, onChange }: { photos: readonly PhotoInput[]; max: number; disabled?: boolean; onChange: (photos: PhotoInput[]) => void }) {
  const { orgId, notify, failed } = useBusiness();
  const [adding, setAdding] = useState<{ now: number; of: number } | null>(null);
  const [over, setOver] = useState(false);
  const latest = useRef(photos);
  const mounted = useRef(true);
  useEffect(() => {
    latest.current = photos;
  }, [photos]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const room = max - photos.length;

  async function add(files: readonly File[]) {
    if (adding || disabled || files.length === 0) return;
    const chosen = files.slice(0, room);
    const problems: string[] = files.length > room ? [`Only ${plural(max, 'photo')} fit here, so ${files.length - room} ${files.length - room === 1 ? 'was' : 'were'} left out.`] : [];
    const added: PhotoInput[] = [];
    let ended: unknown;
    for (const [i, file] of chosen.entries()) {
      setAdding({ now: i + 1, of: chosen.length });
      try {
        const { url } = await businessApi.uploadPhoto(orgId, await preparePhoto(file));
        added.push({ url, alt: '' });
      } catch (error) {
        if (isSignedOut(error)) {
          ended = error; // none of the remaining photos would be taken either
          break;
        }
        problems.push(error instanceof PhotoError ? error.message : `${file.name}: ${businessMessageFor(error)}`);
      }
    }
    if (!mounted.current) return;
    setAdding(null);
    if (ended) failed(ended);
    else if (problems.length) notify(problems.join(' '), 'problem');
    // The same photo chosen twice is stored once, so it is also shown once.
    const known = new Set(latest.current.map((p) => p.url));
    const fresh = added.filter((p) => !known.has(p.url) && known.add(p.url));
    if (fresh.length) onChange([...latest.current, ...fresh]);
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setOver(false);
    void add([...event.dataTransfer.files]);
  }
  const move = (from: number, to: number) => {
    const next = [...photos];
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next);
  };

  return (
    <div className="vd-photos">
      <ul className="vd-photos__grid">
        {photos.map((p, i) => (
          <li key={p.url} className="vd-photos__item" data-cover={i === 0 || undefined}>
            <div className="vd-photos__frame">
              <Picture src={p.url} alt={p.alt} sizes={i === 0 ? '(max-width: 700px) 100vw, 50vw' : '(max-width: 700px) 50vw, 25vw'} className="vd-photo" />
              {i === 0 && <span className="vd-photos__cover">Cover</span>}
              {!disabled && (
                <div className="vd-photos__tools">
                  {i > 0 && <button type="button" onClick={() => move(i, 0)} aria-label={`Make photo ${i + 1} the cover`} title="Make this the cover"><Icon name="star" /></button>}
                  {i > 0 && <button type="button" onClick={() => move(i, i - 1)} aria-label={`Move photo ${i + 1} earlier`} title="Move earlier"><Icon name="left" /></button>}
                  {i < photos.length - 1 && <button type="button" onClick={() => move(i, i + 1)} aria-label={`Move photo ${i + 1} later`} title="Move later"><Icon name="right" /></button>}
                  <button type="button" onClick={() => onChange(photos.filter((x) => x.url !== p.url))} aria-label={`Remove photo ${i + 1}`} title="Remove"><Icon name="trash" /></button>
                </div>
              )}
            </div>
            <Caption key={p.alt} alt={p.alt} label={`What photo ${i + 1} shows`} disabled={disabled} save={(alt) => onChange(photos.map((x) => (x.url === p.url ? { ...x, alt } : x)))} />
          </li>
        ))}
        {!disabled && room > 0 && (
          <li className="vd-photos__add">
            <label className="vd-drop" data-over={over || undefined} data-busy={adding ? true : undefined}
              onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={onDrop}>
              <input type="file" accept={ACCEPT} multiple className="visually-hidden" disabled={adding !== null}
                onChange={(e) => {
                  const files = [...(e.target.files ?? [])];
                  e.target.value = ''; // the same file can be chosen again after a problem
                  void add(files);
                }} />
              <span className="vd-seal"><Icon name="photo" /></span>
              <strong>{adding ? `Adding photo ${adding.now} of ${adding.of}…` : 'Add photos'}</strong>
              <span className="field-hint vd-drop__how">Choose them, or drop them here.</span>
            </label>
          </li>
        )}
      </ul>
      {!disabled && room > 0 && <p className="field-hint">JPEG, PNG or WebP. {plural(room, 'more photo fits', 'more photos fit')}.</p>}
      <p className="visually-hidden" role="status">{adding ? `Adding photo ${adding.now} of ${adding.of}` : ''}</p>
    </div>
  );
}

/** A short description for people who cannot see the photo. Kept when the field is left. */
function Caption({ alt, label, disabled, save }: { alt: string; label: string; disabled: boolean; save: (alt: string) => void }) {
  const [value, setValue] = useState(alt);
  return (
    <input className="vd-photos__caption" aria-label={label} placeholder="Describe this photo" value={value} maxLength={240} disabled={disabled}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }}
      onBlur={() => { if (value.trim() !== alt) save(value.trim()); }} />
  );
}
