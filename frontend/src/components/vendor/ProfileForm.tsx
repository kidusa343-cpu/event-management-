'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { LISTING_COUNTRIES, LISTING_PHOTO_MIME_TYPES, updateBusinessProfileSchema, type BusinessProfile } from '@event-platform/shared';
import { AboutBusiness } from '@/components/AboutBusiness';
import { Picture } from '@/components/Picture';
import { businessApi, issuesByPath } from '@/lib/business-api';
import { citiesOf } from '@/lib/listing-draft';
import { PhotoError, preparePhoto } from '@/lib/photo';
import { useBusiness, useSave } from './BusinessContext';
import { Icon } from './Icon';
import { UnsavedGuard } from './UnsavedGuard';
import { Panel, useFocusFirstError } from './editor-form';
import { SelectField, TextArea, TextField } from './fields';

const toDraft = (p: BusinessProfile) => ({ name: p.name, about: p.about, city: p.city, country: p.country, contactEmail: p.contactEmail ?? '', contactPhone: p.contactPhone ?? '', website: p.website ?? '', coverUrl: p.coverUrl });
type Draft = ReturnType<typeof toDraft>;
const orNull = (s: string) => (s.trim() === '' ? null : s.trim());
/** "example.com" is what people type; the address customers open needs its https://. */
const webAddress = (s: string) => (s.trim() === '' || /^[a-z][a-z0-9+.-]*:/i.test(s.trim()) ? orNull(s) : `https://${s.trim()}`);
const toBody = (d: Draft) => ({ ...d, contactEmail: orNull(d.contactEmail), contactPhone: orNull(d.contactPhone), website: webAddress(d.website) });
const COUNTRIES = LISTING_COUNTRIES.map((c) => c.name as string);

/** Who the business is and how customers reach it. */
export function ProfileForm({ profile }: { profile: BusinessProfile }) {
  const { orgId, can, notify, failed } = useBusiness();
  const { save, busy, errors, setErrors } = useSave();
  const form = useFocusFirstError(errors);
  const [saved, setSaved] = useState(() => toDraft(profile));
  const [d, setD] = useState(saved);
  const [uploading, setUploading] = useState(false);
  const dirty = useMemo(() => JSON.stringify(d) !== JSON.stringify(saved), [d, saved]);
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setD((x) => ({ ...x, [key]: value }));

  async function cover(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    try {
      const { url } = await businessApi.uploadPhoto(orgId, await preparePhoto(file));
      set('coverUrl', url);
    } catch (error) {
      if (error instanceof PhotoError) notify(error.message, 'problem');
      else failed(error);
    } finally {
      setUploading(false);
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const checked = updateBusinessProfileSchema.safeParse(toBody(d));
    if (!checked.success) {
      setErrors(issuesByPath(checked.error));
      return notify('Please check the highlighted fields.', 'problem');
    }
    const result = await save(() => businessApi.updateProfile(orgId, checked.data), { ok: 'Your profile is saved.' });
    if (!result) return;
    const next = toDraft(result.value);
    setSaved(next);
    setD(next);
  }

  return (
    <form ref={form} className="vd-form" aria-label="Business profile" onSubmit={(e) => void onSubmit(e)} noValidate>
      <fieldset className="vd-form__fields" disabled={!can.editProfile}>
        <section className="vd-cover" aria-label="Cover photo">
          <Picture src={d.coverUrl ?? '/vendors/for-business/welcome.jpg'} alt="" sizes="(max-width: 1240px) 100vw, 1240px" priority className="vd-photo" />
          <div className="vd-hero__veil" aria-hidden="true" />
          <p className="vd-cover__name" aria-hidden="true">{d.name}</p>
          {can.editProfile && (
            <div className="vd-cover__tools">
              <label className="button button--glass button--small">
                <input type="file" accept={LISTING_PHOTO_MIME_TYPES.join(',')} className="visually-hidden" disabled={uploading}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    void cover(file);
                    e.target.value = '';
                  }} />
                <Icon name="photo" />{uploading ? 'Adding…' : d.coverUrl ? 'Change cover photo' : 'Add a cover photo'}
              </label>
              {d.coverUrl && <button type="button" className="button button--glass button--small" onClick={() => set('coverUrl', null)}>Remove</button>}
            </div>
          )}
        </section>

        <div className="vd-duo">
          <Panel title="Your business" hint="Customers read this on the pages of your services. A venue’s page shows the venue’s own description.">
            <TextField label="Business name" value={d.name} maxLength={120} autoComplete="organization" error={errors['name']} onChange={(v) => set('name', v)} />
            <TextArea label="About your business" placeholder="How you started, what you care about, and what working with you is like." rows={6} value={d.about} maxLength={2000} error={errors['about']} onChange={(v) => set('about', v)} />
            <div className="vd-fields vd-fields--2">
              <TextField label="City" suggestions={citiesOf(d.country)} value={d.city} maxLength={100} autoComplete="address-level2" error={errors['city']} onChange={(v) => set('city', v)} />
              <SelectField label="Country" value={d.country} error={errors['country']} onChange={(v) => set('country', v)}
                options={[...(d.country && COUNTRIES.includes(d.country) ? [] : [{ value: d.country, label: d.country || 'Choose a country' }]), ...COUNTRIES.map((c) => ({ value: c, label: c }))]} />
            </div>
          </Panel>
          <div className="vd-stack">
            <Panel title="How customers reach you" hint="Only customers with a confirmed booking see these.">
              <TextField label="Contact email" type="email" autoComplete="email" value={d.contactEmail} maxLength={254} error={errors['contactEmail']} onChange={(v) => set('contactEmail', v)} />
              <TextField label="Phone" type="tel" autoComplete="tel" placeholder="+251 911 000 000" value={d.contactPhone} maxLength={40} error={errors['contactPhone']} onChange={(v) => set('contactPhone', v)} />
              <TextField label="Website" type="url" autoComplete="url" placeholder="example.com" value={d.website} maxLength={300} error={errors['website']} onChange={(v) => set('website', v)} />
            </Panel>
            <section className="vd-card vd-group" aria-label="Preview">
              <p className="vd-label">How customers meet you</p>
              {d.about.trim() ? <AboutBusiness id="about-preview" business={{ name: d.name, about: d.about, city: d.city, country: d.country }} /> : <p className="field-hint">Write a few lines about your business and see here how customers will read them.</p>}
            </section>
          </div>
        </div>
      </fieldset>
      {can.editProfile ? (
        <div className="vd-savebar" data-dirty={dirty || undefined}>
          <button type="submit" className="button button--primary" disabled={busy || uploading || !dirty}>{busy ? 'Saving…' : 'Save profile'}</button>
          {dirty && !busy && <button type="button" className="button button--ghost" onClick={() => { setD(saved); setErrors({}); }}>Undo</button>}
          <span className="vd-savebar__state">{dirty ? 'Not saved yet' : 'Everything here is saved'}</span>
        </div>
      ) : <p className="field-hint">Only the owner and managers of this business can change its profile.</p>}
      <UnsavedGuard dirty={dirty} />
    </form>
  );
}
