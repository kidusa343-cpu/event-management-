import { inviteTokenSchema } from '@event-platform/shared';

/** Somebody who answered on a shared link finds their own answer again on the same device. */
const key = (sharedToken: string) => `rsvp:${sharedToken}`;

export function rememberAnswer(sharedToken: string, ownToken: string): void {
  try {
    localStorage.setItem(key(sharedToken), ownToken);
  } catch {
    // Private windows may refuse: the guest still has the address, and can copy it.
  }
}

export function rememberedAnswer(sharedToken: string): string | null {
  try {
    return inviteTokenSchema.safeParse(localStorage.getItem(key(sharedToken))).data ?? null;
  } catch {
    return null;
  }
}
