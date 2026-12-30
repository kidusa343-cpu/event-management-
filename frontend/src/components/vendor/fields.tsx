'use client';

import { useId, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Icon } from './Icon';

interface Common {
  label: string;
  hint?: ReactNode;
  error?: string | undefined;
}

const describe = (id: string, hint: ReactNode, error: string | undefined) => [error ? `${id}-error` : null, hint ? `${id}-hint` : null].filter(Boolean).join(' ') || undefined;

/** Hint and error under a control, tied to it for screen readers. */
function Notes({ id, hint, error }: { id: string; hint?: ReactNode; error?: string | undefined }) {
  return (
    <>
      {hint && <p id={`${id}-hint`} className="field-hint">{hint}</p>}
      {error && <p id={`${id}-error`} className="field-error">{error}</p>}
    </>
  );
}

export function TextField({ label, hint, error, value, onChange, placeholder, maxLength, type = 'text', inputMode, autoComplete = 'off', prefix, suffix, disabled, suggestions }: Common & {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string | undefined;
  maxLength?: number;
  type?: 'text' | 'email' | 'tel' | 'url' | 'time';
  inputMode?: 'numeric' | 'decimal';
  autoComplete?: string;
  /** Shown inside the field, before or after what is typed ("ETB", "days"). */
  prefix?: string | undefined;
  suffix?: string | undefined;
  disabled?: boolean;
  /** Offered while typing; anything else can be typed as well. */
  suggestions?: readonly string[];
}) {
  const id = useId();
  const input = (
    <input
      id={id}
      type={type}
      value={value}
      placeholder={placeholder}
      maxLength={maxLength}
      inputMode={inputMode}
      autoComplete={autoComplete}
      disabled={disabled}
      list={suggestions?.length ? `${id}-list` : undefined}
      aria-invalid={!!error}
      aria-describedby={describe(id, hint, error)}
      onChange={(e) => onChange(e.target.value)}
    />
  );
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {prefix || suffix ? (
        <span className="vd-affix">
          {prefix && <span className="vd-affix__text" aria-hidden="true">{prefix}</span>}
          {input}
          {suffix && <span className="vd-affix__text" aria-hidden="true">{suffix}</span>}
        </span>
      ) : input}
      {suggestions && suggestions.length > 0 && <datalist id={`${id}-list`}>{suggestions.map((s) => <option key={s} value={s} />)}</datalist>}
      <Notes id={id} hint={hint} error={error} />
    </div>
  );
}

export function TextArea({ label, hint, error, value, onChange, placeholder, maxLength, rows = 4 }: Common & { value: string; onChange: (value: string) => void; placeholder?: string | undefined; maxLength: number; rows?: number }) {
  const id = useId();
  const left = maxLength - value.length;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <textarea id={id} value={value} rows={rows} placeholder={placeholder} maxLength={maxLength} aria-invalid={!!error} aria-describedby={describe(id, hint, error)} onChange={(e) => onChange(e.target.value)} />
      <Notes id={id} hint={hint} error={error} />
      {left < maxLength * 0.1 && <p className="field-hint" role="status">{left} characters left</p>}
    </div>
  );
}

export function SelectField<T extends string>({ label, hint, error, value, onChange, options, disabled }: Common & { value: T; onChange: (value: T) => void; options: readonly { value: T; label: string }[]; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} disabled={disabled} aria-invalid={!!error} aria-describedby={describe(id, hint, error)} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <Notes id={id} hint={hint} error={error} />
    </div>
  );
}

/** On or off, with room for a sentence about what that means. */
export function Switch({ label, hint, checked, onChange, disabled }: { label: string; hint?: ReactNode; checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="vd-switch">
      <input id={id} type="checkbox" role="switch" checked={checked} disabled={disabled} aria-describedby={hint ? `${id}-hint` : undefined} onChange={(e) => onChange(e.target.checked)} />
      <label htmlFor={id}>{label}</label>
      {hint && <p id={`${id}-hint`} className="field-hint">{hint}</p>}
    </div>
  );
}

/** Several choices shown as pills: days of the week, event types, styles. */
export function PillGroup<T extends string | number>({ label, hint, error, options, value, onChange, disabled }: Common & {
  options: readonly { value: T; label: string; long?: string }[];
  value: readonly T[];
  onChange: (value: T[]) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <fieldset className="vd-pills" aria-describedby={describe(id, hint, error)}>
      <legend>{label}</legend>
      <div className="vd-pills__row">
        {options.map((o) => (
          <label key={o.value} className="vd-choice">
            <input
              type="checkbox"
              className="visually-hidden"
              checked={value.includes(o.value)}
              disabled={disabled}
              aria-label={o.long}
              onChange={(e) => onChange(e.target.checked ? [...value, o.value] : value.filter((v) => v !== o.value))}
            />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
      <Notes id={id} hint={hint} error={error} />
    </fieldset>
  );
}

/**
 * A list of short lines, added one at a time: type and press Enter, or tap a suggestion. A line still
 * being typed when the vendor moves on is kept, so nothing they wrote is lost.
 */
export function ChipsField({ label, hint, error, value, onChange, suggestions = [], placeholder, max, maxLength = 120, addLabel = 'Add' }: Common & {
  value: readonly string[];
  onChange: (value: string[]) => void;
  suggestions?: readonly string[];
  placeholder?: string | undefined;
  max: number;
  maxLength?: number;
  addLabel?: string;
}) {
  const id = useId();
  const [text, setText] = useState('');
  const has = (s: string) => value.some((v) => v.toLowerCase() === s.trim().toLowerCase());
  const full = value.length >= max;

  function add(raw: string) {
    const line = raw.trim();
    setText('');
    if (line && !has(line) && !full) onChange([...value, line]);
  }
  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      e.preventDefault(); // adds the line; it must not submit the whole form
      add(text);
    } else if (e.key === 'Backspace' && text === '' && value.length > 0) {
      onChange(value.slice(0, -1));
    }
  }
  const open = suggestions.filter((s) => !has(s)).slice(0, 8);

  return (
    <div className="field vd-chips">
      <label htmlFor={id}>{label}</label>
      {value.length > 0 && (
        <ul className="vd-chips__list" aria-label={`${label}: added`}>
          {value.map((v) => (
            <li key={v} className="vd-chip">
              <span>{v}</span>
              <button type="button" onClick={() => onChange(value.filter((x) => x !== v))} aria-label={`Remove ${v}`}><Icon name="close" /></button>
            </li>
          ))}
        </ul>
      )}
      {!full && (
        <div className="vd-chips__entry">
          <input id={id} value={text} maxLength={maxLength} placeholder={placeholder} autoComplete="off" aria-invalid={!!error} aria-describedby={describe(id, hint, error)}
            onChange={(e) => setText(e.target.value)} onKeyDown={onKeyDown} onBlur={() => add(text)} />
          <button type="button" className="button button--ghost button--small" onClick={() => add(text)} disabled={text.trim() === ''}>{addLabel}</button>
        </div>
      )}
      {open.length > 0 && !full && (
        <ul className="vd-chips__ideas" aria-label={`${label}: suggestions`}>
          {open.map((s) => (
            <li key={s}><button type="button" className="vd-idea" onClick={() => add(s)}><Icon name="plus" />{s}</button></li>
          ))}
        </ul>
      )}
      <Notes id={id} hint={hint} error={error} />
    </div>
  );
}
