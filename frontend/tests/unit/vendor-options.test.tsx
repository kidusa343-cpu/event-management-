import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { VendorDetail } from '@event-platform/shared';
import { CategoryShowcase } from '@/components/CategoryShowcase';
import { OptionComparison } from '@/components/OptionComparison';
import { PackageSelector } from '@/components/PackageSelector';
import { VendorOptionCard } from '@/components/VendorOptionCard';
import { VendorOptionProfile } from '@/components/VendorOptionProfile';
import { VendorProfile } from '@/components/VendorProfile';
import { compareOptions, optionCountLabel, optionHref, otherOptions } from '@/lib/vendor-options';
import { fleetVendor, sampleFleet, sampleServices, vendorDetail, vendorSummary } from '../helpers';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/vendors/meridian-chauffeurs',
  useSearchParams: () => new URLSearchParams(),
}));

const plain = (s: string | null) => (s ?? '').replace(/\u00a0/g, ' ');
const fleet = () => fleetVendor() as VendorDetail;

describe('EXP-OPT-LIB vendor option helpers', () => {
  it('links, counts and names options in the words of the category', () => {
    expect(optionHref('meridian-chauffeurs', 'rolls-royce-wraith')).toBe('/vendors/meridian-chauffeurs/rolls-royce-wraith');
    expect(optionCountLabel('TRANSPORTATION', 3)).toBe('3 vehicles');
    expect(optionCountLabel('TRANSPORTATION', 1)).toBe('1 vehicle');
    expect(optionCountLabel('ACCOMMODATION', 2)).toBe('2 rooms');
  });

  it('lines options up side by side: price, capacity, then every detail any option lists', () => {
    const table = compareOptions(sampleFleet, 'TRANSPORTATION', 'ETB', 'Passengers');
    expect(table.columns.map((c) => c.name)).toEqual(['Rolls-Royce Wraith', 'Mercedes-Benz S-Class', 'Mercedes-Benz V-Class']);
    expect(table.rows.map((r) => r.label)).toEqual(['From', 'Passengers', 'Luggage', 'Doors', 'Climate']);
    const row = (label: string) => table.rows.find((r) => r.label === label)!.values.map(plain);
    // Vehicles are never hired by the hour, so hourly packages never set the "from" price.
    expect(row('From')).toEqual(['ETB 18,000 per event', 'ETB 3,200 per trip', 'ETB 4,500 per trip']);
    expect(row('Passengers')).toEqual(['3 plus chauffeur', '3 plus chauffeur', '7 plus chauffeur']);
    expect(row('Doors')).toEqual(['2 coach doors', '—', '—']);
  });

  it('uses the capacity as the capacity row when an option lists no such detail', () => {
    const table = compareOptions(sampleServices, 'FOOD_CATERING', 'ETB', 'Guests');
    expect(table.rows.map((r) => r.label)).toEqual(['From', 'Guests', 'Service style']);
    expect(table.rows[1]!.values).toEqual(['Up to 200', '—']);
  });

  it('lists the other options of the vendor', () => {
    expect(otherOptions(sampleFleet, 'mercedes-benz-s-class').map((o) => o.slug)).toEqual(['rolls-royce-wraith', 'mercedes-benz-v-class']);
  });
});

describe('EXP-OPT-CARD VendorOptionCard', () => {
  it('shows the option’s own photo, name, model, seats, key details and starting price, linking to its page', () => {
    render(<VendorOptionCard vendor={fleet()} option={sampleFleet[2]!} index={0} />);
    const link = screen.getByRole('link', { name: /Mercedes-Benz V-Class/ });
    expect(link).toHaveAttribute('href', '/vendors/fleet/mercedes-benz-v-class');
    expect(within(link).getByRole('img', { name: 'V-Class front' })).toBeInTheDocument();
    expect(link).toHaveTextContent('Seven-seat people carrier');
    expect(link).toHaveTextContent('7 passengers');
    expect(link).toHaveTextContent('5 suitcases');
    expect(plain(link.textContent)).toContain('From ETB 4,500 per trip');
    expect(link).toHaveTextContent('2 photos');
  });
});

describe('EXP-OPT-CMP OptionComparison', () => {
  it('is a captioned table with one column per option and a link to choose each one', () => {
    render(<OptionComparison vendor={fleet()} />);
    const table = screen.getByRole('table', { name: 'Compare vehicles' });
    const headers = within(table).getAllByRole('columnheader').map((h) => h.textContent);
    expect(headers).toEqual(['Rolls-Royce Wraith', 'Mercedes-Benz S-Class', 'Mercedes-Benz V-Class']);
    const passengers = within(table).getByRole('row', { name: /Passengers/ });
    expect(within(passengers).getAllByRole('cell').map((c) => c.textContent)).toEqual(['3 plus chauffeur', '3 plus chauffeur', '7 plus chauffeur']);
    const choose = within(table).getAllByRole('link', { name: /^Choose / });
    expect(choose.map((a) => a.getAttribute('href'))).toEqual([
      '/vendors/fleet/rolls-royce-wraith',
      '/vendors/fleet/mercedes-benz-s-class',
      '/vendors/fleet/mercedes-benz-v-class',
    ]);
  });
});

describe('EXP-OPT-PROF VendorProfile', () => {
  it('opens on the vendor: cover photo, name, description and a call to see its options', () => {
    render(<VendorProfile vendor={fleet()} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Fleet Chauffeurs' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Cover of vendor 7' })).toBeInTheDocument();
    expect(screen.getByText('We cook for weddings.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See 3 vehicles' })).toHaveAttribute('href', '#options');
  });

  it('shows every vehicle as a card and a comparison, and leaves pricing to each vehicle’s page', () => {
    render(<VendorProfile vendor={fleet()} />);
    const options = screen.getByRole('region', { name: 'Choose a vehicle' });
    const cards = within(options).getAllByRole('link', { name: /View / });
    expect(cards.map((a) => a.getAttribute('href'))).toEqual([
      '/vendors/fleet/rolls-royce-wraith',
      '/vendors/fleet/mercedes-benz-s-class',
      '/vendors/fleet/mercedes-benz-v-class',
    ]);
    expect(screen.getByRole('table', { name: 'Compare vehicles' })).toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  });

  it('shows a single option directly — photos, details, pricing and its availability — with nothing to choose', () => {
    const only = { ...sampleFleet[0]!, unavailableDates: ['2027-03-12'] };
    render(<VendorProfile vendor={fleetVendor({ services: [only] }) as VendorDetail} />);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /See \d/ })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Rolls-Royce Wraith' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Wraith front' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Ceremony · up to 3 hours/ })).toBeChecked();
    // Booking happens on the option's own calendar card, beside its prices; no separate date checker.
    expect(screen.getByTestId('vendor-booking')).toBeInTheDocument();
    expect(screen.queryByLabelText('Event date')).toBeNull();
  });

  it('shows no “Demo” wording and explains that booking is confirmed at once', () => {
    const { container } = render(<VendorProfile vendor={fleet()} />);
    expect(container.textContent).not.toMatch(/demo/i);
    expect(screen.queryByText(/not available yet/i)).toBeNull();
    expect(screen.getByText(/has its own calendar: open one to see its free dates/)).toBeInTheDocument();
  });
});

describe('EXP-OPT-PAGE VendorOptionProfile', () => {
  const setup = (slug = 'rolls-royce-wraith') => {
    const vendor = fleet();
    render(<VendorOptionProfile vendor={vendor} option={vendor.services.find((s) => s.slug === slug)!} />);
    return userEvent.setup();
  };

  it('shows the vehicle: gallery, name and model, passengers, luggage, features and details', () => {
    setup();
    expect(screen.getByRole('heading', { level: 1, name: 'Rolls-Royce Wraith' })).toBeInTheDocument();
    expect(screen.getByText('Grand tourer coupé')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Wraith front' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Show photo/ })).toHaveLength(3);
    const facts = screen.getByRole('list', { name: 'Key facts' });
    expect(facts).toHaveTextContent('3 passengers');
    expect(facts).toHaveTextContent('2 suitcases');
    expect(screen.getByRole('list', { name: 'Features' })).toHaveTextContent('Coach doors');
    expect(screen.getByRole('link', { name: 'Fleet Chauffeurs' })).toHaveAttribute('href', '/vendors/fleet');
    expect(screen.getByText(/Photo: Someone, CC BY-SA 4.0/)).toBeInTheDocument();
  });

  it('prices only this vehicle, and never offers hiring it by the hour', () => {
    setup('mercedes-benz-v-class');
    expect(screen.queryByRole('radio', { name: /Ceremony/ })).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Airport transfer/ })).toBeChecked();
    expect(screen.getByTestId('estimate-total')).toHaveTextContent('ETB 4,500');
    expect(screen.queryByRole('radio', { name: /By the hour/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/per hour/)).not.toBeInTheDocument();
  });

  it('books this vehicle on its own calendar and offers the other vehicles', () => {
    setup();
    expect(within(screen.getByTestId('vendor-booking')).getByRole('heading', { name: 'Book Rolls-Royce Wraith' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Event date')).toBeNull();
    const others = screen.getByRole('region', { name: 'Other vehicles' });
    expect(within(others).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual([
      '/vendors/fleet/mercedes-benz-s-class',
      '/vendors/fleet/mercedes-benz-v-class',
    ]);
  });
});

describe('EXP-OPT-WS the same pages inside an event', () => {
  it('every link of a vendor and its options stays inside the event', () => {
    const base = '/my-events/33333333-3333-4333-8333-333333333333/explore';
    const vendor = fleet();
    const { unmount } = render(<VendorProfile vendor={vendor} base={base} />);
    expect(screen.getByRole('link', { name: 'Explore' })).toHaveAttribute('href', base);
    expect(screen.getByRole('link', { name: 'Transportation' })).toHaveAttribute('href', `${base}/transportation`);
    for (const a of screen.getAllByRole('link')) expect(a.getAttribute('href')).toMatch(/^(#|\/my-events\/)/);
    unmount();
    render(<VendorOptionProfile vendor={vendor} option={vendor.services[0]!} base={base} />);
    expect(screen.getByRole('link', { name: 'Fleet Chauffeurs' })).toHaveAttribute('href', `${base}/vendor/fleet`);
    for (const a of screen.getAllByRole('link')) expect(a.getAttribute('href')).toMatch(/^(#|\/my-events\/|\/login)/);
  });
});

describe('EXP-OPT-SHOW showcase and package selector', () => {
  it('the category showcase opens the photographed option itself', () => {
    render(<CategoryShowcase category="FOOD_CATERING" vendors={[vendorSummary(1)]} />);
    expect(screen.getByRole('link', { name: /Signature 1/ })).toHaveAttribute('href', '/vendors/vendor-1/signature-1');
  });

  it('can leave out the option introduction when the page already shows it', () => {
    render(<PackageSelector services={[sampleServices[0]!]} currency="ETB" category="FOOD_CATERING" capacityLabel="Guests" showIntro={false} />);
    expect(screen.queryByRole('heading', { name: 'Wedding feast' })).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /50 guests/ })).toBeChecked();
  });

  it('follows the vendor’s changes: new prices at once, and only packages and extras still offered', async () => {
    const user = userEvent.setup();
    const service = sampleServices[0]!;
    const show = (s: VendorDetail['services'][number]) => <PackageSelector services={[s]} currency="ETB" category="FOOD_CATERING" capacityLabel="Guests" />;
    const { rerender } = render(show(service));
    const last = service.packages[service.packages.length - 1]!;
    await user.click(screen.getByRole('radio', { name: new RegExp(last.name) }));
    for (const box of screen.getAllByRole('checkbox')) await user.click(box);
    const total = () => plain(screen.getByTestId('estimate-total').textContent);
    const before = total();
    rerender(show({ ...service, packages: service.packages.map((p) => ({ ...p, priceMinor: p.priceMinor + 100_000 })) }));
    expect(screen.getByRole('radio', { name: new RegExp(last.name) })).toBeChecked(); // the choice stays
    expect(total()).not.toBe(before);
    const first = { ...service.packages[0]!, unit: 'PER_EVENT' as const, minQuantity: 1, maxQuantity: 1, priceMinor: 123_400 };
    rerender(show({ ...service, packages: [first], extras: [] }));
    expect(screen.getByRole('radio', { name: new RegExp(first.name) })).toBeChecked();
    expect(total()).toBe('ETB 1,234');
  });

  it('vendor detail fixtures still satisfy the original selector (several options)', () => {
    render(<PackageSelector services={vendorDetail().services} currency="ETB" category="FOOD_CATERING" capacityLabel="Guests" />);
    expect(screen.getByRole('group', { name: 'Services' })).toBeInTheDocument();
  });
});
