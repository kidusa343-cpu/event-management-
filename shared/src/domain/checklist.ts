import { recommendationFor } from '../catalog/checklist.js';
import type { PlanCategory, TaskStatus } from '../catalog/workspace.js';

/**
 * How a recommendation on the checklist is ticked off: worked out from what the event already has, each
 * time the list is read. Nothing has to be kept in step, so a cancelled choice opens its item again.
 */

/** Something in My Choices (booked or not). */
export interface ChosenService {
  id: string;
  category: PlanCategory;
  title: string;
  subtitle: string | null;
  /** What to call it on the checklist: the supplier, or the thing itself. */
  name: string;
  /** The supplier's marketplace tags, `key:value`. */
  tags: readonly string[];
  /** Arranged by the customer outside the platform. */
  own: boolean;
  booked: boolean;
  /** Whether the listing can still be booked. */
  available: boolean;
}

export interface ChecklistFacts {
  items: readonly ChosenService[];
  guests: number;
  hasBudget: boolean;
  /** Entries on the schedule, without deadlines and reminders. */
  planned: number;
}

export const COMPLETION_KINDS = ['BOOKED', 'OWN', 'CHOSEN', 'GUESTS', 'BUDGET', 'SCHEDULE'] as const;
export type CompletionKind = (typeof COMPLETION_KINDS)[number];
export interface Completion {
  kind: CompletionKind;
  names: string[];
}

/** Recommendations that are only a part of their category, by the supplier's tags or by name. */
const PARTS: Readonly<Record<string, { tags: readonly string[]; words: RegExp }>> = {
  cake: { tags: ['cuisine:pastry'], words: /\b(cakes?|cupcakes?|pastr(y|ies))\b/i },
  makeup: { tags: ['service:makeup', 'service:hair'], words: /\b(make[- ]?up|hair|hairstyl\w*|beauty)\b/i },
  invitations: { tags: ['service:stationery'], words: /\b(invitations?|invites?|stationery|save[- ]the[- ]dates?)\b/i },
};

/** Named like it, or from a supplier who does nothing else of that kind. */
function isPart(key: string, item: ChosenService): boolean {
  const part = PARTS[key];
  if (!part) return false;
  if (part.words.test(`${item.title} ${item.subtitle ?? ''}`)) return true;
  const facet = part.tags[0]!.split(':')[0]!;
  const offers = item.tags.filter((t) => t.startsWith(`${facet}:`));
  return offers.length > 0 && offers.every((t) => part.tags.includes(t));
}

function arranges(key: string, category: PlanCategory, item: ChosenService): boolean {
  if (item.category !== category || !(item.booked || item.available)) return false;
  if (key in PARTS) return isPart(key, item);
  return !(key === 'food' && isPart('cake', item));
}

/** Chosen and booked are two different things to untick for; a booking that is unticked was a choice as well. */
const marks = (i: ChosenService): string[] => (i.booked ? [`${i.id}:booked`, i.id] : [i.id]);

/**
 * What has ticked a recommendation off, or null while it is open. `reopenedFor` holds what the customer
 * unticked it for: that no longer counts; a later choice does, and so does booking the same one.
 */
export function completedBy(key: string, facts: ChecklistFacts, reopenedFor: readonly string[] = []): (Completion & { ids: string[] }) | null {
  const r = recommendationFor(key);
  if (!r) return null;
  if (r.section === 'guests') return facts.guests > 0 && !reopenedFor.includes('guests') ? { kind: 'GUESTS', names: [], ids: ['guests'] } : null;
  if (r.section === 'budget') return facts.hasBudget && !reopenedFor.includes('budget') ? { kind: 'BUDGET', names: [], ids: ['budget'] } : null;
  if (r.section === 'schedule') return facts.planned > 0 && !reopenedFor.includes('schedule') ? { kind: 'SCHEDULE', names: [], ids: ['schedule'] } : null;
  if (!r.category) return null;
  const category = r.category;
  const found = facts.items.filter((i) => arranges(key, category, i) && !reopenedFor.includes(marks(i)[0]!));
  if (found.length === 0) return null;
  const kinds = found.map((i) => (i.booked ? 'BOOKED' : i.own ? 'OWN' : 'CHOSEN'));
  const kind = (['BOOKED', 'OWN', 'CHOSEN'] as const).find((k) => kinds.includes(k))!;
  return { kind, names: [...new Set(found.filter((_, i) => kinds[i] === kind).map((i) => i.name))], ids: found.flatMap(marks) };
}

/** An item as the customer sees it: open recommendations are done once they are arranged. */
export function withCompletion(
  item: { status: TaskStatus; suggestedKey: string | null; reopenedFor: readonly string[] },
  facts: ChecklistFacts | undefined,
): { status: TaskStatus; completedBy: Completion | null } {
  if (!item.suggestedKey || !facts || item.status === 'NOT_NEEDED') return { status: item.status, completedBy: null };
  const by = completedBy(item.suggestedKey, facts, item.reopenedFor);
  return by ? { status: 'DONE', completedBy: { kind: by.kind, names: by.names } } : { status: item.status, completedBy: null };
}

export interface ChecklistSummary {
  total: number;
  done: string[];
  left: string[];
}

/** What is done and what is left; the steps of an item and things not needed do not count. */
export function checklistSummary(items: readonly { title: string; status: TaskStatus; parentId: string | null }[]): ChecklistSummary {
  const counted = items.filter((i) => i.parentId === null && i.status !== 'NOT_NEEDED');
  const done = counted.filter((i) => i.status === 'DONE').map((i) => i.title);
  const left = counted.filter((i) => i.status !== 'DONE').map((i) => i.title);
  return { total: counted.length, done, left };
}
