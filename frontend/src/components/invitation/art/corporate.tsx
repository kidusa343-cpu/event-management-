import { Sheet, polar, round, times, wait, type ArtProps } from './kit';

/** One arch of the hall, `s` of its full size, seen along its axis. */
function arch(s: number): string {
  const x = (n: number) => round(200 + n * s);
  const y = (n: number) => round(214 + n * s);
  return `M${x(-230)} ${y(150)}V${y(-60)}C${x(-230)} ${y(-250)} ${x(230)} ${y(-250)} ${x(230)} ${y(-60)}V${y(150)}`;
}

function Person({ x, y, s, fill }: { x: number; y: number; s: number; fill: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} fill={fill}>
      <circle cy="-34" r="4.6" />
      <path d="M-7 -27C-3 -30 3 -30 7 -27L6 -10L4 0H1L0 -11L-1 0H-4L-6 -10Z" />
    </g>
  );
}

function Atrium() {
  const scales = times(13, (i) => 0.84 ** i);
  return (
    <Sheet box="0 0 400 284">
      <g fill="none" stroke="#16324f" strokeLinejoin="round">
        {scales.map((s, i) => (
          <g key={i} className={i < 3 ? 'ia-nearer' : i < 7 ? 'ia-near' : undefined}>
            <path className="ia-draw" pathLength="1" d={arch(s)} strokeWidth={round(1.9 * s + 0.35)} opacity={round(0.35 + 0.65 * s)} />
          </g>
        ))}
        {times(9, (i) => {
          const a = 180 + i * 22.5;
          const [ix, iy] = polar(200, 196, 24, a);
          const [ox, oy] = polar(200, 204, 300, a);
          return <path key={i} className="ia-draw" pathLength="1" d={`M${ix} ${iy}L${ox} ${oy}`} strokeWidth=".6" opacity=".55" />;
        })}
        {times(9, (i) => <path key={`f${i}`} d={`M${round(200 + (i - 4) * 6.4)} 232L${round(200 + (i - 4) * 96)} 372`} strokeWidth=".6" opacity=".5" />)}
        {times(6, (i) => <path key={`h${i}`} d={`M0 ${round(236 + i * i * 2.4)}H400`} strokeWidth=".5" opacity=".35" />)}
      </g>
      <circle className="ia-glow" cx="200" cy="198" r="21" fill="#2f6bff" />
      <g className="ia-near">
        <Person x={176} y={246} s={0.62} fill="#16324f" />
        <Person x={188} y={248} s={0.66} fill="#16324f" />
        <Person x={232} y={258} s={0.9} fill="#16324f" />
      </g>
      <g className="ia-nearer">
        <Person x={268} y={280} s={1.5} fill="#2f6bff" />
        <Person x={114} y={276} s={1.36} fill="#16324f" />
      </g>
    </Sheet>
  );
}

function Keynote({ uid }: ArtProps) {
  const pages = ['#12307a', '#1a45c4', '#2563ff', '#4d8dff', '#86b8ff', '#c7deff', '#ffffff'];
  return (
    <Sheet box="0 0 400 300">
      <defs>
        <linearGradient id={`${uid}edge`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#050d22" stopOpacity="0" />
          <stop offset="1" stopColor="#050d22" stopOpacity=".55" />
        </linearGradient>
      </defs>
      <g transform="translate(408 296)">
        {pages.map((fill, i) => (
          <g key={fill} transform={`rotate(${round(-4 + (6 - i) * 13.4 - 0)})`}>
            <g className={`ia-fan ${wait(i)}`}>
              <path d="M0 0L-330 -64C-340 -66 -342 -76 -336 -84L-252 -196C-246 -204 -236 -206 -228 -200Z" fill={fill} />
              <path d="M0 0L-330 -64L-300 -106Z" fill={`url(#${uid}edge)`} opacity=".7" />
            </g>
          </g>
        ))}
      </g>
    </Sheet>
  );
}

export const CORPORATE_ART = {
  atrium: { Art: Atrium },
  keynote: { Art: Keynote },
};
