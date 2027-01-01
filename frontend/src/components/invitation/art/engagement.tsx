import { Glint, Sheet, between, pick, polar, round, scatter, times, wait, type ArtProps } from './kit';

function Diamond() {
  // A brilliant seen from the side: table, crown and pavilion, each facet with its own light.
  const facets: [string, string][] = [
    ['-26,-30 26,-30 16,-12 -16,-12', '#ffffff'],
    ['-26,-30 -48,-8 -16,-12', '#cfe4ff'],
    ['26,-30 48,-8 16,-12', '#e9dcff'],
    ['-48,-8 -16,-12 -22,-4', '#9fc3f2'],
    ['48,-8 16,-12 22,-4', '#b8a7ee'],
    ['-16,-12 16,-12 22,-4 -22,-4', '#e4efff'],
    ['-48,-8 -22,-4 0,46', '#bcd6f8'],
    ['-22,-4 0,-4 0,46', '#f4f8ff'],
    ['0,-4 22,-4 0,46', '#cdbcf5'],
    ['22,-4 48,-8 0,46', '#8fb0ea'],
  ];
  return (
    <g strokeLinejoin="round" stroke="#fff" strokeWidth=".8">
      {facets.map(([points, fill]) => (
        <polygon key={points} points={points} fill={fill} />
      ))}
      {[1, 4, 7, 9].map((i) => (
        <polygon key={`light${i}`} className={`ia-facet ${wait(i)}`} points={facets[i]![0]} fill="#fff" stroke="none" />
      ))}
    </g>
  );
}

function TheRing({ uid }: ArtProps) {
  const next = scatter(3);
  const beams = ['#ff9cc4', '#ffd27a', '#8fe3cd', '#93b4ff', '#c39bff'];
  return (
    <Sheet box="0 0 400 420">
      <defs>
        <linearGradient id={`${uid}gold`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fbe6ad" />
          <stop offset=".3" stopColor="#d39f45" />
          <stop offset=".5" stopColor="#fff3cf" />
          <stop offset=".72" stopColor="#b47b28" />
          <stop offset="1" stopColor="#f3d489" />
        </linearGradient>
        {beams.map((c, i) => (
          <radialGradient key={c} id={`${uid}beam${i}`} gradientUnits="userSpaceOnUse" cx="200" cy="92" r="330">
            <stop offset="0" stopColor={c} stopOpacity=".75" />
            <stop offset=".9" stopColor={c} stopOpacity="0" />
          </radialGradient>
        ))}
      </defs>
      <g className="ia-far ia-group">
        <g className="ia-beams">
          {times(14, (i) => {
            const [x1, y1] = polar(200, 92, 330, i * 25.7 + 4);
            const [x2, y2] = polar(200, 92, 330, i * 25.7 + between(next, 9, 17));
            return <polygon key={i} points={`200,92 ${x1},${y1} ${x2},${y2}`} fill={`url(#${uid}beam${i % 5})`} />;
          })}
        </g>
      </g>
      <g className="ia-near">
        <circle cx="200" cy="255" r="146" fill="none" stroke="#2b2150" strokeOpacity=".16" strokeWidth="20" transform="translate(7 11)" />
        <circle cx="200" cy="255" r="146" fill="none" stroke={`url(#${uid}gold)`} strokeWidth="19" />
        <circle cx="200" cy="255" r="153" fill="none" stroke="#fff6da" strokeWidth="1.6" opacity=".9" />
        <circle cx="200" cy="255" r="138" fill="none" stroke="#8a5a17" strokeWidth="1.2" opacity=".5" />
        {[-52, -44, -36, -28, 28, 36, 44, 52].map((a) => {
          const [x, y] = polar(200, 255, 146, a - 90);
          return (
            <g key={a} transform={`translate(${x} ${y})`}>
              <circle r="7" fill="#e9f1ff" stroke="#fff" strokeWidth="1.4" />
              <path d="M-4 -1L0 -5L4 -1L0 5Z" fill="#b9cdf6" />
            </g>
          );
        })}
      </g>
      <g className="ia-nearer">
        <path d="M178 118C182 104 184 96 176 78M222 118C218 104 216 96 224 78M200 122V104" fill="none" stroke={`url(#${uid}gold)`} strokeWidth="7" strokeLinecap="round" />
        <g transform="translate(200 72) scale(1.22)">
          <Diamond />
        </g>
        <path d="M146 62l7 5M254 62l-7 5" stroke={`url(#${uid}gold)`} strokeWidth="6" strokeLinecap="round" />
        <Glint x={172} y={38} r={17} className="ia-twinkle w1" />
        <Glint x={246} y={84} r={11} className="ia-twinkle w5" />
      </g>
      {times(9, (i) => {
        const [x, y] = polar(200, 255, between(next, 158, 186), between(next, 0, 360));
        return <Glint key={i} x={x} y={y} r={between(next, 3, 7)} fill="#c79a45" className={`ia-twinkle ${wait(i * 2 + 1)}`} />;
      })}
    </Sheet>
  );
}

function Flute({ uid, turn, side }: { uid: string; turn: number; side: string }) {
  const bowl = 'M-25 -150C-29 -82 -20 -30 0 -18C20 -30 29 -82 25 -150Z';
  return (
    <g transform={`rotate(${turn})`}>
      <clipPath id={`${uid}${side}`}><path d={bowl} /></clipPath>
      <path d="M0 -20V78" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
      <path d="M1.5 -16V76" stroke="#d98b93" strokeWidth="1.4" />
      <ellipse cy="80" rx="31" ry="6.5" fill="#fff" opacity=".92" />
      <path d={bowl} fill="#fff" opacity=".5" />
      <g clipPath={`url(#${uid}${side})`}>
        <path d="M-60 -116L60 -126V0H-60Z" fill={`url(#${uid}wine)`} transform={`rotate(${-turn} 0 -120)`} />
        {times(9, (i) => (
          <circle key={i} className={`ia-fizz ${wait(i * 2)}`} cx={-12 + ((i * 7) % 25)} cy={-36 - (i % 3) * 5} r={1.3 + (i % 3) * 0.7} fill="#fff" />
        ))}
      </g>
      <path d="M-18 -142C-21 -92 -16 -56 -8 -38" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity=".9" />
      <path d={bowl} fill="none" stroke="#fff" strokeWidth="2" />
      <ellipse cy="-150" rx="25" ry="5" fill="none" stroke="#fff" strokeWidth="2" />
    </g>
  );
}

function FirstToast({ uid }: ArtProps) {
  return (
    <Sheet box="0 0 400 330">
      <defs>
        <linearGradient id={`${uid}wine`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffe79a" />
          <stop offset="1" stopColor="#f0a53c" />
        </linearGradient>
      </defs>
      <g className="ia-far">
        <path d="M-20 330C60 250 150 300 210 276C290 246 350 268 430 236V340H-20Z" fill="#e8527a" opacity=".38" />
        <path d="M-20 340C80 292 180 330 260 306C320 288 380 300 430 286V350H-20Z" fill="#b01f52" opacity=".55" />
      </g>
      <g className="ia-near ia-group">
        <g transform="translate(130 222)"><g className="ia-clink-l"><Flute uid={uid} turn={20} side="l" /></g></g>
        <g transform="translate(274 222)"><g className="ia-clink-r"><Flute uid={uid} turn={-20} side="r" /></g></g>
      </g>
      <g className="ia-nearer">
        {times(11, (i) => {
          const [x1, y1] = polar(202, 74, 26, i * 32.7);
          const [x2, y2] = polar(202, 74, i % 2 ? 50 : 40, i * 32.7);
          return <path key={i} className="ia-clink-spark" d={`M${x1} ${y1}L${x2} ${y2}`} stroke={i % 2 ? '#8b1740' : '#f0a53c'} strokeWidth="3.4" strokeLinecap="round" />;
        })}
      </g>
    </Sheet>
  );
}

function ToastBack() {
  const next = scatter(17);
  return (
    <Sheet box="0 0 400 700" slice>
      <circle cx="352" cy="92" r="150" fill="#ffc2a8" opacity=".75" />
      {times(18, (i) => (
        <circle key={i} className={`ia-rise ${wait(i)}`} cx={between(next, 300, 392)} cy={between(next, 300, 690)} r={between(next, 2, 9)} fill={pick(next, ['#fff', '#fff', '#ffe3a1'])} opacity={round(between(next, 4, 8) / 10)} />
      ))}
    </Sheet>
  );
}

export const ENGAGEMENT_ART = {
  'the-ring': { Art: TheRing },
  'first-toast': { Back: ToastBack, Foot: FirstToast },
};
