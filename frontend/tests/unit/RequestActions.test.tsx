import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WithdrawRequestButton } from '@/components/WithdrawRequestButton';
import { bookingRequestDto, requestUrl, stubFetch } from '../helpers';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh }) }));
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
