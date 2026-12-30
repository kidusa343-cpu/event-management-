import type { ListingState, PlanItemStatus, PriceStatus } from '../catalog/workspace.js';

/**
 * Pure workspace rules shared by the API (authoritative) and the web app (display only): how a plan
 * adds up, how far planning has come, and guest-list import/export.
 */

export type PriceLineKind = 'BASE' | 'EXTRA' | 'FEE' | 'DISCOUNT' | 'TAX' | 'CUSTOM' | 'BOOKED';

export interface PriceLine {
  kind: PriceLineKind;
  label: string;
  detail: string | null;
  amountMinor: number;
}

/** What the plan knows about one item's price. `totalMinor` is null when the price is not known. */
export interface ItemPrice {
  status: PriceStatus;
  currency: string | null;
  lines: PriceLine[];
  totalMinor: number | null;
}

export interface BudgetItem {
  status: PlanItemStatus;
  price: ItemPrice;
  listingState: ListingState;
}

export interface CurrencyTotals {
  currency: string;
  /** Listed prices of chosen packages, vehicles, rooms, venue hire… (without extras). */
  listedMinor: number;
  /** Optional extras added to chosen listings. */
  extrasMinor: number;
  /** Amounts the customer entered for things arranged outside the platform. */
  customMinor: number;
  /** Agreed prices of confirmed bookings. */
  bookedMinor: number;
  totalMinor: number;
}

export interface BudgetSummary {
  /** One entry per currency: amounts in different currencies are never added or converted. */
  selected: CurrencyTotals[];
  /** Chosen items without a known price — "Awaiting confirmation", never counted as a number. */
  awaitingCount: number;
  /** Chosen listings that are no longer available; their last known price is still shown. */
  unavailableCount: number;
  /** Saved alternatives are kept apart from the chosen total. */
  saved: { count: number; totals: { currency: string; totalMinor: number }[] };
  budget: { currency: string; amountMinor: number; remainingMinor: number | null; over: boolean } | null;
}

const sum = (lines: readonly PriceLine[], kinds: readonly PriceLineKind[]) =>
  lines.filter((l) => kinds.includes(l.kind)).reduce((total, l) => total + l.amountMinor, 0);

function totalsFor(map: Map<string, CurrencyTotals>, currency: string): CurrencyTotals {
  let t = map.get(currency);
  if (!t) {
    t = { currency, listedMinor: 0, extrasMinor: 0, customMinor: 0, bookedMinor: 0, totalMinor: 0 };
    map.set(currency, t);
  }
  return t;
}

/**
 * The authoritative budget: chosen items add up per currency, split into listed prices, extras,
 * custom amounts and booked prices; unknown prices are counted, not guessed; saved alternatives
 * are summed separately. The budget target compares only with totals in its own currency.
 */
export function summarizeBudget(items: readonly BudgetItem[], budget: { currency: string; amountMinor: number } | null): BudgetSummary {
  const selected = new Map<string, CurrencyTotals>();
  const saved = new Map<string, number>();
  let awaitingCount = 0;
  let unavailableCount = 0;
  let savedCount = 0;

  for (const item of items) {
    const { price } = item;
    if (item.status === 'SAVED') {
      savedCount += 1;
      if (price.totalMinor !== null && price.currency) saved.set(price.currency, (saved.get(price.currency) ?? 0) + price.totalMinor);
      continue;
    }
    if (item.listingState === 'UNAVAILABLE') unavailableCount += 1;
    if (price.status === 'AWAITING' || price.totalMinor === null || !price.currency) {
      awaitingCount += 1;
      continue;
    }
    const t = totalsFor(selected, price.currency);
    if (price.status === 'BOOKED') t.bookedMinor += price.totalMinor;
    else if (price.status === 'CUSTOM') t.customMinor += price.totalMinor;
    else {
      t.extrasMinor += sum(price.lines, ['EXTRA']);
      t.listedMinor += price.totalMinor - sum(price.lines, ['EXTRA']);
    }
    t.totalMinor += price.totalMinor;
  }

  const ordered = [...selected.values()].sort((a, b) =>
    budget && a.currency === budget.currency ? -1 : budget && b.currency === budget.currency ? 1 : a.currency.localeCompare(b.currency),
  );
  let budgetView: BudgetSummary['budget'] = null;
  if (budget) {
    const spent = selected.get(budget.currency)?.totalMinor ?? 0;
    budgetView = { currency: budget.currency, amountMinor: budget.amountMinor, remainingMinor: budget.amountMinor - spent, over: spent > budget.amountMinor };
  }
  return {
    selected: ordered,
    awaitingCount,
    unavailableCount,
    saved: { count: savedCount, totals: [...saved].map(([currency, totalMinor]) => ({ currency, totalMinor })).sort((a, b) => a.currency.localeCompare(b.currency)) },
    budget: budgetView,
  };
}

// ── Planning progress ──────────────────────────────────────────────────────────────────────

export type ProgressStepKey = 'date' | 'place' | 'services' | 'budget' | 'guests' | 'tasks';

export interface ProgressInput {
  hasDate: boolean;
  /** A chosen place, or the location is home/office/other (nothing to choose). */
  placeSettled: boolean;
  selectedServices: number;
  hasBudget: boolean;
  guests: number;
  /** Tasks that still count (not "not needed"). */
  tasksOpen: number;
  tasksDone: number;
}

export interface ProgressStep {
  key: ProgressStepKey;
  done: boolean;
}

/** A gentle measure of how far planning has come: six milestones, not a pile of counters. */
export function planningProgress(p: ProgressInput): { steps: ProgressStep[]; done: number; total: number } {
  const steps: ProgressStep[] = [
    { key: 'date', done: p.hasDate },
    { key: 'place', done: p.placeSettled },
    { key: 'services', done: p.selectedServices > 0 },
    { key: 'budget', done: p.hasBudget },
    { key: 'guests', done: p.guests > 0 },
    { key: 'tasks', done: p.tasksOpen + p.tasksDone > 0 && p.tasksOpen === 0 },
  ];
  return { steps, done: steps.filter((s) => s.done).length, total: steps.length };
}

// ── Guest list import / export ─────────────────────────────────────────────────────────────

export interface ImportedGuest {
  name: string;
  email: string | null;
  phone: string | null;
  group: string | null;
  plusOnes: number;
  dietary: string | null;
  notes: string | null;
}

export interface GuestImportResult {
  guests: ImportedGuest[];
  errors: { line: number; message: string }[];
}

export const MAX_GUEST_IMPORT_ROWS = 2000;

/** RFC 4180-style parsing of one CSV document (quoted fields, doubled quotes, CRLF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"' && field === '') quoted = true;
    else if (ch === ',' || ch === '\t' || ch === ';') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

const HEADER_ALIASES: Record<keyof Omit<ImportedGuest, never>, readonly string[]> = {
  name: ['name', 'full name', 'guest', 'guest name'],
  email: ['email', 'e-mail', 'email address'],
  phone: ['phone', 'mobile', 'telephone', 'phone number'],
  group: ['group', 'side', 'category'],
  plusOnes: ['plus ones', 'plus-ones', 'plusones', '+1', 'plus one', 'extra guests'],
  dietary: ['dietary', 'diet', 'dietary requirements', 'allergies'],
  notes: ['notes', 'note', 'comments'],
};

/**
 * Imports a guest list from CSV (comma, semicolon or tab separated). A header row is recognised by
 * common column names; without one, columns are name, email, phone, group. Rows without a name are
 * reported, not guessed.
 */
export function importGuests(text: string): GuestImportResult {
  const rows = parseCsv(text);
  const errors: GuestImportResult['errors'] = [];
  if (rows.length === 0) return { guests: [], errors: [{ line: 1, message: 'The file is empty.' }] };
  const header = rows[0]!.map((h) => h.trim().toLowerCase());
  const columns = new Map<keyof ImportedGuest, number>();
  for (const [key, aliases] of Object.entries(HEADER_ALIASES) as [keyof ImportedGuest, readonly string[]][]) {
    const index = header.findIndex((h) => aliases.includes(h));
    if (index >= 0) columns.set(key, index);
  }
  const hasHeader = columns.has('name');
  if (!hasHeader) ['name', 'email', 'phone', 'group'].forEach((k, i) => columns.set(k as keyof ImportedGuest, i));
  const body = hasHeader ? rows.slice(1) : rows;
  if (body.length > MAX_GUEST_IMPORT_ROWS) {
    return { guests: [], errors: [{ line: 1, message: `At most ${MAX_GUEST_IMPORT_ROWS} guests can be imported at once.` }] };
  }
  const guests: ImportedGuest[] = [];
  const cell = (row: string[], key: keyof ImportedGuest) => {
    const i = columns.get(key);
    const v = i === undefined ? '' : (row[i] ?? '').trim();
    return v === '' ? null : v;
  };
  for (const [i, row] of body.entries()) {
    const line = i + (hasHeader ? 2 : 1);
    const fail = (message: string) => errors.push({ line, message });
    const name = cell(row, 'name');
    if (!name) {
      fail('Missing a name.');
      continue;
    }
    if (name.length > 120) {
      fail('The name is too long.');
      continue;
    }
    const email = cell(row, 'email');
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      fail(`"${email.slice(0, 60)}" is not an email address.`);
      continue;
    }
    const plus = cell(row, 'plusOnes');
    const plusOnes = plus === null ? 0 : Number(plus);
    if (!Number.isInteger(plusOnes) || plusOnes < 0 || plusOnes > 20) {
      fail('Plus-ones must be a whole number from 0 to 20.');
      continue;
    }
    const clip = (v: string | null, n: number) => (v === null ? null : v.slice(0, n));
    guests.push({
      name,
      email: email?.toLowerCase() ?? null,
      phone: clip(cell(row, 'phone'), 40),
      group: clip(cell(row, 'group'), 60),
      plusOnes,
      dietary: clip(cell(row, 'dietary'), 300),
      notes: clip(cell(row, 'notes'), 1000),
    });
  }
  return { guests, errors };
}

/** A spreadsheet cell that cannot be interpreted as a formula (CSV injection) and is CSV-quoted. */
export function csvCell(value: string | number | null | undefined): string {
  let v = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(v)) v = `'${v}`;
  return /[",\n\r;]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export function toCsv(header: readonly string[], rows: readonly (readonly (string | number | null)[])[]): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
