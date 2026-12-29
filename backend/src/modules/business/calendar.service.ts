import {
  BOOKING_MODES,
  CALENDAR_AHEAD_DAYS as AHEAD_DAYS,
  CALENDAR_BACK_DAYS as BACK_DAYS,
  addDays,
  bookingWhenLabel,
  dayOfWeekOfDate,
  localDateOf,
  localTimeToUtc,
  periodFree,
  type BookingPeriod,
  type BusinessCalendar,
  type CalendarDay,
  type CalendarTarget,
  type SetCalendarDates,
} from '@event-platform/shared';
import type { Clock } from '../../lib/clock.js';
import { Errors } from '../../lib/errors.js';
import { changeListing } from '../../lib/listing-lock.js';
import type { PrismaClient } from '../../lib/prisma.js';
import { bookedOption } from '../bookings/booked-option.js';
import { isoDate, offeredPeriods } from '../bookings/vendor-calendar.js';
import { VENUE_PERIODS, venueCalendar, venueWindows } from '../venues/periods.js';
import { SCHEDULING_INCLUDE } from '../venues/scheduling.js';
import { auditBusiness, type BusinessActor } from './actor.js';

/** Changes may wait a moment for bookings in progress (listing-lock.ts). */
const TX = { maxWait: 10_000, timeout: 15_000 };

const dbDate = (d: string) => new Date(`${d}T00:00:00Z`);

function monthDates(month: string): string[] {
  const out: string[] = [];
  for (let d = `${month}-01`; d.startsWith(month); d = addDays(d, 1)) out.push(d);
  return out;
}

interface DayBooking {
  id: string;
  source: 'VENUE' | 'VENDOR';
  label: string;
  customer: string;
}

/** Dates in words for a message: at most three, then a count. */
const listDates = (dates: string[]) => {
  const sorted = [...dates].sort();
  const shown = sorted.slice(0, 3).map((d) => bookingWhenLabel(d, null, null)).join(', ');
  return sorted.length > 3 ? `${shown} and ${sorted.length - 3} more` : shown;
};

/**
 * One month of a venue, a whole listing, or a single option (one vehicle, one room…) as the business
 * sees it. The same blocked dates and bookings decide what customers can book, so switching a date
 * off here closes it on the marketplace at once.
 */
export class CalendarService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly clock: Clock,
  ) {}

  private month(today: string, month: string | undefined): string {
    // With only a few days left in a month, the next one is the one to look at.
    const wanted = month ?? addDays(today, 6).slice(0, 7);
    if (wanted < addDays(today, -BACK_DAYS).slice(0, 7) || wanted > addDays(today, AHEAD_DAYS).slice(0, 7)) {
      throw Errors.validation([{ path: 'month', message: 'The calendar covers one year back and two years ahead.' }]);
    }
    return wanted;
  }

  private async venue(organizationId: string, id: string) {
    const venue = await this.prisma.venue.findFirst({ where: { id, organizationId }, include: SCHEDULING_INCLUDE });
    if (!venue) throw Errors.notFound('Venue');
    return venue;
  }

  private async listing(organizationId: string, id: string) {
    const vendor = await this.prisma.vendor.findFirst({ where: { id, organizationId }, select: { id: true, name: true, category: true, timezone: true, workingDays: true } });
    if (!vendor) throw Errors.notFound('Listing');
    return vendor;
  }

  private async option(organizationId: string, id: string) {
    const option = await this.prisma.vendorService.findFirst({
      where: { id, vendor: { organizationId } },
      select: { id: true, name: true, periods: true, vendor: { select: { id: true, category: true, timezone: true, workingDays: true } } },
    });
    if (!option) throw Errors.notFound('Option');
    return option;
  }

  async get(organizationId: string, target: CalendarTarget, id: string, month: string | undefined): Promise<BusinessCalendar> {
    if (target === 'venue') return this.venueMonth(organizationId, id, month);
    if (target === 'listing') return this.listingMonth(organizationId, id, month);
    return this.optionMonth(organizationId, id, month);
  }

  private async venueMonth(organizationId: string, id: string, wanted: string | undefined): Promise<BusinessCalendar> {
    const venue = await this.venue(organizationId, id);
    const now = this.clock();
    const today = localDateOf(now, venue.timezone);
    const month = this.month(today, wanted);
    const dates = monthDates(month);
    const start = localTimeToUtc(dates[0]!, 0, venue.timezone);
    const end = localTimeToUtc(addDays(dates.at(-1)!, 1), 0, venue.timezone);
    const [calendar, blocks, bookings] = await Promise.all([
      venueCalendar(this.prisma, venue, dates[0]!, dates.length, now),
      this.prisma.venueBlackout.findMany({ where: { venueId: id, startsAt: { lt: end }, endsAt: { gt: start } }, select: { startsAt: true, endsAt: true, reason: true } }),
      this.prisma.booking.findMany({
        where: { venueId: id, status: 'CONFIRMED', startsAt: { gte: start, lt: end } },
        orderBy: { startsAt: 'asc' },
        select: { id: true, startsAt: true, period: true, customer: { select: { displayName: true } } },
      }),
    ]);
    const booked = new Map<string, DayBooking[]>();
    for (const b of bookings) {
      const date = localDateOf(b.startsAt, venue.timezone);
      booked.set(date, [...(booked.get(date) ?? []), { id: b.id, source: 'VENUE', label: bookingWhenLabel(date, null, b.period), customer: b.customer.displayName }]);
    }
    const status = new Map(calendar.days.map((d) => [d.date, d.status]));
    const days = dates.map((date): CalendarDay => {
      const from = localTimeToUtc(date, 0, venue.timezone);
      const to = localTimeToUtc(addDays(date, 1), 0, venue.timezone);
      const block = blocks.find((b) => b.startsAt < to && b.endsAt > from);
      const s = status.get(date);
      const state: CalendarDay['state'] =
        s === 'PAST' ? 'PAST' : s === 'BOOKED' ? 'BOOKED' : block ? 'BLOCKED' : s === 'PARTLY_BOOKED' ? 'PARTLY_BOOKED' : s === 'CLOSED' ? 'CLOSED' : 'OPEN';
      return { date, state, reason: block?.reason ?? null, blockedByListing: false, bookings: booked.get(date) ?? [] };
    });
    const windows = venueWindows(venue);
    return {
      target: 'venue',
      id,
      listingId: id,
      name: venue.name,
      category: 'VENUES',
      today,
      month,
      days,
      periods: VENUE_PERIODS.map((p) => ({ period: p, offered: windows[p] !== null, window: windows[p] ? [windows[p][0], windows[p][1]] : null })),
    };
  }

  /** Confirmed vendor bookings by date, for one option or a whole listing. */
  private async vendorBookings(where: { serviceId: string } | { vendorId: string }, dates: string[], withOption: boolean) {
    const rows = await this.prisma.vendorBooking.findMany({
      where: { ...where, status: 'CONFIRMED', startDate: { lte: dbDate(dates.at(-1)!) }, endDate: { gte: dbDate(dates[0]!) } },
      orderBy: { startDate: 'asc' },
      select: { id: true, startDate: true, endDate: true, period: true, configuration: true, service: { select: { name: true } }, customer: { select: { displayName: true } } },
    });
    const byDate = new Map<string, DayBooking[]>();
    for (const b of rows) {
      const when = bookingWhenLabel(isoDate(b.startDate), isoDate(b.endDate), b.period);
      const entry: DayBooking = { id: b.id, source: 'VENDOR', label: withOption ? `${bookedOption(b.configuration, b.service).name} · ${when}` : when, customer: b.customer.displayName };
      for (let d = isoDate(b.startDate); d <= isoDate(b.endDate); d = addDays(d, 1)) byDate.set(d, [...(byDate.get(d) ?? []), entry]);
    }
    return byDate;
  }

  private vendorBlocks(vendorId: string, dates: string[]) {
    return this.prisma.vendorBlackout.findMany({ where: { vendorId, date: { gte: dbDate(dates[0]!), lte: dbDate(dates.at(-1)!) } }, select: { date: true, reason: true } });
  }

  private async listingMonth(organizationId: string, id: string, wanted: string | undefined): Promise<BusinessCalendar> {
    const vendor = await this.listing(organizationId, id);
    const today = localDateOf(this.clock(), vendor.timezone);
    const month = this.month(today, wanted);
    const dates = monthDates(month);
    const [blocks, booked] = await Promise.all([this.vendorBlocks(id, dates), this.vendorBookings({ vendorId: id }, dates, true)]);
    const blocked = new Map(blocks.map((b) => [isoDate(b.date), b.reason]));
    const days = dates.map((date): CalendarDay => {
      const bookings = booked.get(date) ?? [];
      const state: CalendarDay['state'] =
        date < today ? 'PAST' : blocked.has(date) ? 'BLOCKED' : !vendor.workingDays.includes(dayOfWeekOfDate(date)) ? 'CLOSED' : bookings.length ? 'PARTLY_BOOKED' : 'OPEN';
      return { date, state, reason: blocked.get(date) ?? null, blockedByListing: blocked.has(date), bookings };
    });
    return { target: 'listing', id, listingId: id, name: vendor.name, category: vendor.category, today, month, days, periods: [] };
  }

  private async optionMonth(organizationId: string, id: string, wanted: string | undefined): Promise<BusinessCalendar> {
    const option = await this.option(organizationId, id);
    const { vendor } = option;
    const today = localDateOf(this.clock(), vendor.timezone);
    const month = this.month(today, wanted);
    const dates = monthDates(month);
    const range = { gte: dbDate(dates[0]!), lte: dbDate(dates.at(-1)!) };
    const [listingBlocks, optionBlocks, slots, booked] = await Promise.all([
      this.vendorBlocks(vendor.id, dates),
      this.prisma.vendorServiceBlackout.findMany({ where: { serviceId: id, date: range }, select: { date: true, reason: true } }),
      this.prisma.vendorBookingSlot.findMany({ where: { serviceId: id, date: range }, select: { date: true, slot: true } }),
      this.vendorBookings({ serviceId: id }, dates, false),
    ]);
    const mode = BOOKING_MODES[vendor.category];
    const offered = offeredPeriods(mode, option.periods);
    const wholeListing = new Map(listingBlocks.map((b) => [isoDate(b.date), b.reason]));
    const own = new Map(optionBlocks.map((b) => [isoDate(b.date), b.reason]));
    const taken = new Map<string, Set<string>>();
    for (const s of slots) taken.set(isoDate(s.date), (taken.get(isoDate(s.date)) ?? new Set()).add(s.slot));
    const days = dates.map((date): CalendarDay => {
      const slotsTaken = taken.get(date);
      const full = slotsTaken ? mode.kind !== 'PERIOD' || offered.every((p) => !periodFree(mode, p, slotsTaken)) : false;
      const blocked = wholeListing.has(date) || own.has(date);
      const state: CalendarDay['state'] =
        date < today ? 'PAST' : full ? 'BOOKED' : blocked ? 'BLOCKED' : !vendor.workingDays.includes(dayOfWeekOfDate(date)) ? 'CLOSED' : slotsTaken ? 'PARTLY_BOOKED' : 'OPEN';
      return { date, state, reason: own.get(date) ?? wholeListing.get(date) ?? null, blockedByListing: wholeListing.has(date), bookings: booked.get(date) ?? [] };
    });
    return {
      target: 'option',
      id,
      listingId: vendor.id,
      name: option.name,
      category: vendor.category,
      today,
      month,
      days,
      periods: mode.kind === 'PERIOD' ? mode.periods.map((p: BookingPeriod) => ({ period: p, offered: offered.includes(p), window: null })) : [],
    };
  }

  // ── Changing dates ────────────────────────────────────────────────────────────────────────────

  /** Opens or closes the chosen dates together: either all of them change, or none. */
  async setDates(a: BusinessActor, target: CalendarTarget, id: string, input: SetCalendarDates): Promise<void> {
    const dates = [...new Set(input.dates)].sort();
    const reason = input.reason || 'Not available';
    if (target === 'venue') return this.setVenueDates(a, id, dates, input.available, reason);

    const option = target === 'option' ? await this.option(a.organizationId, id) : null;
    const vendor = option ? option.vendor : await this.listing(a.organizationId, id);
    this.notPast(dates, localDateOf(this.clock(), vendor.timezone));
    const inDates = { in: dates.map(dbDate) };

    await this.prisma.$transaction(async (tx) => {
      await changeListing(tx, vendor.id); // bookings being made for these dates finish first, and are seen below
      if (!option) {
        // Existing bookings stay confirmed; the listing simply takes no new ones on these dates.
        if (input.available) await tx.vendorBlackout.deleteMany({ where: { vendorId: id, date: inDates } });
        else await tx.vendorBlackout.createMany({ data: dates.map((d) => ({ vendorId: id, date: dbDate(d), reason })), skipDuplicates: true });
      } else if (input.available) {
        const closed = await tx.vendorBlackout.findMany({ where: { vendorId: vendor.id, date: inDates }, select: { date: true } });
        if (closed.length) throw Errors.conflict(`The whole listing is unavailable on ${listDates(closed.map((c) => isoDate(c.date)))}. Open it for the whole listing first.`);
        await tx.vendorServiceBlackout.deleteMany({ where: { serviceId: id, date: inDates } });
      } else {
        const booked = await tx.vendorBookingSlot.findMany({ where: { serviceId: id, date: inDates }, distinct: ['date'], select: { date: true } });
        if (booked.length) throw Errors.conflict(`${option.name} is booked on ${listDates(booked.map((b) => isoDate(b.date)))}, so it cannot be switched off then.`);
        await tx.vendorServiceBlackout.createMany({ data: dates.map((d) => ({ serviceId: id, date: dbDate(d), reason })), skipDuplicates: true });
      }
      await auditBusiness(tx, a, input.available ? 'calendar.opened' : 'calendar.closed', option ? 'vendor_service' : 'listing', id, { dates });
    }, TX);
  }

  private notPast(dates: string[], today: string): void {
    if (dates.some((d) => d < today)) throw Errors.validation([{ path: 'dates', message: 'Dates in the past cannot be changed.' }]);
    if (dates.some((d) => d > addDays(today, AHEAD_DAYS))) throw Errors.validation([{ path: 'dates', message: 'Choose dates within the next two years.' }]);
  }

  private async setVenueDates(a: BusinessActor, id: string, dates: string[], available: boolean, reason: string): Promise<void> {
    const venue = await this.venue(a.organizationId, id);
    this.notPast(dates, localDateOf(this.clock(), venue.timezone));
    const days = dates.map((date) => ({ date, start: localTimeToUtc(date, 0, venue.timezone), end: localTimeToUtc(addDays(date, 1), 0, venue.timezone) }));
    await this.prisma.$transaction(async (tx) => {
      await changeListing(tx, id);
      const span = { venueId: id, startsAt: { lt: days.at(-1)!.end }, endsAt: { gt: days[0]!.start } };
      if (available) {
        for (const d of days) await tx.venueBlackout.deleteMany({ where: { venueId: id, startsAt: d.start, endsAt: d.end } });
        const left = await tx.venueBlackout.findMany({ where: span, select: { startsAt: true, endsAt: true } });
        const still = days.filter((d) => left.some((b) => b.startsAt < d.end && b.endsAt > d.start));
        if (still.length) throw Errors.conflict(`${listDates(still.map((d) => d.date))} is part of a longer closure and cannot be opened on its own.`);
      } else {
        const bookings = await tx.booking.findMany({ where: { venueId: id, status: 'CONFIRMED', blockStartsAt: { lt: days.at(-1)!.end }, blockEndsAt: { gt: days[0]!.start } }, select: { blockStartsAt: true, blockEndsAt: true } });
        const booked = days.filter((d) => bookings.some((b) => b.blockStartsAt < d.end && b.blockEndsAt > d.start));
        if (booked.length) throw Errors.conflict(`${venue.name} is booked on ${listDates(booked.map((d) => d.date))}, so it cannot be switched off then.`);
        const existing = await tx.venueBlackout.findMany({ where: span, select: { startsAt: true, endsAt: true } });
        const fresh = days.filter((d) => !existing.some((b) => b.startsAt <= d.start && b.endsAt >= d.end));
        await tx.venueBlackout.createMany({ data: fresh.map((d) => ({ venueId: id, startsAt: d.start, endsAt: d.end, reason })) });
      }
      await auditBusiness(tx, a, available ? 'calendar.opened' : 'calendar.closed', 'listing', id, { dates });
    }, TX);
  }
}
