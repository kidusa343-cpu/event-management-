import { describe, expect, it } from 'vitest';
import { PLAN_CATEGORIES } from '@event-platform/shared';
import { describeProposal } from '@/components/workspace/SuggestionThread';
import {
  AWAITING,
  amountInput,
  categoryFromSlug,
  CATEGORY_SLUGS,
  countdown,
  formatEventDates,
  itemBadges,
  parseAmount,
  priceText,
  suggestionKindFor,
  WORKSPACE_SECTIONS,
} from '@/lib/workspace-format';
import { itemFixture } from '../workspace-fixtures';

describe('WS-FMT workspace formatting', () => {
  it('WS-FMT-01 parses amounts in integer minor units without float rounding and rejects junk', () => {
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('1,250.5')).toBe(125_050);
    expect(parseAmount('0.29')).toBe(29); // 0.29 * 100 = 28.999… in floating point
    expect(parseAmount('150000')).toBe(15_000_000);
    for (const bad of ['-5', '1.234', 'abc', '1e5', '99999999.99']) expect(parseAmount(bad)).toBeNaN();
    expect(amountInput(125_050)).toBe('1250.50');
    expect(amountInput(15_000_000)).toBe('150000');
    expect(amountInput(null)).toBe('');
  });

  it('WS-FMT-02 never shows a made-up number for an unknown price', () => {
    expect(priceText({ status: 'AWAITING', currency: null, totalMinor: null })).toBe(AWAITING);
    expect(priceText({ status: 'LISTED', currency: null, totalMinor: 100 })).toBe(AWAITING);
    expect(priceText({ status: 'LISTED', currency: 'ETB', totalMinor: 1_350_000 })).toMatch(/13,500/);
  });

  it('WS-FMT-03 labels saved, chosen and booked as different states', () => {
    expect(itemBadges(itemFixture()).map((b) => b.label)).toEqual(['Maybe']);
    expect(itemBadges(itemFixture({ status: 'SELECTED' })).map((b) => b.label)).toEqual(['My Choices · not booked']);
    const booked = itemFixture({ status: 'SELECTED', price: { ...itemFixture().price, status: 'BOOKED' } });
    expect(itemBadges(booked).map((b) => b.label)).toEqual(['Booked']);
    expect(itemBadges(itemFixture({ source: 'CUSTOM', listingState: 'UNAVAILABLE' })).map((b) => b.label)).toEqual(['Maybe', 'Arranged by you', 'No longer available']);
    expect(itemBadges(itemFixture({ listingState: 'CHANGED' })).map((b) => b.label)).toContain('New price to review');
  });

  it('WS-FMT-04 formats single and multi-day dates and countdowns', () => {
    expect(formatEventDates(null, null)).toBeNull();
    expect(formatEventDates('2027-03-20', null)).toBe('Sat, 20 Mar 2027');
    expect(formatEventDates('2027-03-20', '2027-03-22')).toBe('20 – 22 Mar 2027');
    expect(formatEventDates('2027-02-28', '2027-03-02')).toBe('28 Feb – 2 Mar 2027');
    const today = new Date('2027-03-18T22:00:00Z');
    expect(countdown('2027-03-20', today)).toBe('In 2 days');
    expect(countdown('2027-03-19', today)).toBe('Tomorrow');
    expect(countdown('2027-03-18', today)).toBe('Today');
    expect(countdown('2027-03-15', today)).toBe('3 days ago');
  });

  it('WS-FMT-05 maps every plan category to a studio URL and back, and to a suggestion kind', () => {
    for (const c of PLAN_CATEGORIES) expect(categoryFromSlug(CATEGORY_SLUGS[c])).toBe(c);
    expect(categoryFromSlug('nope')).toBeUndefined();
    expect(suggestionKindFor('VENUES')).toBe('PLACE');
    expect(suggestionKindFor('TRANSPORTATION')).toBe('TRANSPORT');
    expect(suggestionKindFor('FOOD_CATERING')).toBe('VENDOR');
  });

  it('WS-FMT-06 keeps every section in one workspace shell; My Planning is only in the main navigation', () => {
    expect(WORKSPACE_SECTIONS.map((s) => s.label)).toEqual(['Overview', 'Schedule', 'Budget', 'Checklist', 'Ideas', 'Guests', 'People & suggestions', 'My Records']);
    expect(new Set(WORKSPACE_SECTIONS.map((s) => s.href('x').split('/').slice(0, 3).join('/')))).toEqual(new Set(['/my-events/x']));
  });

  it('WS-FMT-07 describes what approving a suggestion would do, and that it never books', () => {
    const subject = { title: 'Mercedes S-Class', subtitle: null, image: null, href: null, category: 'TRANSPORTATION' as const };
    expect(describeProposal({ proposal: { type: 'SELECT_ITEM', itemId: '44444444-4444-4444-8444-444444444444' }, subject })).toBe('Choose Mercedes S-Class.');
    expect(describeProposal({ proposal: { type: 'BUDGET', budgetMinor: 50_000_000, currency: 'ETB' }, subject: null })).toMatch(/Set the budget to ETB\s500,000/);
    expect(describeProposal({ proposal: null, subject: null })).toBeNull();
  });
});
