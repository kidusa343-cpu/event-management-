'use client';

import { useState, useSyncExternalStore } from 'react';
import { copyText } from '@/lib/copy';
import { useWorkspace } from './WorkspaceContext';

const never = () => () => undefined;
/** Phones and tablets have a share menu with all their messaging apps in it; at a computer copying is quicker. */
const hasShareMenu = () => typeof navigator.share === 'function' && window.matchMedia('(pointer: coarse)').matches;

export const invitationUrl = (token: string) => `${window.location.origin}/rsvp/${token}`;

/** Hands an invitation link to the planner to send: the device's own share menu, else the clipboard. */
export function ShareLink({ token, text, to, className = 'button button--secondary button--small', onShared }: { token: string; text: string; to: string | null; className?: string; onShared?: () => void }) {
  const { notify } = useWorkspace();
  const menu = useSyncExternalStore(never, hasShareMenu, () => false);
  const [copied, setCopied] = useState(false);

  async function share() {
    const url = invitationUrl(token);
    if (menu) {
      try {
        await navigator.share({ text, url });
        onShared?.();
      } catch (error) {
        if ((error as DOMException).name !== 'AbortError') notify('Your phone could not open its share menu. Please try again.');
      }
      return;
    }
    if (await copyText(url)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
      notify(to ? `Link for ${to} copied. Paste it into a message.` : 'Shared link copied. Paste it into a message.');
    } else window.prompt('Copy this link:', url); // shown selected, ready to copy by hand
    onShared?.();
  }

  return (
    <button type="button" className={className} aria-label={to ? (menu ? `Send link to ${to}` : `Copy link for ${to}`) : menu ? 'Send the shared link' : 'Copy the shared link'} onClick={share}>
      {menu ? 'Send link' : copied ? 'Copied' : 'Copy link'}
    </button>
  );
}
