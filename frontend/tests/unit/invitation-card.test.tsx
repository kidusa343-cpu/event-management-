import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { INVITATION_DESIGNS } from '@event-platform/shared';
import { InvitationCard, type InvitationFace } from '@/components/invitation/InvitationCard';
import { InvitationStage, OPENING_MS } from '@/components/invitation/InvitationStage';
import { LOOKS, initialsOf } from '@/lib/invitation-art';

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

const PICTURES = 'public/invitations';

describe('INV-ART every design has its picture', () => {
  it('INV-ART-01 each design in the catalogue has a picture of its own in every size, and there is none for a design that does not exist', () => {
    const keys = INVITATION_DESIGNS.map((d) => d.key).sort();
    expect(Object.keys(LOOKS).sort()).toEqual(keys);
    for (const size of ['480', '1200', 'blur']) {
      const files = readdirSync(PICTURES).filter((f) => f.endsWith(`-${size}.webp`));
      expect(files.map((f) => f.replace(`-${size}.webp`, '')).sort()).toEqual(keys);
      expect(new Set(files.map((f) => createHash('sha1').update(readFileSync(`${PICTURES}/${f}`)).digest('hex'))).size).toBe(files.length);
    }
    for (const { seal } of Object.values(LOOKS)) expect(readdirSync(PICTURES)).toContain(`seal-${seal}.webp`);
  });

  it.each(INVITATION_DESIGNS.map((d) => d.key))('INV-ART-02 %s shows the words, hides its picture from screen readers and keeps to the content security policy', (design) => {
    const { container } = render(<InvitationCard face={face({ design })} />);
    for (const words of ['Selam & Dawit', 'Together with their families', 'Dear Meron,', 'Be with us.', 'Saturday, 20 March 2027', '18:00', 'Rosewood Garden Estate']) {
      expect(screen.getByText(words, { ignore: '[aria-hidden] *' })).toBeInTheDocument();
    }
    const pictures = [...container.querySelectorAll('img')];
    expect(pictures.map((p) => p.getAttribute('src'))).toContain(`/invitations/${design}-480.webp`);
    for (const picture of pictures) {
      expect(picture).toHaveAttribute('alt', '');
      expect(picture.closest('[aria-hidden="true"]')).not.toBeNull();
    }
    expect(container.querySelector('[style]')).toBeNull();
    expect(container.innerHTML).not.toMatch(/NaN|undefined/);
  });

  it('INV-ART-03 in the list of designs a card shows its front only', () => {
    const { container } = render(<InvitationCard still face={face({ pictureUrl: '/our-picture.jpg' })} />);
    expect(screen.getByText('Selam & Dawit')).toBeInTheDocument();
    expect(screen.queryByText('Be with us.')).toBeNull();
    expect(container.querySelector('[src="/our-picture.jpg"]')).toBeNull();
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
    ['የሰላም እና የዳዊት ሠርግ', ['ሰ', 'ዳ']], // “of Selam and of Dawit”: the possessive is no initial
    ['የማነ እና ሰላም', ['የ', 'ሰ']], // a name may begin with the same letter
    ['♥', ['♥', null]],
    // “and” in the languages invitations are written in
    ['Marie et Paul', ['M', 'P']],
    ['Anna und Max', ['A', 'M']],
    ['Lucía y Mateo', ['L', 'M']],
    ['Giulia e Marco', ['G', 'M']],
    ['Анна и Иван', ['А', 'И']],
    ['ليلى وعمر', ['ل', 'ع']],
    ['陈伟与李娜的婚礼', ['陈', '李']],
    ['प्रिया और अर्जुन', ['प', 'अ']],
    ['Yvonne', ['Y', null]], // not every y or e stands between two names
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
    ['陈伟与李娜的婚礼', null], // a line of Chinese or Japanese may end after any letter
  ])('INV-FIT-01 “%s”: the card knows how long the longest word is', (title, word) => {
    const { container } = render(<InvitationCard face={face({ title })} />);
    expect(container.querySelector('.inv')!.getAttribute('data-word')).toBe(word);
  });
});

describe('INV-INT an invitation in any language', () => {
  it.each([
    ['Chloé & André', null],
    ['Łukasz i Zofia', 'extended'], // not every typeface has these letters
    ['Анна и Иван', 'extended'],
    ['ليلى وعمر', 'other'], // neither slanted nor tightly set
    ['結婚式', 'other'],
  ])('INV-INT-01 “%s”: the card knows which letters it has to set', (title, letters) => {
    const { container } = render(<InvitationCard face={face({ title })} />);
    expect(container.querySelector('.inv')!.getAttribute('data-letters')).toBe(letters);
  });

  it('INV-INT-02 whatever the host writes runs in the direction of its own language', () => {
    render(<InvitationCard face={face({ title: 'ليلى وعمر', intro: 'مع عائلتيهما', greeting: 'عزيزتي Meron,', message: 'يسعدنا حضوركم', place: 'دبي' })} />);
    for (const words of ['ليلى وعمر', 'مع عائلتيهما', 'عزيزتي Meron,', 'يسعدنا حضوركم', 'دبي']) expect(screen.getByText(words)).toHaveAttribute('dir', 'auto');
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

  it.each([
    ['WEDDING', 'cathedral-veil', 'envelope', 'SD'],
    ['CONCERT', 'main-stage', 'doors', 'SD'],
  ] as const)('INV-OPEN-03 a %s arrives with %s on it, closed in its own way and sealed with the initials', (kind, design, opening, initials) => {
    prefersLessMovement(false);
    const { container } = render(<InvitationStage kind={kind} title="Selam & Dawit" guestName={null}><p>Inside</p></InvitationStage>);
    const stage = container.querySelector('.inv-stage')!;
    expect(stage).toHaveAttribute('data-design', design); // the first of its kind when none is named
    expect(stage).toHaveAttribute('data-opening', opening);
    expect(stage.querySelector('.inv-seal')).toHaveTextContent(initials);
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
