import { Sheet, between, round, scatter, times, wait, type ArtProps } from './kit';

function Plane({ fill }: { fill: string }) {
  return <path d="M34 0C34 -4 26 -6 18 -6L2 -6L-14 -28H-22L-13 -6H-26L-33 -14H-39L-34 0L-39 14H-33L-26 6H-13L-22 28H-14L2 6L18 6C26 6 34 4 34 0Z" fill={fill} />;
}

function Route() {
  const next = scatter(14);
  const cloud = (x: number, y: number, s: number, i: number) => (
    <g key={i} transform={`translate(${x} ${y}) scale(${s})`}>
      <path className={`ia-drift ${wait(i * 3)}`} d="M0 30C-16 30 -18 8 2 10C4 -10 34 -12 38 6C54 -2 68 14 58 22C74 26 66 40 54 38H6C2 38 0 34 0 30Z" fill="#fff" opacity=".9" />
    </g>
  );
  return (
    <Sheet box="0 0 400 190">
      <g className="ia-far">
        <circle cx="330" cy="46" r="30" fill="#ffd23f" />
        {times(5, (i) => cloud(between(next, 0, 340), between(next, 4, 120), between(next, 0.5, 1), i))}
      </g>
      <path d="M44 162C130 52 270 52 356 162" fill="none" stroke="#fff" strokeWidth="2.6" strokeDasharray="2 9" strokeLinecap="round" />
      <circle cx="44" cy="162" r="7" fill="#fff" />
      <path d="M356 168C346 152 342 148 342 140A14 14 0 0 1 370 140C370 148 366 152 356 168Z" fill="#e8442e" />
      <circle cx="356" cy="140" r="5" fill="#fff" />
      {/* Turns about the middle of the circle the route is part of. */}
      <g className="ia-flight">
        <g transform="translate(200 78) scale(1.1)"><Plane fill="#0b3c5d" /></g>
      </g>
    </Sheet>
  );
}

/** A strip of bars, as on a boarding card; the pattern is made from the title and carries no data. */
function Bars({ title }: ArtProps) {
  const next = scatter([...title].reduce((sum, c) => sum * 31 + c.codePointAt(0)!, 7) | 0);
  const bars: { x: number; w: number }[] = [];
  for (let x = 32; x <= 364;) {
    const w = 1 + Math.floor(next() * 4);
    bars.push({ x, w });
    x += w + 1.6;
  }
  return (
    <Sheet box="0 0 400 74">
      {bars.map(({ x, w }, i) => <rect key={i} x={round(x)} y="4" width={i % 2 ? w * 0.6 : w} height="48" fill="#0b3c5d" />)}
    </Sheet>
  );
}

function Balloon({ x, y, s, colours, i }: { x: number; y: number; s: number; colours: readonly [string, string]; i: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <g className={`ia-float ${wait(i * 3)}`}>
        <path d="M0 -44C30 -44 44 -22 42 -2C40 20 18 34 10 46H-10C-18 34 -40 20 -42 -2C-44 -22 -30 -44 0 -44Z" fill={colours[0]} />
        <path d="M0 -44C14 -40 18 -18 17 0C16 20 8 34 4 46H-4C-8 34 -16 20 -17 0C-18 -18 -14 -40 0 -44Z" fill={colours[1]} />
        <path d="M0 -44C-24 -40 -32 -20 -31 0C-29 20 -15 34 -9 46H-10C-18 34 -40 20 -42 -2C-44 -22 -30 -44 0 -44Z" fill="#fff" opacity=".22" />
        <path d="M-9 47L-6 60M9 47L6 60" stroke="#4b2a2a" strokeWidth="1.4" />
        <rect x="-8" y="59" width="16" height="12" rx="2.5" fill="#6b3d22" />
      </g>
    </g>
  );
}

function HighCountry({ uid }: ArtProps) {
  return (
    <Sheet box="0 0 400 360">
      <defs>
        <radialGradient id={`${uid}sun`}>
          <stop offset=".18" stopColor="#fff6d8" />
          <stop offset=".3" stopColor="#ffd28a" stopOpacity=".7" />
          <stop offset="1" stopColor="#ffb36b" stopOpacity="0" />
        </radialGradient>
        {[['#e79a86', '#f6c3a0'], ['#b86a7c', '#dc9388'], ['#7a456f', '#a4647c'], ['#54386a', '#3b2750']].map(([top, bottom], i) => (
          <linearGradient key={i} id={`${uid}m${i}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={top} />
            <stop offset="1" stopColor={bottom} />
          </linearGradient>
        ))}
      </defs>
      <g className="ia-far">
        <circle cx="262" cy="130" r="150" fill={`url(#${uid}sun)`} />
        <path d="M-20 360V176L24 150L52 168L88 126L112 148L138 132L170 172L214 146L248 176L290 138L322 166L352 148L420 190V360Z" fill={`url(#${uid}m0)`} />
      </g>
      <path d="M-20 360V212L30 190L70 204L74 178L120 176L128 214L176 206L186 186L236 184L246 220L300 200L340 214L420 192V360Z" fill={`url(#${uid}m1)`} />
      <g className="ia-near">
        <Balloon x={92} y={72} s={1.05} colours={['#d7263d', '#ffd23f']} i={0} />
        <path d="M-20 360V268L40 236L84 258L96 238L150 234L168 270L230 252L262 226L320 224L336 256L420 236V360Z" fill={`url(#${uid}m2)`} />
        <Balloon x={322} y={120} s={0.6} colours={['#1b7f79', '#f5f0dc']} i={1} />
      </g>
      <Balloon x={210} y={44} s={0.4} colours={['#5b3b8c', '#ff9f6b']} i={2} />
      <g className="ia-nearer">
        <path d="M-20 420V318L50 288L102 306L160 284L214 312L272 292L330 300L420 276V420Z" fill={`url(#${uid}m3)`} />
        {/* An acacia on the ridge */}
        <g fill="#241634">
          <path d="M316 306C318 284 312 270 306 260L311 258C316 268 320 262 326 254L330 257C322 270 322 288 324 306Z" />
          <path d="M276 258C284 240 310 242 318 238C332 232 360 240 364 254C350 264 290 266 276 258Z" />
        </g>
      </g>
      <rect x="-2" y="346" width="404" height="2400" fill="#3b2750" />
    </Sheet>
  );
}

export const TRIP_ART = {
  'boarding-pass': { Art: Route, Foot: Bars },
  'high-country': { Art: HighCountry },
};
