import {
  BOOKING_MODES,
  addDays,
  dayOfWeekOfDate,
  localDateOf,
  periodFree,
  slotsForPeriod,
  type BookingMode,
  type BookingPeriod,
  type OptionAvailability,
} from '@event-platform/shared';
import { Errors } from '../../lib/errors.js';
import type { Prisma, PrismaClient } from '../../lib/prisma.js';
import { VENDOR_OPTION_INCLUDE } from '../workspaces/pricing.js';

type Db = PrismaClient | Prisma.TransactionClient;

/** How far ahead an option's calendar is shown in one response. */
export const CALENDAR_DAYS = 62;
/** How far ahead an option can be booked at all. */
export const BOOKING_HORIZON_DAYS = 365;

export const isoDate = (d: Date) => d.toISOString().slice(0, 10);
const dbDate = (d: string) => new Date(`${d}T00:00:00Z`);

/** A published vendor option with everything needed to show and book its calendar. */
export async function loadBookableOption(db: Db, vendorSlug: string, optionSlug: string) {
  const vendor = await db.vendor.findFirst({
    where: { slug: vendorSlug, status: 'PUBLISHED' },
    select: {
      id: true,
      slug: true,
      name: true,
      category: true,
      currency: true,
      timezone: true,
      workingDays: true,
      leadTimeDays: true,
      city: true,
      region: true,
      images: { orderBy: { position: 'asc' }, take: 1, select: { url: true, alt: true } },
      services: { where: { slug: optionSlug, active: true }, include: VENDOR_OPTION_INCLUDE },
    },
  });
  const option = vendor?.services[0];
  if (!vendor || !option) throw Errors.notFound('Vendor option');
  return { vendor, option, mode: BOOKING_MODES[vendor.category] };
}

export type BookableOption = Awaited<ReturnType<typeof loadBookableOption>>;

/** The periods this option is booked in: the category's periods, narrowed to the ones the supplier offers. */
export function offeredPeriods(mode: BookingMode, own: readonly BookingPeriod[]): BookingPeriod[] {
  if (mode.kind !== 'PERIOD') return [];
  return own.length ? mode.periods.filter((p) => own.includes(p)) : [...mode.periods];
}

export interface OptionCalendar {
  today: string;
  /** Dates the vendor or the option is closed (supplier-managed). */
  closed: Set<string>;
  /** Slots already booked per date. */
  taken: Map<string, Set<string>>;
}

/** Blocked dates and booked slots of one option between two dates (inclusive). */
export async function loadCalendar(db: Db, b: BookableOption, from: string, to: string, now: Date): Promise<OptionCalendar> {
  const range = { gte: dbDate(from), lte: dbDate(to) };
  const [vendorBlocks, optionBlocks, slots] = await Promise.all([
    db.vendorBlackout.findMany({ where: { vendorId: b.vendor.id, date: range }, select: { date: true } }),
    db.vendorServiceBlackout.findMany({ where: { serviceId: b.option.id, date: range }, select: { date: true } }),
    db.vendorBookingSlot.findMany({ where: { serviceId: b.option.id, date: range }, select: { date: true, slot: true } }),
  ]);
  const taken = new Map<string, Set<string>>();
  for (const s of slots) {
    const d = isoDate(s.date);
    taken.set(d, (taken.get(d) ?? new Set()).add(s.slot));
  }
  return {
    today: localDateOf(now, b.vendor.timezone),
    closed: new Set([...vendorBlocks, ...optionBlocks].map((x) => isoDate(x.date))),
    taken,
  };
}

export type DayStatus = OptionAvailability['days'][number];

/** Whether a date can be booked, and which periods are still free on it. */
export function dayStatus(b: BookableOption, cal: OptionCalendar, date: string): DayStatus {
  const none = (status: DayStatus['status']): DayStatus => ({ date, status, freePeriods: [] });
  if (date < cal.today) return none('PAST');
  if (date < addDays(cal.today, b.vendor.leadTimeDays) || date > addDays(cal.today, BOOKING_HORIZON_DAYS)) return none('TOO_SOON');
  if (!b.vendor.workingDays.includes(dayOfWeekOfDate(date)) || cal.closed.has(date)) return none('CLOSED');
  const taken = cal.taken.get(date) ?? new Set<string>();
  if (b.mode.kind !== 'PERIOD') return taken.size ? none('BOOKED') : { date, status: 'AVAILABLE', freePeriods: [] };
  const free = offeredPeriods(b.mode, b.option.periods).filter((p) => periodFree(b.mode, p, taken));
  if (free.length === 0) return none('BOOKED');
  return { date, status: taken.size ? 'PARTLY_BOOKED' : 'AVAILABLE', freePeriods: free };
}

export function calendarFor(b: BookableOption, cal: OptionCalendar, from: string, days: number): OptionAvailability {
  const out: DayStatus[] = [];
  for (let i = 0; i < days; i += 1) out.push(dayStatus(b, cal, addDays(from, i)));
  return {
    today: cal.today,
    category: b.vendor.category,
    mode: b.mode.kind,
    periods: offeredPeriods(b.mode, b.option.periods),
    maxDays: b.mode.kind === 'DAYS' ? b.mode.maxDays : null,
    days: out,
  };
}

/** The (date, slot) rows a booking occupies; the unique index on them makes double booking impossible. */
export function slotRows(b: BookableOption, dates: readonly string[], period: BookingPeriod | null) {
  const slots = slotsForPeriod(b.mode, period);
  return dates.flatMap((d) => slots.map((slot) => ({ serviceId: b.option.id, date: dbDate(d), slot })));
}
