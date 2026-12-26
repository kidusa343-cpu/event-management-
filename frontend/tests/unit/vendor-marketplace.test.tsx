import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { VENDOR_CATEGORIES } from '@event-platform/shared';
import { CategoryShowcase } from '@/components/CategoryShowcase';
import { PackageSelector } from '@/components/PackageSelector';
import { VendorCard } from '@/components/VendorCard';
import { VendorFilters } from '@/components/VendorFilters';
import {
  formatCoverage,
  formatPrice,
  formatPriceWithUnit,
  formatStartingPrice,
  readTagParams,
  tagLabels,
  vendorCategoryHref,
} from '@/lib/vendor-format';
import { vendorShowcaseItem } from '@/lib/vendor-items';
import { CATEGORY_PRESENTATION, exploreEntries } from '@/lib/vendors';
import { sampleServices, vendorSummary } from '../helpers';

/** Prices keep a no-break space between currency and amount; compare them as plain text. */
const plain = (s: string | null) => (s ?? '').replace(/\u00a0/g, ' ');

describe('EXP-FMT vendor price wording', () => {
  it('shows whole amounts without decimals and keeps cents when there are any', () => {
    expect(plain(formatPrice(3_500_000, 'ETB'))).toBe('ETB 35,000');
    expect(plain(formatPrice(1_250, 'ETB'))).toBe('ETB 12.50');
    expect(plain(formatPrice(40_000, 'USD'))).toBe('$400');
  });

  it('names what the price is for in every pricing unit', () => {
    expect(plain(formatPriceWithUnit(3_500_000, 'PER_EVENT', 'ETB'))).toBe('ETB 35,000 per event');
    expect(plain(formatPriceWithUnit(25_000, 'PER_ITEM_PER_DAY', 'ETB'))).toBe('ETB 250 per item / day');
    expect(plain(formatPriceWithUnit(900_000, 'PER_ROOM_PER_NIGHT', 'ETB'))).toBe('ETB 9,000 per room / night');
    expect(plain(formatPriceWithUnit(150_000, 'PER_HOUR', 'ETB'))).toBe('ETB 1,500 per hour');
    expect(plain(formatPriceWithUnit(500_000, 'PER_TRIP', 'ETB'))).toBe('ETB 5,000 per trip');
    expect(plain(formatStartingPrice({ amountMinor: 3_500_000, unit: 'PER_EVENT' }, 'ETB'))).toBe('From ETB 35,000 per event');
    expect(plain(formatStartingPrice(null, 'ETB'))).toBe('Price on request');
  });

  it('labels filter tags, coverage and category links', () => {
    expect(tagLabels(['cuisine:ethiopian', 'service:buffet', 'nonsense:x'], 'FOOD_CATERING')).toEqual(['Ethiopian', 'Buffet']);
    expect(tagLabels(['cuisine:ethiopian', 'service:buffet'], 'FOOD_CATERING', 'service')).toEqual(['Buffet']);
    expect(formatCoverage(['Addis Ababa', 'Bishoftu', 'Adama', 'Sebeta'])).toBe('Addis Ababa, Bishoftu, Adama +1 more');
    expect(formatCoverage(['Addis Ababa'])).toBe('Addis Ababa');
    expect(formatCoverage([])).toBe('');
    expect(vendorCategoryHref('TRANSPORTATION')).toBe('/explore/transportation');
  });

  it('reads repeated filter checkboxes from the URL, ignoring junk', () => {
    expect(readTagParams(['cuisine:ethiopian', 'service:buffet'])).toEqual(['cuisine:ethiopian', 'service:buffet']);
    expect(readTagParams('cuisine:ethiopian')).toEqual(['cuisine:ethiopian']);
    expect(readTagParams(undefined)).toEqual([]);
    expect(readTagParams([' a:b ', '', 'a:b'])).toEqual(['a:b']);
  });
});

describe('EXP-HUB explore categories', () => {
  it('lists venues first, then all nine vendor categories, each with a page and its own wording', () => {
    const entries = exploreEntries();
    expect(entries).toHaveLength(10);
    expect(entries[0]).toMatchObject({ label: 'Venues', href: '/venues' });
    expect(entries.slice(1).map((e) => e.href)).toEqual(VENDOR_CATEGORIES.map(vendorCategoryHref));
    for (const c of VENDOR_CATEGORIES) {
      expect(CATEGORY_PRESENTATION[c].title.length).toBeGreaterThan(5);
      expect(CATEGORY_PRESENTATION[c].showcase.title.length).toBeGreaterThan(5);
    }
  });
});

describe('EXP-CAR vendor carousel cards', () => {
  it('shows the starting price on each card, with no “Demo” label', () => {
    const item = vendorShowcaseItem(vendorSummary(1));
    expect(item).toMatchObject({ href: '/vendors/vendor-1', name: 'Vendor 1', eyebrow: 'Food & Catering · Addis Ababa', cta: 'View vendor' });
    expect(plain(item.meta)).toBe('From ETB 35,000 per event');
    expect(plain(vendorShowcaseItem(vendorSummary(2, { isDemo: false, startingPrice: null })).meta)).toBe('Price on request');
  });
});

describe('EXP-CARD VendorCard', () => {
  it('shows the real photo, name, verification, description, starting price, rating and coverage', () => {
    render(<VendorCard vendor={vendorSummary(1)} />);
    const link = screen.getByRole('link');
    expect(link).toHaveAttribute('href', '/vendors/vendor-1');
    expect(screen.getByRole('heading', { name: 'Vendor 1' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Cover of vendor 1' })).toHaveAttribute('src', expect.stringContaining('%2Fvendors%2Fvendor-1%2F1.jpg'));
    expect(link).toHaveTextContent('Food & Catering · Addis Ababa');
    expect(link).toHaveTextContent('Tagline 1');
    expect(link).toHaveTextContent('From ETB 35,000 per event');
    expect(link).toHaveTextContent('4.7 · 3 reviews');
    expect(link).toHaveTextContent('Up to 600 guests');
    expect(link).toHaveTextContent('Serves Addis Ababa, Bishoftu, Adama +1 more');
    expect(screen.queryByText(/demo/i)).toBeNull();
    expect(screen.getByText('Not yet verified')).toBeInTheDocument();
  });

  it('marks verified vendors and leaves out what does not apply', () => {
    render(<VendorCard vendor={vendorSummary(2, { verification: 'VERIFIED', isDemo: false, coverImage: null, maxCapacity: null, startingPrice: null })} />);
    expect(screen.getByText('Verified vendor')).toBeInTheDocument();
    expect(screen.queryByText('Demo listing')).toBeNull();
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByRole('link')).toHaveTextContent('Price on request');
    expect(screen.getByRole('link')).not.toHaveTextContent('Up to');
  });
});

describe('EXP-FLT VendorFilters', () => {
  it('is a plain GET form for this category with its own filters, pre-filled from the URL', () => {
    render(<VendorFilters category="FOOD_CATERING" values={{ location: 'Adama', guests: '120', tags: ['cuisine:ethiopian'], sort: 'price' }} />);
    const form = screen.getByRole('search', { name: 'Filter Food & Catering' });
    expect(form).toHaveAttribute('method', 'get');
    expect(form).toHaveAttribute('action', '/explore/food-catering');
    expect(screen.getByLabelText('Location')).toHaveValue('Adama');
    expect(screen.getByLabelText('Guests')).toHaveValue(120);
    expect(screen.getByRole('checkbox', { name: 'Ethiopian' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Ethiopian' })).toHaveAttribute('name', 'tag');
    expect(screen.getByRole('checkbox', { name: 'Ethiopian' })).toHaveAttribute('value', 'cuisine:ethiopian');
    expect(screen.getByRole('checkbox', { name: 'Vegan' })).not.toBeChecked();
    expect(screen.getByRole('group', { name: 'Dietary' })).toBeInTheDocument();
    expect(screen.getByLabelText('Sort by')).toHaveValue('price');
  });

  it('only asks for a head count where it means something', () => {
    render(<VendorFilters category="DECORATION_SETUP" values={{}} />);
    expect(screen.queryByLabelText('Guests')).toBeNull();
    expect(screen.queryByLabelText('Passengers')).toBeNull();
    expect(screen.getByRole('group', { name: 'Style' })).toBeInTheDocument();
  });
});

describe('EXP-SHOW CategoryShowcase', () => {
  it('shows each vendor’s signature options as a photo gallery linking to each option', () => {
    render(<CategoryShowcase category="FOOD_CATERING" vendors={[vendorSummary(1), vendorSummary(2)]} />);
    const region = screen.getByRole('region', { name: CATEGORY_PRESENTATION.FOOD_CATERING.showcase.title });
    expect(region.querySelector('[data-variant]')).toHaveAttribute('data-variant', 'menu');
    const links = within(region).getAllByRole('link');
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute('href', '/vendors/vendor-1/signature-1');
    expect(links[0]).toHaveTextContent('Signature 1');
    expect(links[0]).toHaveTextContent('Vendor 1');
    expect(links[0]).toHaveTextContent('From ETB 35,000 per event');
    expect(within(region).getByRole('img', { name: 'Signature dish 1' })).toBeInTheDocument();
  });

  it('renders nothing when no vendor has a photographed service', () => {
    const { container } = render(<CategoryShowcase category="FOOD_CATERING" vendors={[vendorSummary(1, { highlights: [] })]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('EXP-PKG PackageSelector', () => {
  const setup = () => {
    render(<PackageSelector services={sampleServices} currency="ETB" category="FOOD_CATERING" capacityLabel="Guests" />);
    return userEvent.setup();
  };
  const total = () => screen.getByTestId('estimate-total');

  it('starts on the first package and shows what it includes and what costs extra', () => {
    setup();
    expect(screen.getByRole('group', { name: 'Choose your guest count' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /50 guests/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /100 guests/ })).toHaveAccessibleName(expect.stringMatching(/ETB\s65,000 per event/));
    expect(total()).toHaveTextContent('ETB 35,000');
    const included = screen.getByRole('list', { name: 'Included in 50 guests' });
    expect(within(included).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Four mains', 'Service staff']);
    const extra = screen.getByRole('list', { name: 'Costs extra' });
    expect(extra).toHaveTextContent('Wedding cake');
    expect(extra).toHaveTextContent('ETB 9,000 per event');
    expect(extra).toHaveTextContent('ETB 150 per person');
    expect(screen.getByText(/The vendor’s listed prices/)).toBeInTheDocument();
    expect(screen.queryByText(/demo/i)).toBeNull();
  });

  it('updates the estimate when another tier and extras are chosen', async () => {
    const user = setup();
    await user.click(screen.getByRole('radio', { name: /100 guests/ }));
    expect(total()).toHaveTextContent('ETB 65,000');
    expect(screen.getByRole('list', { name: 'Included in 100 guests' })).toHaveTextContent('Coffee ceremony');
    await user.click(screen.getByRole('checkbox', { name: /Wedding cake/ }));
    expect(total()).toHaveTextContent('ETB 74,000');
    await user.click(screen.getByRole('checkbox', { name: /Extra dessert/ }));
    // A per-person extra starts at the package's head count: 100 × ETB 150.
    expect(screen.getByRole('spinbutton', { name: 'Extra dessert: guests' })).toHaveValue(100);
    expect(total()).toHaveTextContent('ETB 89,000');
    const lines = screen.getByRole('list', { name: 'Estimate breakdown' });
    expect(within(lines).getAllByRole('listitem').map((li) => plain(li.textContent))).toEqual([
      '100 guestsETB 65,000',
      'Wedding cakeETB 9,000',
      'Extra dessert100 × guestsETB 15,000',
    ]);
    await user.click(screen.getByRole('checkbox', { name: /Wedding cake/ }));
    expect(total()).toHaveTextContent('ETB 80,000');
  });

  it('prices rentals per item per day, within the vendor’s limits', async () => {
    const user = setup();
    await user.click(screen.getByRole('button', { name: 'Chair hire' }));
    expect(screen.getByRole('button', { name: 'Chair hire' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('group', { name: 'Choose what to rent' })).toBeInTheDocument();
    const items = screen.getByRole('spinbutton', { name: 'Items' });
    expect(items).toHaveValue(20);
    expect(items).toHaveAttribute('min', '20');
    expect(items).toHaveAttribute('max', '400');
    expect(total()).toHaveTextContent('ETB 5,000'); // 20 chairs × 1 day × ETB 250
    await user.click(screen.getByRole('button', { name: 'More days' }));
    expect(screen.getByRole('spinbutton', { name: 'Days' })).toHaveValue(2);
    expect(total()).toHaveTextContent('ETB 10,000');
    expect(screen.getByRole('button', { name: 'Fewer items' })).toBeDisabled();
    fireEvent.change(items, { target: { value: '500' } });
    expect(screen.getByRole('alert')).toHaveTextContent('Choose at most 400 items.');
    expect(screen.queryByTestId('estimate-total')).toBeNull();
    fireEvent.change(items, { target: { value: '100' } });
    expect(total()).toHaveTextContent('ETB 50,000');
    expect(screen.queryByRole('list', { name: 'Costs extra' })).toBeNull();
  });

  it('starts a per-item extra at the number of items hired, capped by its limit', async () => {
    const services = [{ ...sampleServices[1]!, extras: [
      { id: '7c1e2d3f-4a5b-4c6d-8e7f-000000000051', name: 'Chair cover', description: '', priceMinor: 6_000, unit: 'PER_ITEM' as const, maxQuantity: 50 },
    ] }];
    render(<PackageSelector services={services} currency="ETB" category="FOOD_CATERING" capacityLabel={null} />);
    const user = userEvent.setup();
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Items' }), { target: { value: '40' } });
    await user.click(screen.getByRole('checkbox', { name: /Chair cover/ }));
    expect(screen.getByRole('spinbutton', { name: 'Chair cover: items' })).toHaveValue(40);
    expect(total()).toHaveTextContent('ETB 12,400'); // 40 × ETB 250 + 40 × ETB 60
    await user.click(screen.getByRole('checkbox', { name: /Chair cover/ }));
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Items' }), { target: { value: '120' } });
    await user.click(screen.getByRole('checkbox', { name: /Chair cover/ }));
    expect(screen.getByRole('spinbutton', { name: 'Chair cover: items' })).toHaveValue(50);
  });

  it('says so when a vendor has not published prices yet', () => {
    render(<PackageSelector services={[]} currency="ETB" category="FOOD_CATERING" capacityLabel={null} />);
    expect(screen.getByText(/has not published packages yet/i)).toBeInTheDocument();
  });
});

