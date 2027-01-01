import { Sheet, between, pick, round, scatter, times, wait, type ArtProps } from './kit';

function Beams({ uid }: ArtProps) {
  const lamps: [number, string, number][] = [[28, '#ff2e88', 26], [110, '#22d3ee', 13], [200, '#ffd23f', 0], [290, '#a855f7', -13], [372, '#ff6b35', -26]];
  return (
    <Sheet box="0 0 400 640">
      <defs>
        {lamps.map(([, colour], i) => (
          <linearGradient key={colour} id={`${uid}beam${i}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={colour} stopOpacity=".85" />
            <stop offset="1" stopColor={colour} stopOpacity="0" />
          </linearGradient>
        ))}
      </defs>
      {lamps.map(([x, colour, turn], i) => (
        <g key={colour} transform={`translate(${x} 18) rotate(${-turn})`}>
          <path className={`ia-beam ${wait(i * 2)}`} d="M-6 0L-66 560H66L6 0Z" fill={`url(#${uid}beam${i})`} />
        </g>
      ))}
      <g stroke="#3a3350" strokeWidth="2.4">
        <path d="M-4 4H404M-4 18H404" />
        {times(21, (i) => <path key={i} d={`M${i * 20 - 4} ${i % 2 ? 4 : 18}L${i * 20 + 16} ${i % 2 ? 18 : 4}`} strokeWidth="1.4" />)}
      </g>
      {lamps.map(([x, colour]) => (
        <g key={colour}>
          <rect x={x - 10} y="16" width="20" height="15" rx="3" fill="#17122a" />
          <ellipse cx={x} cy="32" rx="9" ry="4" fill="#fff" />
          <ellipse cx={x} cy="33" rx="13" ry="6" fill={colour} opacity=".6" />
        </g>
      ))}
    </Sheet>
  );
}

function Crowd({ uid }: ArtProps) {
  const next = scatter(33);
  const row = (n: number, base: number, size: number, fill: string, key: string) => (
    <g key={key} fill={fill} stroke={fill} strokeLinecap="round">
      {times(n, (i) => {
        const x = round((400 / (n - 1)) * i + between(next, -6, 6));
        const y = base + between(next, -7, 7);
        const pose = Math.floor(next() * 4);
        return (
          <g key={i} className={`ia-jump ${wait(i * 2 + n)}`}>
            <circle cx={x} cy={y} r={size} stroke="none" />
            <path d={`M${round(x - size * 1.9)} ${y + size * 7}C${round(x - size * 1.9)} ${round(y + size * 1.4)} ${round(x + size * 1.9)} ${round(y + size * 1.4)} ${round(x + size * 1.9)} ${y + size * 7}Z`} stroke="none" />
            {pose > 0 && <path d={`M${round(x - size * 1.3)} ${round(y + size * 2.1)}L${round(x - size * 1.9)} ${round(y - size * 1.9)}`} strokeWidth={size * 0.62} fill="none" />}
            {pose > 1 && <path d={`M${round(x + size * 1.3)} ${round(y + size * 2.1)}L${round(x + size * 1.7)} ${round(y - size * 2.3)}`} strokeWidth={size * 0.62} fill="none" />}
            {pose === 3 && <rect x={round(x + size * 1.3)} y={round(y - size * 3.4)} width={size * 0.9} height={size * 1.4} rx="1" fill="#d9f6ff" stroke="none" />}
          </g>
        );
      })}
    </g>
  );
  return (
    <Sheet box="0 0 400 270">
      <defs>
        <radialGradient id={`${uid}stage`} cx=".5" cy="1" r=".9">
          <stop offset="0" stopColor="#ffdf7e" />
          <stop offset=".25" stopColor="#ff5d8f" stopOpacity=".9" />
          <stop offset="1" stopColor="#7c2bd6" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x="-2" y="-60" width="404" height="260" fill={`url(#${uid}stage)`} className="ia-glow" />
      <g className="ia-far">
        {times(25, (i) => (
          <rect key={i} className={`ia-level ${wait(i * 4)}`} x={34 + i * 13.6} y={round(150 - 26 - 62 * Math.abs(Math.sin(i * 1.9)))} width="8" height={round(26 + 62 * Math.abs(Math.sin(i * 1.9)))} rx="1.5" fill={['#22d3ee', '#a855f7', '#ffd23f', '#ff2e88'][i % 4]} opacity=".55" />
        ))}
        <path d="M20 152H380L396 174H4Z" fill="#150f28" />
        {/* The singer: one arm up, microphone in hand */}
        <g fill="#0b0716" stroke="#0b0716" strokeLinecap="round">
          <circle cx="200" cy="66" r="8.5" stroke="none" />
          <path d="M190 82C194 76 206 76 211 82L209 118H192Z" stroke="none" />
          <path d="M194 116L184 153M206 116L219 153" strokeWidth="8" />
          <path d="M210 84L230 56L234 34M191 86L180 98L195 76" strokeWidth="5.4" fill="none" />
          <path d="M196 76L190 72" strokeWidth="3.4" />
        </g>
      </g>
      <g className="ia-near">{row(15, 176, 8.5, '#3b1863', 'a')}</g>
      <g>{row(11, 204, 11.5, '#1f0d3c', 'b')}</g>
      <g className="ia-nearer">{row(8, 236, 15, '#08050f', 'c')}</g>
    </Sheet>
  );
}

function Record({ uid }: ArtProps) {
  return (
    <Sheet box="0 0 400 306">
      <defs>
        <clipPath id={`${uid}sleeve`}><rect x="26" y="34" width="250" height="250" rx="3" /></clipPath>
        <radialGradient id={`${uid}shine`}>
          <stop offset=".3" stopColor="#3a3a40" />
          <stop offset="1" stopColor="#131316" />
        </radialGradient>
      </defs>
      <ellipse cx="206" cy="291" rx="190" ry="10" fill="#7a3d10" opacity=".3" />
      <g className="ia-far">
        <g transform="translate(266 159)">
          <g className="ia-spin">
            <circle r="118" fill={`url(#${uid}shine)`} />
            {times(11, (i) => <circle key={i} r={round(50 + i * 6)} fill="none" stroke="#5a5a63" strokeWidth=".7" opacity=".7" />)}
            <path d="M0 0L-38 -110A118 118 0 0 1 -4 -118ZM0 0L38 110A118 118 0 0 1 4 118Z" fill="#fff" opacity=".13" />
            <circle r="40" fill="#1e7f86" />
            <path d="M-28 -12H28M-28 12H28" stroke="#f6e7c4" strokeWidth="3" />
            <circle r="4" fill="#e9a820" />
          </g>
        </g>
      </g>
      <g className="ia-nearer">
        <rect x="31" y="40" width="250" height="250" rx="3" fill="#7a3d10" opacity=".35" />
        <rect x="26" y="34" width="250" height="250" rx="3" fill="#1e7f86" />
        <g clipPath={`url(#${uid}sleeve)`}>
          <path d="M26 284A224 224 0 0 1 250 60" fill="none" stroke="#f6e7c4" strokeWidth="26" transform="translate(26 0)" />
          <path d="M52 284A198 198 0 0 1 250 86" fill="none" stroke="#e9a820" strokeWidth="26" transform="translate(26 0)" />
          <path d="M78 284A172 172 0 0 1 250 112" fill="none" stroke="#e4572e" strokeWidth="26" transform="translate(26 0)" />
          <path d="M104 284A146 146 0 0 1 250 138" fill="none" stroke="#8c2a35" strokeWidth="26" transform="translate(26 0)" />
          <circle cx="84" cy="92" r="31" fill="#f6e7c4" />
        </g>
        <path d="M26 34H276V284" fill="none" stroke="#fff" strokeWidth="1" opacity=".25" />
      </g>
    </Sheet>
  );
}

function Notes() {
  const next = scatter(4);
  return (
    <Sheet box="0 0 400 300">
      {times(6, (i) => (
        <g key={i} transform={`translate(${between(next, 318, 384)} ${between(next, 30, 120)}) scale(${between(next, 0.8, 1.3)})`}>
          <path className={`ia-rise ${wait(i * 2)}`} d="M0 14C-7 12-10 20-4 22C1 23 4 20 4 16V-2L14 -5V10C7 8 4 16 10 18C15 19 18 16 18 12V-12L0 -7Z" fill={pick(next, ['#8c2a35', '#1e7f86', '#e4572e'])} />
        </g>
      ))}
    </Sheet>
  );
}

export const CONCERT_ART = {
  'main-stage': { Back: Beams, Foot: Crowd },
  'on-the-record': { Back: Notes, Art: Record },
};
