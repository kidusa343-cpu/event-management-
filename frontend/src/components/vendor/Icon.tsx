/** Thin line icons of the vendor website. Always decorative: the text beside them carries the meaning. */
const PATHS = {
  overview: 'M4 13h6V4H4v9Zm0 7h6v-4H4v4Zm10 0h6v-9h-6v9Zm0-16v4h6V4h-6Z',
  listings: 'M4 7.5 12 3l8 4.5-8 4.5-8-4.5Zm0 5L12 17l8-4.5M4 16.8 12 21l8-4.2',
  calendar: 'M4 6.5h16V20H4V6.5ZM4 10.5h16M8 3.5v5M16 3.5v5',
  bookings: 'M6 3.5h12v17l-3-2-3 2-3-2-3 2v-17ZM9 8.5h6M9 12.5h6',
  profile: 'M4 20V9.5L12 4l8 5.5V20M4 20h16M9.5 20v-5.5h5V20',
  plus: 'M12 5v14M5 12h14',
  check: 'm5 12.5 4.5 4.5L19 7.5',
  close: 'M6 6l12 12M18 6 6 18',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Zm9.5 2.8a2.8 2.8 0 1 0 0-5.6 2.8 2.8 0 0 0 0 5.6Z',
  edit: 'M4 20h4L19 9l-4-4L4 16v4ZM13 7l4 4',
  trash: 'M5 7h14M9.5 7V4.5h5V7M7 7l1 13h8l1-13M10.5 11v5.5M13.5 11v5.5',
  photo: 'M4 6h16v13H4V6Zm0 10 4.5-4.5 4 4 2.5-2.5 5 5M15.5 10.2a1.2 1.2 0 1 0 0-2.4 1.2 1.2 0 0 0 0 2.4Z',
  clock: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17ZM12 7.5V12l3 2',
  people: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm-5.5 8.5c0-3 2.5-5 5.5-5s5.5 2 5.5 5M16 11.2a2.6 2.6 0 0 0 0-5.2M17.5 14.6c1.9.6 3 2.4 3 4.9',
  mail: 'M4 6h16v12H4V6Zm0 .5 8 6 8-6',
  star: 'm12 4 2.4 5 5.6.7-4.1 3.8 1.1 5.5-5-2.8L7 19l1.1-5.5L4 9.7 9.6 9 12 4Z',
  pause: 'M9 6v12M15 6v12',
  play: 'M8 5.5v13l10-6.5L8 5.5Z',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  down: 'M6 9.5l6 6 6-6',
  tag: 'M4 4h8l8 8-8 8-8-8V4Zm4.2 5.4a1.2 1.2 0 1 0 0-2.4 1.2 1.2 0 0 0 0 2.4Z',
  store: 'M4 10h16v10H4V10Zm0 0 2-6h12l2 6M9.5 20v-5h5v5',
  alert: 'M12 4 2.8 20h18.4L12 4Zm0 6v4.5M12 17.2v.3',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, className = '' }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`vd-icon ${className}`.trim()} aria-hidden="true" focusable="false">
      <path d={PATHS[name]} />
    </svg>
  );
}
