'use client';

import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { vendorLinks } from '@/lib/business';
import { businessMessageFor, fieldErrorsOf, isSignedOut } from '@/lib/business-api';
import type { FieldErrors } from '@/lib/form';
import { Icon } from './Icon';

interface BusinessValue {
  orgId: string;
  can: { edit: boolean; respond: boolean; editProfile: boolean };
  /** A short message at the bottom of the screen; good news leaves by itself, problems stay until closed. */
  notify: (message: string, tone?: 'ok' | 'problem') => void;
  /** Says why a call failed. A session that has ended is renewed in a new tab, so nothing entered here is lost. */
  failed: (error: unknown) => void;
}

const Ctx = createContext<BusinessValue | null>(null);

export function useBusiness(): BusinessValue {
  const value = useContext(Ctx);
  if (!value) throw new Error('useBusiness must be used inside <BusinessProvider>');
  return value;
}

const SHOWN_FOR = 5000;
const SIGNED_OUT = 'You have been signed out. What you entered is still here: sign in again, then repeat your last step.';

export function BusinessProvider({ orgId, can, children }: { orgId: string; can: BusinessValue['can']; children: ReactNode }) {
  const [note, setNote] = useState<{ id: number; message: string; tone: 'ok' | 'problem'; signIn: boolean } | null>(null);
  const seq = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const show = useCallback((message: string, tone: 'ok' | 'problem', signIn: boolean) => {
    const id = ++seq.current;
    clearTimeout(timer.current);
    setNote({ id, message, tone, signIn });
    if (tone === 'ok') timer.current = setTimeout(() => setNote((n) => (n?.id === id ? null : n)), SHOWN_FOR);
  }, []);
  const notify = useCallback<BusinessValue['notify']>((message, tone = 'ok') => show(message, tone, false), [show]);
  const failed = useCallback<BusinessValue['failed']>((error) => (isSignedOut(error) ? show(SIGNED_OUT, 'problem', true) : show(businessMessageFor(error), 'problem', false)), [show]);

  const { edit, respond, editProfile } = can;
  const value = useMemo(() => ({ orgId, can: { edit, respond, editProfile }, notify, failed }), [orgId, edit, respond, editProfile, notify, failed]);
  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="vd-notes">
        {note && (
          <div key={note.id} className="vd-note" data-tone={note.tone} role={note.tone === 'ok' ? 'status' : 'alert'}>
            <Icon name={note.tone === 'ok' ? 'check' : 'alert'} />
            <span>
              {note.message}
              {note.signIn && <>{' '}<a href={vendorLinks.login} target="_blank" rel="noopener">Sign in{' '}<span className="visually-hidden">(opens in a new tab)</span></a></>}
            </span>
            <button type="button" className="vd-note__close" onClick={() => setNote(null)} aria-label="Close message"><Icon name="close" /></button>
          </div>
        )}
      </div>
    </Ctx.Provider>
  );
}

/**
 * Runs one change against the API: guards against double clicks, shows what happened, keeps the server's
 * message for each field, and refreshes the page's own data. Returns undefined when it failed.
 */
export function useSave() {
  const { notify, failed } = useBusiness();
  const router = useRouter();
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});

  const save = useCallback(
    async <T,>(run: () => Promise<T>, { ok, refresh = true }: { ok?: string; refresh?: boolean } = {}): Promise<{ value: T } | undefined> => {
      if (running.current) return undefined;
      running.current = true;
      setBusy(true);
      setErrors({});
      try {
        const value = await run();
        if (ok) notify(ok);
        if (refresh) router.refresh();
        return { value };
      } catch (error) {
        setErrors(fieldErrorsOf(error));
        failed(error);
        return undefined;
      } finally {
        running.current = false;
        setBusy(false);
      }
    },
    [notify, failed, router],
  );
  return { save, busy, errors, setErrors };
}
