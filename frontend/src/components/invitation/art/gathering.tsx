import { Leaf, Sheet, between, pick, polar, round, scatter, times, wait, type ArtProps } from './kit';

/** Seen from above: the card is the table, and there is a place laid for everybody along both sides. */
function LaidTable() {
  const next = scatter(19);
  const place = (side: -1 | 1, i: number) => {
    const y = 300 + i * 148;
    return (
      <g key={`${side}${i}`} transform={`translate(${side === -1 ? 0 : 400} ${y}) scale(${side === -1 ? 1 : -1} 1)`}>
        <rect x="-26" y="-38" width="40" height="76" rx="14" fill="#7c4a24" />
        <rect x="-22" y="-32" width="26" height="64" rx="10" fill="#c98a4b" />
        <circle cx="39" cy="2" r="28" fill="#1c3557" opacity=".12" />
        <circle cx="38" r="27" fill="#fff" stroke="#3a6ea5" strokeWidth="2.4" />
        <circle cx="38" r="17" fill="none" stroke="#3a6ea5" strokeWidth="1" strokeDasharray="2 3" />
        <path d="M25 -38V-54M21 -38V-48M29 -38V-48M25 -54V-66" stroke="#9aa5b1" strokeWidth="2.2" strokeLinecap="round" fill="none" />
        <circle cx="52" cy="44" r="10" fill={i % 2 ? '#e7b04b' : '#b5383f'} />
        <circle cx="52" cy="44" r="10" fill="none" stroke="#fff" strokeWidth="2.2" />
        <circle cx="49" cy="41" r="2.6" fill="#fff" opacity=".7" />
      </g>
    );
  };
  return (
    <svg viewBox="0 0 400 2400" preserveAspectRatio="xMidYMin slice" aria-hidden="true" focusable="false">
      <rect width="400" height="2400" fill="#a9683a" />
      {times(40, (i) => <path key={i} d={`M0 ${i * 60 + 20}H16M384 ${i * 60 + 44}H400`} stroke="#8a4f28" strokeWidth="2" />)}
      <rect x="12" width="376" height="2400" fill="#fdfaf2" />
      <path d="M80 0V2400M320 0V2400" stroke="#3a6ea5" strokeWidth="5" />
      <path d="M87 0V2400M313 0V2400" stroke="#e0a030" strokeWidth="2" />
      {times(14, (i) => [place(-1, i), place(1, i)])}
      {times(40, (i) => (
        <Leaf key={`l${i}`} x={(i % 2 ? 84 : 316) + between(next, -7, 7)} y={round(250 + i * 52)} length={between(next, 13, 20)} turn={between(next, 0, 360)} fill={pick(next, ['#6f8f4e', '#4f7040', '#93ad6a'])} />
      ))}
    </svg>
  );
}

/** The shared platter: injera with the stews in the middle. */
function Platter() {
  const next = scatter(23);
  const stews: [number, number, number, string, string][] = [
    [0, 0, 27, '#8e2a17', '#b9472a'],
    [-44, -18, 21, '#e2a32b', '#f2c45a'],
    [42, -22, 20, '#5d7a34', '#7f9c4f'],
    [-28, 40, 20, '#c4562c', '#e0834f'],
    [34, 38, 21, '#f0d9a8', '#fff0cc'],
    [0, -50, 17, '#a33a5b', '#c96583'],
  ];
  return (
    <Sheet box="0 0 400 226">
      <g className="ia-near"><g transform="translate(200 118)">
        <circle cx="4" cy="8" r="104" fill="#1c3557" opacity=".16" />
        <circle r="103" fill="#c8893f" />
        {times(44, (i) => {
          const [x, y] = polar(0, 0, 97, i * 8.18);
          return <circle key={i} cx={x} cy={y} r="5.4" fill={['#b5383f', '#2f6d5b', '#e8c16a'][i % 3]} />;
        })}
        <circle r="90" fill="#e9dcc3" />
        <circle r="84" fill="#dccaa8" />
        {times(90, (i) => {
          const [x, y] = polar(0, 0, Math.sqrt(next()) * 82, next() * 360);
          return <circle key={i} cx={x} cy={y} r={between(next, 0.8, 1.9)} fill="#b79c70" opacity=".7" />;
        })}
        {stews.map(([x, y, r, dark, light], i) => (
          <g key={i}>
            <circle cx={x} cy={y} r={r} fill={dark} />
            <circle cx={x - 2} cy={y - 2} r={r * 0.78} fill={light} />
            {times(6, (k) => <circle key={k} cx={round(x + between(next, -r * 0.5, r * 0.5))} cy={round(y + between(next, -r * 0.5, r * 0.5))} r={between(next, 1.4, 3.2)} fill={k % 2 ? dark : '#fff3d6'} opacity=".8" />)}
          </g>
        ))}
        {[24, 148, 262].map((a) => {
          const [x, y] = polar(0, 0, 74, a);
          return <rect key={a} x={x - 13} y={y - 7} width="26" height="14" rx="7" fill="#efe3cb" stroke="#c9b48c" strokeWidth="1" transform={`rotate(${a + 90} ${x} ${y})`} />;
        })}
      </g></g>
    </Sheet>
  );
}

/** The woven border of a netela. */
function Tibeb({ y }: { y: number }) {
  return (
    <g transform={`translate(0 ${y})`}>
      <rect x="-2" width="404" height="26" fill="#f3b73f" />
      <rect x="-2" y="4" width="404" height="18" fill="#1f6b4f" />
      {times(18, (i) => (
        <g key={i} transform={`translate(${i * 24 + 1} 13)`}>
          <path d="M-10 0L0 -8L10 0L0 8Z" fill="#f3b73f" />
          <path d="M-5.4 0L0 -4.4L5.4 0L0 4.4Z" fill="#a8281f" />
          <path d="M12 -5V5M9.4 0H14.6" stroke="#fff3df" strokeWidth="1.6" />
        </g>
      ))}
    </g>
  );
}

function CoffeeCeremony({ uid }: ArtProps) {
  const next = scatter(31);
  const cup = (x: number, y: number) => (
    <g key={`${x}-${y}`} transform={`translate(${x} ${y})`}>
      <path d="M-15 0C-15 13 -8 19 0 19C8 19 15 13 15 0Z" fill="#fffaf0" />
      <ellipse rx="15" ry="4.6" fill="#fff" />
      <ellipse rx="12" ry="3.3" fill="#3b1a0c" />
      <path d="M-13.6 5C-6 9 6 9 13.6 5" fill="none" stroke="#a8281f" strokeWidth="1.8" />
      <path d="M-12 9C-5 12.6 5 12.6 12 9" fill="none" stroke="#1f6b4f" strokeWidth="1.4" />
      <path d="M-6 19H6" stroke="#e9dcc6" strokeWidth="3" strokeLinecap="round" />
    </g>
  );
  return (
    <Sheet box="0 0 400 392">
      <defs>
        <linearGradient id={`${uid}clay`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4a3a36" />
          <stop offset="1" stopColor="#140d0c" />
        </linearGradient>
        <radialGradient id={`${uid}fire`}>
          <stop offset="0" stopColor="#ffb347" stopOpacity=".7" />
          <stop offset="1" stopColor="#ffb347" stopOpacity="0" />
        </radialGradient>
      </defs>
      <Tibeb y={0} />
      <circle cx="214" cy="216" r="176" fill={`url(#${uid}fire)`} />
      <g fill="none" stroke="#fff0d6" strokeLinecap="round">
        {[[112, 262], [96, 270], [150, 268], [176, 272]].map(([x, y], i) => (
          <path key={i} className={`ia-steam ${wait(i * 3)}`} d={`M${x} ${y}C${x! - 16} ${y! - 26} ${x! + 18} ${y! - 44} ${x! + 2} ${y! - 72}C${x! - 12} ${y! - 96} ${x! + 12} ${y! - 108} ${x! + 6} ${y! - 128}`} strokeWidth={4 - i * 0.6} opacity=".5" />
        ))}
      </g>
      {/* The jebena, tilted to pour */}
      <g className="ia-near">
        <g className="ia-pour">
          <g transform="translate(252 166) rotate(-24)">
            <path d="M-12 -96C-15 -70 -14 -46 -22 -24C-62 -8 -72 30 -56 58C-44 78 44 78 56 58C72 30 62 -8 22 -24C14 -46 15 -70 12 -96Z" fill={`url(#${uid}clay)`} />
            <path d="M-46 4C-74 -12 -86 -26 -94 -46L-84 -50C-76 -34 -62 -22 -36 -14Z" fill={`url(#${uid}clay)`} />
            <path d="M20 -34C64 -56 88 -8 54 26" fill="none" stroke="#2a1d1a" strokeWidth="10" strokeLinecap="round" />
            <path d="M-15 -96H15C17 -104 8 -112 0 -116C-8 -112 -17 -104 -15 -96Z" fill="#c9a067" />
            <path d="M-19 -32C-8 -27 8 -27 19 -32M-60 22C-30 36 30 36 62 22" fill="none" stroke="#b8643a" strokeWidth="3" />
            <path d="M-48 10C-52 26 -48 44 -40 54" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity=".28" />
          </g>
        </g>
        <path d="M150 160C144 196 142 232 142 274" fill="none" stroke="#3b1a0c" strokeWidth="5" strokeLinecap="round" />
      </g>
      {/* Low table, cups, and fresh grass on the floor */}
      <g className="ia-nearer">
        <path d="M44 306H300L288 322H56Z" fill="#8a4a24" />
        <path d="M56 322H288V338H56Z" fill="#6b3517" />
        {times(10, (i) => <path key={i} d={`M${64 + i * 23} 323l9 7l9 -7`} fill="none" stroke="#d99a4e" strokeWidth="1.8" />)}
        <path d="M66 338V362H78V338ZM266 338V362H278V338Z" fill="#5a2b12" />
        {cup(104, 290)}
        {cup(142, 286)}
        {cup(180, 290)}
        {cup(218, 286)}
        <g stroke="#7fa23f" strokeLinecap="round">
          {times(64, (i) => {
            const x = between(next, -4, 404);
            const y = between(next, 360, 388);
            return <path key={i} d={`M${x} ${y}q${between(next, -8, 8)} ${between(next, -14, -7)} ${between(next, -16, 16)} ${between(next, -22, -10)}`} fill="none" strokeWidth="2.4" stroke={pick(next, ['#8fb04a', '#6a8c34', '#b4cc6a'])} />;
          })}
        </g>
        <g transform="translate(346 330)">
          <path d="M-18 22C-22 0 22 0 18 22L12 30H-12Z" fill="#2a1d1a" />
          <ellipse cy="8" rx="15" ry="4" fill="#ff8a3d" className="ia-glow" />
          <path className="ia-steam w4" d="M0 2C-14 -18 14 -34 0 -58C-10 -78 12 -92 4 -116" fill="none" stroke="#fff0d6" strokeWidth="3" strokeLinecap="round" opacity=".45" />
        </g>
      </g>
    </Sheet>
  );
}

function TibebFoot() {
  return <Sheet box="0 0 400 26"><Tibeb y={0} /></Sheet>;
}

export const GATHERING_ART = {
  'long-table': { Back: LaidTable, Art: Platter },
  'coffee-ceremony': { Art: CoffeeCeremony, Foot: TibebFoot },
};
