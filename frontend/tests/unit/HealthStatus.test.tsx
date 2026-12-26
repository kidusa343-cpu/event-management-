import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { HealthStatus } from '@/components/HealthStatus';
import { stubFetch } from '../helpers';

describe('FND-FE-01 HealthStatus', () => {
  it('shows checking first, then available', async () => {
    stubFetch({ status: 200, body: { data: { status: 'ok', checks: { database: 'ok' } } } });
    render(<HealthStatus />);
    expect(screen.getByRole('status')).toHaveTextContent('Checking API status…');
    expect(await screen.findByText('API and database are available.')).toBeInTheDocument();
  });

  it('reports a database outage from a 503 readiness response', async () => {
    stubFetch({ status: 503, body: { data: { status: 'unavailable', checks: { database: 'fail' } } } });
    render(<HealthStatus />);
    expect(await screen.findByText('API is running but the database is unavailable.')).toBeInTheDocument();
  });

  it('reports an unreachable API on network failure', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('offline'))));
    render(<HealthStatus />);
    expect(await screen.findByText('API is unreachable.')).toBeInTheDocument();
  });
});
