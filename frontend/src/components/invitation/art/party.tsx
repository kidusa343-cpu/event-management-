import { Glint, Sheet, between, pick, polar, round, scatter, times, wait, type ArtProps } from './kit';

function MirrorBall({ uid }: ArtProps) {
  const R = 106;
  const next = scatter(8);
  const shades = ['#f4d9ff', '#c79bff', '#8f5be8', '#5f2fb8', '#ff9ad5', '#7ee7ff', '#ffffff', '#3d1c80'];
  const rows = 12;
  // Tiles follow the sphere: rows get lower and columns narrower towards the edge.
  const tiles = times(rows, (r) => {
    const a0 = -90 + (180 / rows) * r;
    const a1 = a0 + 180 / rows;
    const rad = Math.PI / 180;
    const y0 = R * Math.sin(a0 * rad);
    const y1 = R * Math.sin(a1 * rad);
    const w = R * Math.cos(((a0 + a1) / 2) * rad);
    return times(14, (c) => {
      const x0 = w * Math.sin((-90 + (180 / 14) * c) * rad);
      const x1 = w * Math.sin((-90 + (180 / 14) * (c + 1)) * rad);
      const lit = next() > 0.82;
      return <rect key={`${r}-${c}`} className={lit ? `ia-facet-on ${wait(r + c)}` : undefined} x={round(x0 + 0.6)} y={round(y0 + 0.6)} width={round(Math.max(0.5, x1 - x0 - 1.2))} height={round(Math.max(0.5, y1 - y0 - 1.2))} fill={lit ? '#fff' : pick(next, shades)} />;
    });
  });
  return (
    <Sheet box="0 0 400 260">
      <defs>
        <radialGradient id={`${uid}ball`} cx=".34" cy=".3" r=".85">
          <stop offset="0" stopColor="#fff" stopOpacity=".55" />
          <stop offset=".45" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#12042c" stopOpacity=".78" />
        </radialGradient>
        <clipPath id={`${uid}round`}><circle r={R} /></clipPath>
      </defs>
      <path d="M262 -20V40" stroke="#d9c2ff" strokeWidth="2.4" />
      <g className="ia-near">
        <g transform="translate(262 140)">
          <circle r={R} fill="#1c0a40" />
          <g clipPath={`url(#${uid}round)`}>{tiles}</g>
          <circle r={R} fill={`url(#${uid}ball)`} />
          <path d="M-12 -104H12V-113H-12Z" fill="#e9dcff" />
        </g>
        <Glint x={216} y={88} r={30} className="ia-twinkle w2" />
        <Glint x={320} y={170} r={18} className="ia-twinkle w6" />
        <Glint x={252} y={206} r={13} className="ia-twinkle w4" />
      </g>
    </Sheet>
  );
}

function SpotsBack() {
  const next = scatter(52);
  const colours = ['#ff5fb7', '#7ee7ff', '#c79bff', '#ffd76a', '#ffffff'];
  return (
    <svg viewBox="0 0 400 1600" preserveAspectRatio="xMidYMin slice" aria-hidden="true" focusable="false">
      <g className="ia-far">
        {times(74, (i) => {
          const s = between(next, 3, 11);
          return <ellipse key={i} className={i % 2 ? `ia-spot ${wait(i)}` : undefined} cx={between(next, 0, 400)} cy={round(next() ** 1.4 * 1400)} rx={s} ry={round(s * 0.72)} fill={pick(next, colours)} opacity={round(between(next, 1, 3.4) / 10)} transform={`rotate(-18 200 300)`} />;
        })}
      </g>
    </svg>
  );
}

function DecoFan({ x, y, r, flip }: { x: number; y: number; r: number; flip?: boolean }) {
  return (
    <g transform={`translate(${x} ${y})${flip ? ' scale(1 -1)' : ''}`} fill="none" stroke="#dcb56a">
      {[1, 0.76, 0.52, 0.28].map((s, i) => <path key={i} d={`M${round(-r * s)} 0A${round(r * s)} ${round(r * s)} 0 0 1 ${round(r * s)} 0`} strokeWidth={i === 0 ? 2.2 : 1.1} />)}
      {times(7, (i) => {
        const [x1, y1] = polar(0, 0, r * 0.28, 180 + i * 30);
        const [x2, y2] = polar(0, 0, r, 180 + i * 30);
        return <path key={i} d={`M${x1} ${y1}L${x2} ${y2}`} strokeWidth=".9" />;
      })}
    </g>
  );
}

function CocktailHour({ uid }: ArtProps) {
  return (
    <Sheet box="0 0 400 356">
      <defs>
        <linearGradient id={`${uid}drink`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffc9b0" />
          <stop offset="1" stopColor="#ee6a5b" />
        </linearGradient>
      </defs>
      <g className="ia-far" stroke="#dcb56a">
        {times(37, (i) => {
          const a = 180 + i * 5;
          const [x1, y1] = polar(200, 196, i % 2 ? 128 : 116, a);
          const [x2, y2] = polar(200, 196, i % 2 ? 158 : 182, a);
          return <path key={i} className="ia-draw" pathLength="1" d={`M${x1} ${y1}L${x2} ${y2}`} strokeWidth={i % 2 ? 1.1 : 2.4} />;
        })}
        <path d="M84 196A116 116 0 0 1 316 196" fill="none" strokeWidth="2.4" />
        <path d="M94 196A106 106 0 0 1 306 196" fill="none" strokeWidth="1" />
      </g>
      <DecoFan x={64} y={334} r={58} />
      <DecoFan x={336} y={334} r={58} />
      <DecoFan x={200} y={334} r={78} />
      <path d="M6 334H394M6 340H394" stroke="#dcb56a" strokeWidth="1.6" />
      <g className="ia-nearer">
        <path d="M200 196V306" stroke="#fff6e4" strokeWidth="5" />
        <path d="M200 306C178 308 156 314 150 322H250C244 314 222 308 200 306Z" fill="#fff6e4" />
        <path d="M122 104C126 168 166 198 200 198C234 198 274 168 278 104Z" fill="#fff6e4" opacity=".24" />
        <path d="M127 128C136 172 170 192 200 192C230 192 264 172 273 128Z" fill={`url(#${uid}drink)`} />
        <ellipse className="ia-ripple w2" cx="200" cy="128" rx="73" ry="8" fill="#ffdcc8" />
        <path d="M122 104C126 168 166 198 200 198C234 198 274 168 278 104" fill="none" stroke="#fff6e4" strokeWidth="2.6" />
        <ellipse cx="200" cy="104" rx="78" ry="9" fill="none" stroke="#fff6e4" strokeWidth="2.6" />
        <path d="M150 160L262 76" stroke="#dcb56a" strokeWidth="3.4" strokeLinecap="round" />
        <circle cx="226" cy="103" r="12" fill="#8fae3c" />
        <circle cx="221" cy="107" r="3.6" fill="#c8402f" />
        <circle cx="206" cy="118" r="11" fill="#a8c450" />
        <path d="M142 120C146 146 158 164 172 174" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity=".7" />
        {times(7, (i) => <circle key={i} className={`ia-fizz ${wait(i * 2)}`} cx={164 + i * 12} cy={170 - (i % 3) * 8} r="2" fill="#fff" />)}
        <Glint x={278} y={100} r={16} fill="#fff6e4" className="ia-twinkle w2" />
      </g>
    </Sheet>
  );
}

export const PARTY_ART = {
  'mirror-ball': { Back: SpotsBack, Art: MirrorBall },
  'cocktail-hour': { Art: CocktailHour },
};
