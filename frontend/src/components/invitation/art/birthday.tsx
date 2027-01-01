import { Flame, Sheet, between, pick, polar, round, scatter, times, wait, type ArtProps } from './kit';

const PARTY = ['#ff4f81', '#19b3a6', '#ffffff', '#5b3df5', '#ff8a3d'];

function Bunting() {
  const flag = (x: number, y: number, turn: number, i: number) => (
    <g key={`${x}-${y}`} transform={`translate(${x} ${y}) rotate(${turn})`}>
      <path className={`ia-flag ${wait(i)}`} d="M-17 0H17L0 36Z" fill={PARTY[i % 5]} />
    </g>
  );
  return (
    <Sheet box="0 0 400 104">
      <path d="M-10 10C60 62 140 62 200 22C260 62 340 62 410 10" fill="none" stroke="#2a1a5e" strokeWidth="3" />
      {[[22, 30, 26], [62, 46, 12], [104, 50, -4], [146, 43, -18], [254, 43, 18], [296, 50, 4], [338, 46, -12], [378, 30, -26]].map(([x, y, a], i) => flag(x!, y!, a!, i))}
    </Sheet>
  );
}

function ConfettiBack() {
  const next = scatter(41);
  return (
    <Sheet box="0 0 400 700" slice>
      {times(34, (i) => {
        const side = i % 2 ? between(next, 6, 44) : between(next, 352, 392);
        return (
          <g key={i} transform={`translate(${side} ${between(next, 90, 560)}) rotate(${between(next, 0, 180)})`}>
            {i % 3 ? <rect className={`ia-confetti ${wait(i)}`} width="9" height="5" rx="1" fill={pick(next, PARTY)} /> : <path className={`ia-confetti ${wait(i)}`} d="M0 0C4 -7 8 7 12 0S20 -7 24 0" fill="none" stroke={pick(next, PARTY)} strokeWidth="3" strokeLinecap="round" />}
          </g>
        );
      })}
    </Sheet>
  );
}

function Cake({ uid }: ArtProps) {
  const tier = (x: number, y: number, w: number, h: number, body: string, icing: string, id: string) => {
    const drips = Math.round(w / 21);
    const step = w / drips;
    const edge = times(drips, (i) => `q${round(step / 2)} ${i % 3 === 0 ? 44 : i % 3 === 1 ? 24 : 34} ${round(step)} 0`).join('');
    return (
      <g key={id}>
        <clipPath id={`${uid}${id}`}><rect x={x} y={y} width={w} height={h} rx="9" /></clipPath>
        <rect x={x} y={y} width={w} height={h} rx="9" fill={body} />
        <g clipPath={`url(#${uid}${id})`}>
          <rect x={x + w * 0.72} y={y} width={w * 0.3} height={h} fill="#2a1a5e" opacity=".1" />
          <path d={`M${x} ${y}H${x + w}V${y + 12}H${x}Z`} fill={icing} />
          <path d={`M${x} ${y + 10}${edge}Z`} fill={icing} />
        </g>
      </g>
    );
  };
  const next = scatter(13);
  return (
    <Sheet box="0 0 400 330">
      <g className="ia-far">
        <path d="M-10 334V286C90 262 310 262 410 286V334Z" fill="#ff4f81" />
        {times(18, (i) => <circle key={i} cx={i * 24 - 4} cy={306 + (i % 2) * 14} r="4.4" fill="#ffd84d" opacity=".8" />)}
      </g>
      <g className="ia-near">
        <path d="M74 292H326L312 304H88Z" fill="#fff" />
        <path d="M176 300H224L240 330H160Z" fill="#fff" />
        {tier(92, 206, 216, 86, '#19b3a6', '#ffffff', 'a')}
        {tier(122, 134, 156, 74, '#ffffff', '#ff4f81', 'b')}
        {tier(152, 76, 96, 60, '#5b3df5', '#ffe9f0', 'c')}
        {times(8, (i) => <circle key={i} cx={138 + i * 18} cy="190" r="5" fill={PARTY[(i * 2) % 5] === '#ffffff' ? '#ff8a3d' : PARTY[(i * 2) % 5]} />)}
        {times(22, (i) => <rect key={`s${i}`} x={between(next, 100, 296)} y={between(next, 250, 284)} width="8" height="3" rx="1.5" fill={pick(next, ['#ffd84d', '#fff', '#ff4f81'])} transform={`rotate(${between(next, -40, 40)} 200 265)`} />)}
      </g>
      <g className="ia-nearer">
        {[168, 184, 200, 216, 232].map((x, i) => (
          <g key={x}>
            <rect x={x - 3.4} y={i % 2 ? 44 : 38} width="6.8" height={i % 2 ? 34 : 40} rx="2" fill={['#ff4f81', '#ffffff', '#19b3a6', '#ffffff', '#ff8a3d'][i]} stroke="#2a1a5e" strokeWidth=".8" />
            <Flame x={x} y={i % 2 ? 42 : 36} size={13} className={wait(i * 2)} />
          </g>
        ))}
      </g>
    </Sheet>
  );
}

function Balloon({ x, y, r, fill, shade, tail, i }: { x: number; y: number; r: number; fill: string; shade: string; tail: [number, number]; i: number }) {
  return (
    <g className={`ia-bob ${wait(i * 2)}`}>
      <path d={`M${x} ${round(y + r * 1.22)}Q${round((x + tail[0]) / 2 + (x < 200 ? -12 : 12))} ${round((y + r + tail[1]) / 2)} ${tail[0]} ${tail[1]}`} fill="none" stroke="#1f3b63" strokeWidth="1.3" />
      <path d={`M${x} ${round(y + r * 1.16)}l-5 8h10Z`} fill={shade} />
      <path d={`M${x} ${y - r}C${round(x + r * 1.28)} ${y - r} ${round(x + r * 1.1)} ${round(y + r * 0.72)} ${x} ${round(y + r * 1.18)}C${round(x - r * 1.1)} ${round(y + r * 0.72)} ${round(x - r * 1.28)} ${y - r} ${x} ${y - r}Z`} fill={fill} />
      <path d={`M${round(x + r * 0.66)} ${round(y - r * 0.44)}C${round(x + r * 0.98)} ${round(y + r * 0.2)} ${round(x + r * 0.5)} ${round(y + r * 0.86)} ${x} ${round(y + r * 1.18)}C${round(x + r * 0.28)} ${round(y + r * 0.7)} ${round(x + r * 0.74)} ${round(y + r * 0.3)} ${round(x + r * 0.66)} ${round(y - r * 0.44)}Z`} fill={shade} opacity=".65" />
      <ellipse cx={round(x - r * 0.4)} cy={round(y - r * 0.44)} rx={round(r * 0.16)} ry={round(r * 0.3)} fill="#fff" opacity=".85" transform={`rotate(28 ${round(x - r * 0.4)} ${round(y - r * 0.44)})`} />
    </g>
  );
}

function BalloonLift() {
  const knot: [number, number] = [200, 356];
  const balloons: [number, number, number, string, string][] = [
    [66, 128, 40, '#ffb703', '#e08600'],
    [336, 132, 42, '#8ecf3f', '#5f9f1c'],
    [128, 66, 44, '#ef476f', '#b9234a'],
    [272, 62, 45, '#118ab2', '#0a5f80'],
    [200, 86, 54, '#ff7b54', '#d2512b'],
    [110, 190, 41, '#9b5de5', '#6d33b6'],
    [292, 196, 42, '#f15bb5', '#bb2f85'],
    [200, 196, 46, '#ffd60a', '#dba400'],
  ];
  return (
    <Sheet box="0 0 400 356">
      <g className="ia-near ia-group">{balloons.map(([x, y, r, fill, shade], i) => <Balloon key={i} x={x} y={y} r={r} fill={fill} shade={shade} tail={knot} i={i} />)}</g>
    </Sheet>
  );
}

function SkyBack() {
  const cloud = (x: number, y: number, s: number, i: number) => (
    <g key={i} transform={`translate(${x} ${y}) scale(${s})`}>
      <path className={`ia-drift ${wait(i * 3)}`} d="M0 30C-16 30-18 8 2 10C4 -10 34 -12 38 6C54 -2 68 14 58 22C74 26 66 40 54 38H6C2 38 0 34 0 30Z" fill="#fff" opacity=".85" />
    </g>
  );
  return (
    <Sheet box="0 0 400 700" slice>
      {[[-14, 250, 1.3], [318, 300, 1.2], [300, 20, 0.9], [-10, 24, 0.8], [330, 520, 1], [-24, 600, 1.1]].map(([x, y, s], i) => cloud(x!, y!, s!, i))}
      {times(3, (i) => {
        const [x, y] = polar(50 + i * 140, 420, 14, i * 90);
        return <path key={`b${i}`} d={`M${x} ${y}q5 -6 9 0q5 -6 9 0`} fill="none" stroke="#1f3b63" strokeWidth="1.6" strokeLinecap="round" opacity=".5" />;
      })}
    </Sheet>
  );
}

export const BIRTHDAY_ART = {
  'make-a-wish': { Back: ConfettiBack, Art: Bunting, Foot: Cake },
  'balloon-lift': { Back: SkyBack, Art: BalloonLift },
};
