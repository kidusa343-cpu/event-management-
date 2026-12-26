import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { SelectionButtons } from '@/components/SelectionButtons';
import { requestInit, requestUrl, sampleVenueRef, stubFetch } from '../helpers';

const selection = (list: string) => ({ status: 200, body: { data: { list, createdAt: '2027-01-01T00:00:00.000Z', venue: sampleVenueRef } } });

describe('SEL-UI SelectionButtons (Maybe / My Choices)', () => {
  it('asks anonymous users to sign in', () => {
    render(<SelectionButtons venueId={sampleVenueRef.id} slug="grand-aurelia-ballroom" initial={null} signedIn={false} />);
    expect(screen.getByRole('link', { name: /Sign in to save/ })).toHaveAttribute('href', '/login?next=%2Fvenues%2Fgrand-aurelia-ballroom');
  });

  it('saves to Maybe, moves to My Choices, then removes', async () => {
    const fetchMock = stubFetch(selection('MAYBE'), selection('MY_CHOICES'), { status: 204 });
    const user = userEvent.setup();
    render(<SelectionButtons venueId={sampleVenueRef.id} slug="s" initial={null} signedIn />);
    const maybe = screen.getByRole('button', { name: 'Maybe' });
    const choice = screen.getByRole('button', { name: 'My Choices' });
    expect(maybe).toHaveAttribute('aria-pressed', 'false');

    await user.click(maybe);
    expect(maybe).toHaveAttribute('aria-pressed', 'true');
    expect(requestInit(fetchMock).method).toBe('PUT');
    expect(JSON.parse(String(requestInit(fetchMock).body))).toEqual({ list: 'MAYBE' });

    await user.click(choice);
    expect(choice).toHaveAttribute('aria-pressed', 'true');
    expect(maybe).toHaveAttribute('aria-pressed', 'false');

    await user.click(choice);
    expect(choice).toHaveAttribute('aria-pressed', 'false');
    expect(requestInit(fetchMock, 2).method).toBe('DELETE');
    expect(requestUrl(fetchMock, 2)).toBe(`/api/v1/me/selections/${sampleVenueRef.id}`);
    expect(screen.getByRole('status')).toHaveTextContent('Saving a venue does not reserve it');
  });

  it('reverts and reports on failure', async () => {
    stubFetch({ status: 500, body: { error: { code: 'INTERNAL_ERROR', message: 'x', requestId: 'r' } } });
    render(<SelectionButtons venueId={sampleVenueRef.id} slug="s" initial="MAYBE" signedIn />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'My Choices' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong');
    expect(screen.getByRole('button', { name: 'Maybe' })).toHaveAttribute('aria-pressed', 'true');
  });
});
