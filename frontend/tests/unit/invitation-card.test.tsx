import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { INVITATION_DESIGNS } from '@event-platform/shared';
import { InvitationCard, type InvitationFace } from '@/components/invitation/InvitationCard';
import { InvitationStage, OPENING_MS } from '@/components/invitation/InvitationStage';
import { DRAWINGS } from '@/components/invitation/art';
import { initialsOf } from '@/components/invitation/art/kit';

const face = (over: Partial<InvitationFace> = {}): InvitationFace => ({
  design: 'garden-vows',
  title: 'Selam & Dawit',
  intro: 'Together with their families',
  greeting: 'Dear Meron,',
  message: 'Be with us.',
  date: 'Saturday, 20 March 2027',
  time: '18:00',
  place: 'Rosewood Garden Estate',
  pictureUrl: null,
  ...over,
});

describe('INV-ART every design is drawn', () => {
  it('INV-ART-01 each design in the catalogue has drawings of its own, and nothing is drawn for a design that does not exist', () => {
    expect(Object.keys(DRAWINGS).sort()).toEqual(INVITATION_DESIGNS.map((d) => d.key).sort());
    const arts = Object.values(DRAWINGS).flatMap((d) => [d.Back, d.Art, d.Foot].filter(Boolean));
    expect(new Set(arts).size).toBe(arts.length);
  });

  it.each(INVITATION_DESIGNS.map((d) => d.key))('INV-ART-02 %s shows the words, hides its drawings from screen readers and keeps to the content security policy', (design) => {
    const { container } = render(<InvitationCard face={face({ design })} />);
    for (const words of ['Selam & Dawit', 'Together with their families', 'Dear Meron,', 'Be with us.', 'Saturday, 20 March 2027', '18:00', 'Rosewood Garden Estate']) {
      expect(screen.getByText(words, { ignore: '[aria-hidden] *' })).toBeInTheDocument();
    }
    expect(container.querySelectorAll('svg').length).toBeGreaterThan(0);
    for (const svg of container.querySelectorAll('svg')) expect(svg.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(container.querySelector('[style]')).toBeNull();
    expect(container.innerHTML).not.toMatch(/NaN|undefined/);
  });

  it('INV-ART-03 two cards on one page never share a gradient', () => {
    const { container } = render(<><InvitationCard face={face({ design: 'the-ring' })} /><InvitationCard face={face({ design: 'the-ring' })} /></>);
    const ids = [...container.querySelectorAll('[id]')].map((e) => e.id);
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('INV-ART-04 what is not known yet is left out', () => {
    render(<InvitationCard face={face({ time: null, place: null })} />);
    expect(screen.getByText('Date')).toBeInTheDocument();
    expect(screen.queryByText('Time')).toBeNull();
    expect(screen.queryByText('Place')).toBeNull();
  });

  it.each([
    ['Selam & Dawit’s wedding', ['S', 'D']],
    ['Hana and Yonas', ['H', 'Y']],
    ['ሰላም እና ዳዊት', ['ሰ', 'ዳ']],
    ['liya', ['L', null]],
    ['♥', ['♥', null]],
  ] as const)('INV-ART-05 the initials of “%s”', (title, initials) => {
    expect(initialsOf(title)).toEqual(initials);
  });
});

describe('INV-FIT a title fits its card', () => {
  it.each([
    ['Hanna & Dawit', null], // short words keep the design's own size
    ['A day to remember', '8'],
    ['Graduation', '10'],
    ['Congratulations, Woldegebriel!', '16'],
    ['Get-together', '8'], // may continue on the next line after the hyphen
    ['የክብረበዓላችን ቀን', '14'], // Ethiopic letters are wider
    ['Llanfairpwllgwyngyllgogerychwyrndrobwll', '24'],
  ])('INV-FIT-01 “%s”: the card knows how long the longest word is', (title, word) => {
    const { container } = render(<InvitationCard face={face({ title })} />);
    expect(container.querySelector('.inv')!.getAttribute('data-word')).toBe(word);
  });
});

describe('INV-OPEN an invitation is opened', () => {
  afterEach(() => vi.useRealTimers());
  const prefersLessMovement = (yes: boolean) => vi.stubGlobal('matchMedia', (media: string) => ({ media, matches: yes && media.includes('reduce') }));

  it('INV-OPEN-01 arrives closed with the guest’s name, and the invitation follows the cover', () => {
    vi.useFakeTimers();
    prefersLessMovement(false);
    const opened = vi.fn();
    render(<InvitationStage kind="WEDDING" title="Selam & Dawit" guestName="Meron" onOpened={opened}><InvitationCard face={face()} /></InvitationStage>);
    const card = screen.getByText('Be with us.').closest('.inv-stage__card')!;
    expect(card).toHaveAttribute('inert');
    fireEvent.click(screen.getByRole('button', { name: /For Meron.*Open the invitation/ }));
    expect(card).not.toHaveAttribute('inert');
    expect(opened).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(OPENING_MS));
    expect(screen.queryByRole('button')).toBeNull();
    expect(opened).toHaveBeenCalledOnce();
    expect(card).toHaveFocus();
  });

  it('INV-OPEN-02 opens at once for someone who asked for less movement', () => {
    vi.useFakeTimers();
    prefersLessMovement(true);
    render(<InvitationStage kind="PARTY" title="Rooftop" guestName={null}><InvitationCard face={face({ design: 'mirror-ball' })} /></InvitationStage>);
    fireEvent.click(screen.getByRole('button', { name: /You are invited/ }));
    act(() => void vi.advanceTimersByTime(0));
    expect(screen.queryByRole('button')).toBeNull();
  });
});
