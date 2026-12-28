import { LISTING_SECTIONS, listingOptionInputSchema, updateVendorListingSchema, updateVenueListingSchema, type Listing } from '@event-platform/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api-client';
import {
  basisPointsToPercent, capitalize, dateParts, longDate, minuteToTime, monthLabel, parseWhole, percentToBasisPoints, plural, publicHref, rememberBusiness, requireAmount, requireWhole,
  sectionLabel, shiftMonth, timeAgo, timeToMinute, vendorLinks,
} from '@/lib/business';
import { businessApi, businessMessageFor, fieldErrorsOf, issuesByPath } from '@/lib/business-api';
import {
  draftToOption, filledSpecs, newExtra, newFee, newPackage, newRate, newSpace, newSpec, optionCopy, optionInput, optionToDraft, vendorDays, vendorDetails, vendorTerms, venueDetails, venueHours, venuePrices,
  venueTerms, withCountry,
} from '@/lib/listing-draft';
import { MAX_PHOTO_SIDE, PhotoError, fitWithin, preparePhoto } from '@/lib/photo';
import { requestInit, requestUrl, stubFetch } from '../helpers';
import { LISTING, OPTION, ORG, bookingFixture, calendarFixture, optionFixture, vendorListing, venueListing } from '../vendor-fixtures';

const apiError = (code: ApiError['code'], status = 409, details?: { path: string; message: string }[]) => new ApiError(status, code, 'Worded by the server.', 'request-1', details);

describe('VW-LIB-01 links and wording', () => {
  it('builds every address of the vendor website in one place', () => {
    expect(vendorLinks.listing(LISTING)).toBe(`/vendor/listings/${LISTING}`);
    expect(vendorLinks.listing(LISTING, 'pricing')).toBe(`/vendor/listings/${LISTING}?section=pricing`);
    expect(vendorLinks.option(LISTING, OPTION)).toBe(`/vendor/listings/${LISTING}/options/${OPTION}`);
    expect(vendorLinks.newOption(LISTING)).toBe(`/vendor/listings/${LISTING}/options/new`);
    expect(vendorLinks.calendar(LISTING)).toBe(`/vendor/availability?listing=${LISTING}`);
    expect(vendorLinks.calendar(LISTING, OPTION, '2027-02')).toBe(`/vendor/availability?listing=${LISTING}&option=${OPTION}&month=2027-02`);
    expect(vendorLinks.bucket('new')).toBe('/vendor/bookings?show=new');
    expect(vendorLinks.booking({ source: 'REQUEST', id: OPTION })).toBe(`/vendor/bookings/request/${OPTION}`);
    expect(publicHref({ kind: 'VENUE', slug: 'garden-hall' })).toBe('/venues/garden-hall');
    expect(publicHref({ kind: 'VENDOR', slug: 'signature-motors' })).toBe('/vendors/signature-motors');
  });

  it('names prices after what is sold, and counts in plain words', () => {
    expect(LISTING_SECTIONS.map((s) => sectionLabel(s, 'TRANSPORTATION'))).toEqual(['Details', 'Photos', 'Vehicles & prices', 'Availability', 'Terms']);
    expect(sectionLabel('pricing', 'VENUES')).toBe('Prices');
    expect([plural(1, 'booking'), plural(3, 'booking'), plural(2, 'entry', 'entries')]).toEqual(['1 booking', '3 bookings', '2 entries']);
    expect(capitalize('add a menu')).toBe('Add a menu');
  });

  it('remembers the open business, and only sends the cookie securely over https', () => {
    rememberBusiness(ORG);
    expect(document.cookie).toContain(`business=${ORG}`);
    const written: string[] = [];
    const doc = { location: { protocol: 'https:' }, set cookie(v: string) { written.push(v); } } as unknown as Document;
    rememberBusiness(ORG, doc);
    expect(written).toEqual([`business=${ORG}; path=/; max-age=31536000; samesite=lax; secure`]);
  });
});

describe('VW-LIB-02 dates and times', () => {
  it('reads dates without shifting them to another time zone', () => {
    expect(dateParts('2027-02-10')).toEqual({ day: '10', month: 'Feb', weekday: 'Wed', year: '2027' });
    expect(longDate('2027-02-12')).toBe('Friday 12 February 2027');
    expect([monthLabel('2026-12'), monthLabel('2026-12', 'short')]).toEqual(['December 2026', 'Dec']);
    expect([shiftMonth('2026-12', 1), shiftMonth('2027-01', -1), shiftMonth('2027-01', 12)]).toEqual(['2027-01', '2026-12', '2028-01']);
  });

  it('says how long ago something happened', () => {
    const now = new Date('2026-12-27T12:00:00Z');
    const ago = (iso: string) => timeAgo(iso, now);
    expect(ago('2026-12-27T11:59:45Z')).toBe('just now');
    expect(ago('2026-12-27T11:59:00Z')).toBe('1 minute ago');
    expect(ago('2026-12-27T09:00:00Z')).toBe('3 hours ago');
    expect(ago('2026-12-26T12:00:00Z')).toBe('yesterday');
    expect(ago('2026-12-23T12:00:00Z')).toBe('4 days ago');
    expect(ago('2026-11-12T12:00:00Z')).toBe('12 Nov');
    expect(ago('2025-11-12T12:00:00Z')).toBe('12 Nov 2025');
  });

  it('turns clock times into minutes and back, past midnight too', () => {
    expect([timeToMinute('18:00'), timeToMinute('02:00', 1080), timeToMinute('18:00', 1080), timeToMinute('25:00'), timeToMinute('')]).toEqual([1080, 1560, 2520, null, null]);
    expect([minuteToTime(480), minuteToTime(1440), minuteToTime(1560), minuteToTime(1395)]).toEqual(['08:00', '00:00', '02:00', '23:15']);
  });
});

describe('VW-LIB-03 numbers as people type them', () => {
  it('keeps a blank apart from something that is not a number', () => {
    expect([parseWhole(' 1,200 '), parseWhole(''), parseWhole('0')]).toEqual([1200, null, 0]);
    expect(parseWhole('about 20')).toBeNaN();
    // "1,5" is one and a half to many people; it must not become fifteen.
    for (const unclear of ['1,5', '12,50', '1 2', '1,2000', '1.000']) expect([unclear, parseWhole(unclear)]).toEqual([unclear, Number.NaN]);
    expect([parseWhole('1 200'), parseWhole('12,500'), parseWhole('100000')]).toEqual([1200, 12_500, 100_000]);
    expect(requireWhole('')).toBeNaN();
    expect(requireWhole('7')).toBe(7);
  });

  it('reads percentages and prices exactly, never rounding a guess', () => {
    expect([percentToBasisPoints('15'), percentToBasisPoints('12.5%'), percentToBasisPoints('0.75')]).toEqual([1500, 1250, 75]);
    expect(percentToBasisPoints('12.505')).toBeNaN();
    expect(percentToBasisPoints('a lot')).toBeNaN();
    expect([basisPointsToPercent(1500), basisPointsToPercent(1250), basisPointsToPercent(1275)]).toEqual(['15', '12.5', '12.75']);
    expect([requireAmount('14,000'), requireAmount('99.50')]).toEqual([1_400_000, 9950]);
    expect(requireAmount('free')).toBeNaN();
  });
});

describe('VW-LIB-04 what the server answered, in the vendor’s words', () => {
  it('shows messages written for the vendor as they are and translates the rest', () => {
    expect(businessMessageFor(apiError('LISTING_INCOMPLETE'))).toBe('Worded by the server.');
    expect(businessMessageFor(apiError('CONFLICT'))).toBe('Worded by the server.');
    expect(businessMessageFor(apiError('RATE_LIMITED', 429))).toContain('Wait a minute');
    expect(businessMessageFor(apiError('EMAIL_NOT_VERIFIED', 403))).toBe('Please confirm your email address first.');
    expect(businessMessageFor(apiError('PAYLOAD_TOO_LARGE', 413))).toContain('under 5 MB');
    expect(businessMessageFor(apiError('NOT_FOUND', 404))).toContain('Reload the page');
    expect(businessMessageFor(apiError('INTERNAL_ERROR', 500))).not.toBe('Worded by the server.');
    expect(businessMessageFor(new Error('boom'))).not.toContain('boom');
  });

  it('says a single problem in full, and points at the fields when there are several', () => {
    const one = apiError('VALIDATION_ERROR', 422, [{ path: 'dates', message: 'Choose dates within the next two years.' }]);
    expect(businessMessageFor(one)).toBe('Choose dates within the next two years.');
    const two = apiError('VALIDATION_ERROR', 422, [{ path: 'name', message: 'First' }, { path: 'name', message: 'Second' }, { path: 'city', message: 'Enter the city.' }]);
    expect(businessMessageFor(two)).not.toBe('First');
    expect(fieldErrorsOf(two)).toEqual({ name: 'First', city: 'Enter the city.' });
    expect(fieldErrorsOf(apiError('CONFLICT'))).toEqual({});
    expect(fieldErrorsOf(null)).toEqual({});
  });

  it('gives the same shape for problems found in the browser', () => {
    const checked = updateVendorListingSchema.safeParse({ name: 'A', workingDays: [], features: ['Wi-Fi', 'wi-fi'] });
    expect(issuesByPath(checked.error!)).toEqual({ name: 'Give your listing a name.', workingDays: 'Choose at least one day.', features: 'Each line can only be added once.' });
  });
});

describe('VW-LIB-05 every change goes to this business’s own address', () => {
  const API = `/api/v1/organizations/${ORG}`;
  const listing = { status: 200, body: { data: vendorListing() } };
  const calls: [string, () => Promise<unknown>, { status: number; body?: unknown }, string, string][] = [
    ['publish', () => businessApi.publish(ORG, LISTING), listing, 'POST', `${API}/listings/${LISTING}/publish`],
    ['unpublish', () => businessApi.unpublish(ORG, LISTING), listing, 'POST', `${API}/listings/${LISTING}/unpublish`],
    ['delete', () => businessApi.removeListing(ORG, LISTING), { status: 204 }, 'DELETE', `${API}/listings/${LISTING}`],
    ['photos', () => businessApi.setPhotos(ORG, LISTING, []), listing, 'PUT', `${API}/listings/${LISTING}/photos`],
    ['add an option', () => businessApi.addOption(ORG, LISTING, optionInput(optionFixture())), listing, 'POST', `${API}/listings/${LISTING}/options`],
    ['save an option', () => businessApi.updateOption(ORG, LISTING, OPTION, optionInput(optionFixture())), listing, 'PUT', `${API}/listings/${LISTING}/options/${OPTION}`],
    ['delete an option', () => businessApi.removeOption(ORG, LISTING, OPTION), listing, 'DELETE', `${API}/listings/${LISTING}/options/${OPTION}`],
    ['a month', () => businessApi.calendar(ORG, 'option', OPTION, '2027-02'), { status: 200, body: { data: calendarFixture() } }, 'GET', `${API}/calendar/option/${OPTION}?month=2027-02`],
    ['cancel a booking', () => businessApi.cancelBooking(ORG, 'VENDOR', OPTION, 'Double booked'), { status: 200, body: { data: bookingFixture() } }, 'POST', `${API}/bookings/VENDOR/${OPTION}/cancel`],
  ];
  it.each(calls)('%s', async (_name, run, answer, method, url) => {
    const fetchMock = stubFetch(answer);
    await run();
    expect(requestUrl(fetchMock)).toBe(url);
    expect(requestInit(fetchMock).method).toBe(method);
  });
});

describe('VW-LIB-06 what is typed and what is stored', () => {
  /** Opening a part of a listing and saving it unchanged must store exactly what was there. */
  it('a vendor listing survives every part of the editor unchanged', () => {
    const l = vendorListing({ region: 'Oromia' });
    const parts = [vendorDetails.toBody(vendorDetails.toDraft(l)), vendorDays.toBody(vendorDays.toDraft(l)), vendorTerms.toBody(vendorTerms.toDraft(l))];
    for (const part of parts) {
      expect(updateVendorListingSchema.safeParse(part).success).toBe(true);
      expect(l).toMatchObject(part as Partial<Listing>);
    }
  });

  it('a venue survives every part of the editor unchanged, hours after midnight included', () => {
    const l = venueListing();
    const parts = [venueDetails.toBody(venueDetails.toDraft(l)), venuePrices.toBody(venuePrices.toDraft(l)), venueHours.toBody(venueHours.toDraft(l)), venueTerms.toBody(venueTerms.toDraft(l))];
    for (const part of parts) {
      expect(updateVenueListingSchema.safeParse(part).success).toBe(true);
      expect(l).toMatchObject(part as Partial<Listing>);
    }
  });

  it('an option survives unchanged, and a price for the whole event has nothing to count', () => {
    const option = optionFixture();
    const saved = draftToOption('TRANSPORTATION', optionToDraft('TRANSPORTATION', option));
    expect(listingOptionInputSchema.safeParse(saved).success).toBe(true);
    expect(saved).toEqual(optionInput(option));
    const draft = optionToDraft('TRANSPORTATION', option);
    const whole = draftToOption('TRANSPORTATION', { ...draft, packages: [{ ...draft.packages[0]!, unit: 'PER_EVENT', min: '3', max: '9' }], extras: [{ ...draft.extras[0]!, unit: 'PER_EVENT', max: '4' }] });
    expect(whole.packages[0]).toMatchObject({ unit: 'PER_EVENT', minQuantity: 1, maxQuantity: null });
    expect(whole.extras[0]!.maxQuantity).toBeNull();
  });

  it('refuses text that is not a number, with a message for that field', () => {
    const d = venuePrices.toDraft(venueListing());
    const body = venuePrices.toBody({ ...d, rate: 'ask me', rates: [{ ...d.rates[0]!, end: '' }], fees: [{ ...newFee(), label: 'Cleaning' }] });
    const errors = issuesByPath(updateVenueListingSchema.safeParse(body).error!);
    expect(errors).toMatchObject({ hourlyRateMinor: 'Enter an amount, for example 1500 or 1500.50.', 'pricingRules.0.endMinute': 'Enter a time, for example 18:00.', 'fees.0.amountMinor': 'Enter an amount, for example 1500 or 1500.50.' });
    expect(issuesByPath(updateVendorListingSchema.safeParse(vendorDays.toBody({ workingDays: [1], leadTimeDays: 'soon' })).error!)).toEqual({ leadTimeDays: 'Enter a number of days.' });
  });

  it('never leaves search pointing at the previous city, and asks no capacity of a design', () => {
    const d = vendorDetails.toDraft(vendorListing()); // region equal to the city is shown as blank
    expect(d.region).toBe('');
    expect(vendorDetails.toBody({ ...d, city: 'Bishoftu' })).toMatchObject({ city: 'Bishoftu', region: 'Bishoftu' });
    expect(draftToOption('DECORATION_SETUP', { ...optionToDraft('DECORATION_SETUP', null), capacity: '40' }).capacity).toBeNull();
  });

  it('a draft venue may leave its capacity blank; a venue without parking keeps no parking details', () => {
    const d = venueDetails.toDraft(venueListing({ maxCapacity: 1 })); // 1 is how "not said yet" is stored
    expect(d.maxCapacity).toBe('');
    const body = venueDetails.toBody({ ...d, parkingAvailable: false, spaces: [...d.spaces, { ...newSpace(), name: 'Terrace', areaSqm: '120' }] });
    expect(body).not.toHaveProperty('maxCapacity');
    expect(body).toMatchObject({ parkingSpaces: null, parkingDetails: '' });
    expect(body.spaces![1]).toEqual({ name: 'Terrace', setting: 'INDOOR', areaSqm: 120, capacityBanquet: null, capacityStanding: null, capacityTheatre: null });
  });

  it('the country sets the time zone; the currency only while nothing is priced', () => {
    const d = vendorDetails.toDraft(vendorListing());
    expect(withCountry(d, 'Kenya', false)).toMatchObject({ country: 'Kenya', timezone: 'Africa/Nairobi', currency: 'KES' });
    expect(withCountry(d, 'Kenya', true)).toMatchObject({ timezone: 'Africa/Nairobi', currency: 'ETB' });
    expect(withCountry(d, 'Atlantis', false)).toMatchObject({ country: 'Atlantis', timezone: 'Africa/Addis_Ababa', currency: 'ETB' });
  });

  it('new rows start with sensible values and their own keys', () => {
    expect(newPackage('TRANSPORTATION')).toMatchObject({ unit: 'PER_DAY', min: '1', max: '' });
    expect(newExtra('FOOD_CATERING', 'Wedding cake')).toMatchObject({ name: 'Wedding cake', unit: 'PER_PERSON' });
    expect(newRate()).toMatchObject({ days: [5, 6], percent: '125' });
    expect(newSpec().key).not.toBe(newSpec().key);
  });

  it('shows the usual details first, then the vendor’s own, and saves only what was filled in', () => {
    const draft = optionToDraft('TRANSPORTATION', optionFixture());
    expect(draft.specs.map((s) => [s.label, s.value, s.own])).toEqual([
      ['Passengers', '', false], ['Luggage', '3 cases', false], ['Seats', '', false], ['Air conditioning', '', false], ['Daily distance', '', false], ['Gearbox', 'Automatic', true],
    ]);
    expect(filledSpecs(draft).map((s) => s.label)).toEqual(['Luggage', 'Gearbox']);
  });

  it('a copy gets a new name and new prices of its own', () => {
    const option = optionFixture();
    const copy = optionCopy(option, ['Audi RS 6', 'Audi RS 6 (copy)']);
    expect(copy.name).toBe('Audi RS 6 (copy 2)');
    expect(copy.packages[0]).not.toHaveProperty('id');
    expect(copy.extras[0]).not.toHaveProperty('id');
    expect(optionInput(option, { active: false })).toMatchObject({ active: false, packages: [{ id: option.packages[0]!.id }] });
  });
});

describe('VW-LIB-07 photos are made ready in the browser', () => {
  const file = (name = 'hall.png', type = 'image/png') => new File(['x'], name, { type });
  const drawn: unknown[][] = [];
  const canvas = (sizes: number[], context: unknown = { fillStyle: '', fillRect: vi.fn(), drawImage: (...args: unknown[]) => drawn.push(args) }) => {
    const queue = [...sizes];
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
    return vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done({ size: queue.shift() ?? 0, type: 'image/jpeg' } as Blob));
  };
  const bitmap = { width: 4800, height: 3200, close: vi.fn() };
  const open = vi.fn(async () => bitmap);
  afterEach(() => {
    drawn.length = 0;
    bitmap.close.mockClear();
  });

  it('fits the longest side without stretching or enlarging', () => {
    expect(fitWithin(4800, 3200)).toEqual({ width: MAX_PHOTO_SIDE, height: 1600 });
    expect(fitWithin(3000, 6000)).toEqual({ width: 1200, height: 2400 });
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(10_000, 1)).toEqual({ width: 2400, height: 1 });
  });

  it('turns the photo upright, resizes it and saves it as JPEG', async () => {
    vi.stubGlobal('createImageBitmap', open);
    canvas([900_000]);
    const blob = await preparePhoto(file());
    expect(blob.type).toBe('image/jpeg');
    expect(open).toHaveBeenCalledWith(expect.any(File), { imageOrientation: 'from-image' });
    expect(drawn[0]!.slice(1)).toEqual([0, 0, 2400, 1600]);
    expect(bitmap.close).toHaveBeenCalledOnce();
  });

  it('saves with less detail when the photo is still too large, and says so when that is not enough', async () => {
    vi.stubGlobal('createImageBitmap', open);
    const saves = canvas([9_000_000, 7_000_000, 3_000_000]);
    await preparePhoto(file());
    expect(saves).toHaveBeenCalledTimes(3);
    canvas([9_000_000, 9_000_000, 9_000_000]);
    await expect(preparePhoto(file('huge.jpg', 'image/jpeg'))).rejects.toThrow('huge.jpg is too large. Use a photo under 5 MB.');
    expect(bitmap.close).toHaveBeenCalledTimes(2);
  });

  it('refuses other files and damaged photos by name', async () => {
    await expect(preparePhoto(file('menu.pdf', 'application/pdf'))).rejects.toThrow('menu.pdf is not a JPEG, PNG or WebP photo.');
    vi.stubGlobal('createImageBitmap', vi.fn(async () => { throw new Error('decode'); }));
    await expect(preparePhoto(file('broken.jpg', 'image/jpeg'))).rejects.toThrow('broken.jpg could not be opened. The file may be damaged.');
    vi.stubGlobal('createImageBitmap', open);
    canvas([1], null);
    await expect(preparePhoto(file())).rejects.toBeInstanceOf(PhotoError);
  });
});
