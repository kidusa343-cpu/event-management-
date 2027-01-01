import { useEffect, useRef } from 'react';
import { workspaceApi } from './workspace-api';

const EVERY_MS = 20_000;
type Versions = { guests: readonly { id: string; version: number }[] };
const stamp = ({ guests }: Versions) => guests.map((g) => `${g.id}:${g.version}`).sort().join();

/**
 * Keeps an open guest list up to date with the answers guests send: asks for the list now and then while the
 * page is on the screen, and calls `onChange` only when something in it is different.
 */
export function useLiveGuests(workspaceId: string, list: Versions, onChange: () => void): void {
  const now = useRef({ stamp: '', onChange });
  useEffect(() => {
    now.current = { stamp: stamp(list), onChange };
  });
  useEffect(() => {
    const look = async () => {
      if (document.visibilityState !== 'visible') return;
      const latest = await workspaceApi.guests(workspaceId).catch(() => null); // no connection: the next look will tell
      if (latest && stamp(latest) !== now.current.stamp) now.current.onChange();
    };
    const timer = setInterval(look, EVERY_MS);
    document.addEventListener('visibilitychange', look);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, [workspaceId]);
}
