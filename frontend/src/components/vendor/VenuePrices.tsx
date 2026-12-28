'use client';

import { parseAmount, type VenueListing } from '@event-platform/shared';
import { WEEK, percentToBasisPoints } from '@/lib/business';
import type { FieldErrors } from '@/lib/form';
import { newFee, newRate, venuePrices, type FeeDraft, type RateDraft, type VenuePricesDraft } from '@/lib/listing-draft';
import { formatPrice } from '@/lib/vendor-format';
import { Icon } from './Icon';
import { Panel, SectionForm, useSectionForm, type EditorHandle } from './editor-form';
import { PillGroup, SelectField, TextField } from './fields';

const DAYS = WEEK.map((w) => ({ value: w.day as number, label: w.short, long: w.long }));
const FEE_KINDS = [
  { value: 'FIXED', label: 'A fixed amount' },
  { value: 'PERCENT', label: 'A share of the rental' },
] as const;
/** "ETB 12,500 an hour" for a rate typed as a percentage of the usual one; nothing until both make sense. */
function rateInWords(rate: string, percent: string, currency: string): string | undefined {
  const minor = parseAmount(rate);
  const bps = percentToBasisPoints(percent);
  return minor && Number.isFinite(bps) ? `That is ${formatPrice(Math.round((minor * bps) / 10_000), currency)} an hour.` : undefined;
}
const preview = (d: VenuePricesDraft) => ({ hourlyRateMinor: parseAmount(d.rate) ?? 0 });

function Rate({ r, index, d, currency, errors, change, remove }: { r: RateDraft; index: number; d: VenuePricesDraft; currency: string; errors: FieldErrors; change: (next: RateDraft) => void; remove: () => void }) {
  const at = (field: string) => errors[`pricingRules.${index}.${field}`];
  const name = r.label.trim() || `Rate ${index + 1}`;
  return (
    <li className="vd-row" aria-label={name}>
      <div className="vd-fields vd-fields--2">
        <TextField label="Name of this rate" value={r.label} maxLength={120} error={at('label')} onChange={(label) => change({ ...r, label })} />
        <TextField label="Share of your hourly rate" suffix="%" inputMode="decimal" value={r.percent} error={at('rateBasisPoints')} hint={rateInWords(d.rate, r.percent, currency)} onChange={(percent) => change({ ...r, percent })} />
      </div>
      <div className="vd-fields vd-fields--when">
        <PillGroup label="Days" options={DAYS} value={r.days} error={at('daysOfWeek')} onChange={(days) => change({ ...r, days })} />
        <TextField label="From" type="time" value={r.start} error={at('startMinute')} onChange={(start) => change({ ...r, start })} />
        <TextField label="Until" type="time" value={r.end} error={at('endMinute')} onChange={(end) => change({ ...r, end })} />
      </div>
      <button type="button" className="vd-remove" aria-label={`Remove ${name}`} onClick={remove}><Icon name="trash" />Remove</button>
    </li>
  );
}

function Fee({ f, index, currency, errors, change, remove }: { f: FeeDraft; index: number; currency: string; errors: FieldErrors; change: (next: FeeDraft) => void; remove: () => void }) {
  const at = (field: string) => errors[`fees.${index}.${field}`];
  const name = f.label.trim() || `Fee ${index + 1}`;
  return (
    <li className="vd-row" aria-label={name}>
      <div className="vd-fields vd-fields--3">
        <TextField label="What it is for" placeholder="Cleaning" value={f.label} maxLength={120} error={at('label')} onChange={(label) => change({ ...f, label })} />
        <SelectField label="Charged as" value={f.kind} options={FEE_KINDS} onChange={(kind) => change({ ...f, kind })} />
        {f.kind === 'FIXED'
          ? <TextField label="Amount" prefix={currency} inputMode="decimal" value={f.amount} error={at('amountMinor')} onChange={(amount) => change({ ...f, amount })} />
          : <TextField label="Share" suffix="%" inputMode="decimal" value={f.percent} error={at('basisPoints')} onChange={(percent) => change({ ...f, percent })} />}
      </div>
      <button type="button" className="vd-remove" aria-label={`Remove ${name}`} onClick={remove}><Icon name="trash" />Remove</button>
    </li>
  );
}

export function VenuePrices({ listing, editor }: { listing: VenueListing; editor: EditorHandle }) {
  const state = useSectionForm({ listing, section: 'pricing', editor, ...venuePrices, toPreview: preview });
  const { draft: d, set, errors } = state;
  const { currency } = listing;
  return (
    <SectionForm label="Prices" editor={editor} state={state}>
      <Panel title="Your hourly rate" hint="A booking keeps the price the customer agreed to. Changes here only affect new bookings.">
        <div className="vd-fields vd-fields--3">
          <TextField label="Price per hour" prefix={currency} inputMode="decimal" placeholder="10,000" value={d.rate} error={errors['hourlyRateMinor']} onChange={(v) => set('rate', v)} />
          <TextField label="Tax added" suffix="%" inputMode="decimal" value={d.tax} error={errors['taxBasisPoints']} onChange={(v) => set('tax', v)} />
          <TextField label="Deposit" suffix="%" inputMode="decimal" hint="Share of the total due first." value={d.deposit} error={errors['depositBasisPoints']} onChange={(v) => set('deposit', v)} />
        </div>
      </Panel>
      <Panel title="Special rates" hint="Charge more, or less, on certain days and hours."
        action={d.rates.length < 8 && <button type="button" className="button button--ghost button--small" onClick={() => set('rates', [...d.rates, newRate()])}><Icon name="plus" />Add a rate</button>}>
        {errors['pricingRules'] && <p className="field-error">{errors['pricingRules']}</p>}
        {d.rates.length > 0 && (
          <ul className="vd-rows">
            {d.rates.map((r, i) => (
              <Rate key={r.key} r={r} index={i} d={d} currency={currency} errors={errors} change={(next) => set('rates', d.rates.map((x) => (x.key === r.key ? next : x)))} remove={() => set('rates', d.rates.filter((x) => x.key !== r.key))} />
            ))}
          </ul>
        )}
      </Panel>
      <Panel title="Fees" hint="Anything added to every booking, shown to customers before they book."
        action={d.fees.length < 8 && <button type="button" className="button button--ghost button--small" onClick={() => set('fees', [...d.fees, newFee()])}><Icon name="plus" />Add a fee</button>}>
        {errors['fees'] && <p className="field-error">{errors['fees']}</p>}
        {d.fees.length > 0 && (
          <ul className="vd-rows">
            {d.fees.map((f, i) => (
              <Fee key={f.key} f={f} index={i} currency={currency} errors={errors} change={(next) => set('fees', d.fees.map((x) => (x.key === f.key ? next : x)))} remove={() => set('fees', d.fees.filter((x) => x.key !== f.key))} />
            ))}
          </ul>
        )}
      </Panel>
    </SectionForm>
  );
}
