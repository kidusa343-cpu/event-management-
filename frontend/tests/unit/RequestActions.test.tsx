import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ManageRequestActions } from '@/components/ManageRequestActions';
import { WithdrawRequestButton } from '@/components/WithdrawRequestButton';
import { bookingRequestDto, requestInit, requestUrl, stubFetch } from '../helpers';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh }) }));
const ORG = '11111111-2222-4333-8444-555555555555';
const REQ = bookingRequestDto().id;

describe('BKG-UI customer withdraw', () => {
  beforeEach(() => refresh.mockReset());

  it('withdraws a pending request after confirmation and refreshes', async () => {
    const fetchMock = stubFetch({ status: 200, body: { data: bookingRequestDto({ status: 'WITHDRAWN' }) } });
    const user = userEvent.setup();
    render(<WithdrawRequestButton id={REQ} />);
    await user.click(screen.getByRole('button', { name: 'Withdraw request' }));
    expect(fetchMock).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Yes, withdraw' }));
    expect(requestUrl(fetchMock)).toBe(`/api/v1/booking-requests/${REQ}/withdraw`);
    expect(refresh).toHaveBeenCalled();
  });
});

describe('BKG-UI venue manager accept / decline', () => {
  beforeEach(() => refresh.mockReset());

  it('accepts a request and shows a link to the created event', async () => {
    const eventId = '77777777-2222-4333-8444-555555555555';
    const fetchMock = stubFetch({ status: 200, body: { data: bookingRequestDto({ status: 'ACCEPTED', bookingId: eventId, eventId }) } });
    render(<ManageRequestActions orgId={ORG} requestId={REQ} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Confirm booking' }));
    expect(requestUrl(fetchMock)).toBe(`/api/v1/organizations/${ORG}/booking-requests/${REQ}/accept`);
    expect(await screen.findByRole('status')).toHaveTextContent('Booking confirmed');
    expect(refresh).toHaveBeenCalled();
  });

  it('reports a conflicting confirmation clearly', async () => {
    stubFetch({ status: 409, body: { error: { code: 'SLOT_UNAVAILABLE', message: 'x', requestId: 'r' } } });
    render(<ManageRequestActions orgId={ORG} requestId={REQ} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Confirm booking' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Someone has just booked that');
  });

  it('declines with an optional reason', async () => {
    const fetchMock = stubFetch({ status: 200, body: { data: bookingRequestDto({ status: 'DECLINED', declineReason: 'Private event' }) } });
    const user = userEvent.setup();
    render(<ManageRequestActions orgId={ORG} requestId={REQ} />);
    await user.click(screen.getByRole('button', { name: 'Decline' }));
    await user.type(screen.getByLabelText('Reason (optional, shared with the customer)'), 'Private event');
    await user.click(screen.getByRole('button', { name: 'Send decline' }));
    expect(JSON.parse(String(requestInit(fetchMock).body))).toEqual({ reason: 'Private event' });
    expect(await screen.findByRole('status')).toHaveTextContent('Request declined');
  });

  it('renders nothing for requests that are already resolved', () => {
    const { container } = render(<ManageRequestActions orgId={ORG} requestId={REQ} status="ACCEPTED" />);
    expect(container).toBeEmptyDOMElement();
  });
});
