import type { GuestInvitation } from '../schemas/invitation.js';

/** What the invitation says: the planner's own words, else what follows from the event. */
export function invitationWords({ own, automatic }: Pick<GuestInvitation, 'own' | 'automatic'>) {
  return {
    title: own.title || automatic.title,
    intro: own.intro ?? automatic.intro,
    greeting: own.greeting ?? automatic.greeting,
    message: own.message ?? automatic.message,
    time: (own.time ?? automatic.time) || null,
    place: (own.place ?? automatic.place) || null,
  };
}
export type InvitationWords = ReturnType<typeof invitationWords>;

/** "Dear Meron,". Without a greeting only the name; on the link for everybody "Dear guest,". */
export const greetGuest = (greeting: string, name: string | null): string => `${[greeting.trim(), name?.trim() || 'guest'].filter(Boolean).join(' ')},`;

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const;

/** "Saturday, 20 March 2027", or from the first day to the last. Built by hand: server and browser always agree. */
export function invitationDate(start: string | null, end: string | null): string | null {
  if (!start) return null;
  const parts = (date: string) => {
    const d = new Date(`${date}T00:00:00Z`);
    return { weekday: WEEKDAYS[d.getUTCDay()]!, day: d.getUTCDate(), month: MONTHS[d.getUTCMonth()]!, year: d.getUTCFullYear() };
  };
  const a = parts(start);
  if (!end || end <= start) return `${a.weekday}, ${a.day} ${a.month} ${a.year}`;
  const b = parts(end);
  const last = `${b.day} ${b.month} ${b.year}`;
  if (a.year !== b.year) return `${a.day} ${a.month} ${a.year} – ${last}`;
  return a.month === b.month ? `${a.day} – ${last}` : `${a.day} ${a.month} – ${last}`;
}

/** Answers are taken until the event's last day is over everywhere on earth. */
export function answersClosed(start: string | null, end: string | null, now: Date): boolean {
  const last = end ?? start;
  return last !== null && now.getTime() >= Date.parse(`${last}T00:00:00Z`) + 36 * 3_600_000;
}
