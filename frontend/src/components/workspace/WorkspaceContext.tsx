'use client';

import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { canInWorkspace, type Workspace, type WorkspaceAction } from '@event-platform/shared';
import { userMessageFor } from '@/lib/api-client';
import { workspaceMessageFor } from '@/lib/workspace-api';

export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

interface Toast {
  id: number;
  message: string;
  undo?: () => Promise<unknown>;
}

interface WorkspaceContextValue {
  workspace: Workspace;
  /** The signed-in member. */
  userId: string;
  can: (action: WorkspaceAction) => boolean;
  saveState: SaveState;
  /**
   * Runs a change against the API with a subtle "Saving… / Saved" indicator, then refreshes the
   * server-rendered sections so budget, schedule and identity stay in step everywhere.
   * Returns the result, or undefined when it failed (the error is shown to the person).
   */
  save: <T>(run: () => Promise<T>, options?: { toast?: string; undo?: () => Promise<unknown>; refresh?: boolean }) => Promise<T | undefined>;
  /** A toast; with `undo`, an Undo button that runs it through `save`. */
  notify: (message: string, undo?: () => Promise<unknown>) => void;
}

const Ctx = createContext<WorkspaceContextValue | null>(null);

export function useWorkspace(): WorkspaceContextValue {
  const value = useContext(Ctx);
  if (!value) throw new Error('useWorkspace must be used inside <WorkspaceProvider>');
  return value;
}

export function WorkspaceProvider({ workspace, userId, children }: { workspace: Workspace; userId: string; children: ReactNode }) {
  const router = useRouter();
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const seq = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const showToast = useCallback((message: string, undo?: () => Promise<unknown>) => {
    const id = ++seq.current;
    setToast(undo ? { id, message, undo } : { id, message });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast((t) => (t?.id === id ? null : t)), 7000);
  }, []);

  const save = useCallback<WorkspaceContextValue['save']>(
    async (run, options = {}) => {
      setSaveState('saving');
      setError(null);
      try {
        const result = await run();
        setSaveState('saved');
        if (options.toast) showToast(options.toast, options.undo);
        if (options.refresh !== false) router.refresh();
        return result;
      } catch (e) {
        setSaveState('error');
        setError(workspaceMessageFor(e, userMessageFor));
        router.refresh(); // show the latest version (e.g. after a version conflict)
        return undefined;
      }
    },
    [router, showToast],
  );

  const value = useMemo<WorkspaceContextValue>(
    () => ({ workspace, userId, can: (a) => canInWorkspace(workspace.role, a), saveState, save, notify: showToast }),
    [workspace, userId, saveState, save, showToast],
  );

  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="ws-toast-region" aria-live="polite">
        {error && (
          <div className="ws-toast ws-toast--error" role="alert">
            <span>{error}</span>
            <button type="button" className="ws-toast__action" onClick={() => setError(null)}>Dismiss</button>
          </div>
        )}
        {toast && !error && (
          <div className="ws-toast" key={toast.id}>
            <span>{toast.message}</span>
            {toast.undo && (
              <button
                type="button"
                className="ws-toast__action"
                onClick={async () => {
                  const undo = toast.undo!;
                  setToast(null);
                  await save(undo, { toast: 'Restored' });
                }}
              >
                Undo
              </button>
            )}
          </div>
        )}
      </div>
    </Ctx.Provider>
  );
}

export function SaveIndicator() {
  const { saveState } = useWorkspace();
  const label = { idle: 'All changes saved', saving: 'Saving…', saved: 'Saved', error: 'Not saved' }[saveState];
  return (
    <p className="ws-save" data-state={saveState} role="status" aria-live="polite">
      <span className="ws-save__dot" aria-hidden="true" />
      {label}
    </p>
  );
}

/** Renders children only when the person may perform the action (the API enforces it regardless). */
export function Can({ action, children, otherwise = null }: { action: WorkspaceAction; children: ReactNode; otherwise?: ReactNode }) {
  const { can } = useWorkspace();
  return <>{can(action) ? children : otherwise}</>;
}
