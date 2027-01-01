import { Glint, Sheet, between, pick, polar, round, scatter, times, wait, type ArtProps } from './kit';

const NAVY = '#16264f';
const GOLD = '#f5a81c';

function Cap({ x, y, size, turn, i, tone = NAVY }: { x: number; y: number; size: number; turn: number; i: number; tone?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      <g className={`ia-toss ${wait(i * 2)}`}>
        <g transform={`rotate(${turn})`}>
          <path d="M-20 4C-21 21 -12 25 0 25C12 25 21 21 20 4L0 14Z" fill="#0d1836" />
          <path d="M-42 0L0 -17L42 0L0 17Z" fill={tone} />
          <path d="M-42 0L0 17V20L-42 3ZM42 0L0 17V20L42 3Z" fill="#0d1836" />
          <circle r="2.8" fill={GOLD} />
          <path d="M0 0C14 2 26 4 31 8C34 14 33 22 34 28" fill="none" stroke={GOLD} strokeWidth="2.2" strokeLinecap="round" />
          <path d="M30 27H38L40 44H28Z" fill={GOLD} />
        </g>
      </g>
    </g>
  );
}

/** A graduate from behind, arms in the air. */
function Graduate({ x, skin, hair, tall, style }: { x: number; skin: string; hair: string; tall: number; style: 0 | 1 | 2 }) {
  return (
    <g transform={`translate(${x} ${392 - tall})`}>
      <path d="M-22 36C-34 14 -38 -10 -36 -30M22 36C34 14 38 -10 36 -30" fill="none" stroke={NAVY} strokeWidth="17" strokeLinecap="round" />
      <path d="M-36 -32C-37 -44 -35 -52 -33 -58M36 -32C37 -44 35 -52 33 -58" fill="none" stroke={skin} strokeWidth="8.5" strokeLinecap="round" />
      <path d="M-30 40C-20 28 20 28 30 40L44 190H-44Z" fill={NAVY} />
      <path d="M-15 32C-12 62 12 62 15 32L21 34C18 78 -18 78 -21 34Z" fill={GOLD} />
      <path d="M-15 32C-12 56 12 56 15 32Z" fill="#fff" opacity=".9" />
      <rect x="-6" y="16" width="12" height="20" fill={skin} />
      <ellipse cy="6" rx="14.5" ry="17" fill={hair} />
      {style === 0 && <path d="M-16 4C-20 26 -18 44 -12 54C-4 60 6 60 12 54C18 44 20 26 16 4Z" fill={hair} />}
      {style === 1 && <circle cy="-15" r="9" fill={hair} />}
      {style === 2 && <circle cy="2" r="20" fill={hair} />}
    </g>
  );
}

function CapsInTheAir() {
  const next = scatter(9);
  return (
    <Sheet box="0 0 400 400">
      <g className="ia-far">
        {times(18, (i) => {
          const [x1, y1] = polar(200, 420, 480, -170 + i * 9);
          const [x2, y2] = polar(200, 420, 480, -165.5 + i * 9);
          return <path key={i} d={`M200 420L${x1} ${y1}L${x2} ${y2}Z`} fill="#fff" opacity=".42" />;
        })}
        <Cap x={60} y={130} size={0.5} turn={24} i={0} tone="#3a5290" />
        <Cap x={148} y={44} size={0.46} turn={-18} i={1} tone="#3a5290" />
        <Cap x={330} y={60} size={0.5} turn={14} i={2} tone="#3a5290" />
      </g>
      <g className="ia-near">
        <Cap x={92} y={72} size={0.86} turn={-26} i={3} />
        <Cap x={232} y={56} size={1.06} turn={12} i={4} />
        <Cap x={330} y={138} size={0.92} turn={32} i={5} />
        <Cap x={170} y={150} size={0.72} turn={-8} i={6} />
      </g>
      {times(20, (i) => (
        <g key={i} transform={`translate(${between(next, 14, 386)} ${between(next, 20, 240)}) rotate(${between(next, 0, 180)})`}>
          <rect className={`ia-confetti ${wait(i)}`} width="8" height="4" rx="1" fill={pick(next, [GOLD, '#ffffff', '#ee6352', '#16a085'])} />
        </g>
      ))}
      <g className="ia-nearer">
        <Graduate x={52} skin="#8a5439" hair="#1d1418" tall={100} style={2} />
        <Graduate x={200} skin="#6f4330" hair="#1d1418" tall={118} style={1} />
        <Graduate x={348} skin="#a86d4b" hair="#3a2018" tall={104} style={0} />
        <Graduate x={126} skin="#a86d4b" hair="#2a1a1c" tall={86} style={0} />
        <Graduate x={274} skin="#8a5439" hair="#1d1418" tall={84} style={2} />
      </g>
      <path d="M-2 384H402V402H-2Z" fill={NAVY} />
      <path d="M-2 384H402" stroke={GOLD} strokeWidth="3" />
    </Sheet>
  );
}

function Rosette({ uid }: ArtProps) {
  return (
    <Sheet box="0 0 400 236">
      <defs>
        <radialGradient id={`${uid}paper`}>
          <stop offset=".6" stopColor="#f3f7ee" />
          <stop offset="1" stopColor="#f3f7ee" stopOpacity="0" />
        </radialGradient>
      </defs>
      {/* Engine-turned lines, as on a banknote or a diploma */}
      <g transform="translate(200 126)" fill="none" stroke="#1f5a43">
        <g className="ia-slowspin">
          {times(36, (i) => <ellipse key={i} rx="104" ry="38" strokeWidth=".55" transform={`rotate(${i * 5})`} />)}
        </g>
        <g className="ia-slowspin ia-back">
          {times(24, (i) => <ellipse key={i} rx="70" ry="52" strokeWidth=".5" stroke="#b8862f" transform={`rotate(${i * 7.5})`} />)}
        </g>
      </g>
      <circle cx="200" cy="126" r="66" fill={`url(#${uid}paper)`} />
      <g className="ia-near">
        {[-1, 1].map((side) => (
          <g key={side} transform={`translate(200 126) scale(${side} 1)`} fill="#1f5a43">
            <path d="M0 62C40 58 60 30 56 -14" fill="none" stroke="#1f5a43" strokeWidth="2" />
            {times(7, (i) => {
              const [x, y] = polar(0, 2, 58, 76 - i * 15);
              return (
                <g key={i} transform={`translate(${x} ${y}) rotate(${round(168 - i * 15)})`}>
                  <path d="M0 0C5 -6 5 -13 0 -19C-5 -13 -5 -6 0 0Z" transform="rotate(38)" />
                  <path d="M0 0C5 -6 5 -13 0 -19C-5 -13 -5 -6 0 0Z" transform="rotate(-38)" />
                </g>
              );
            })}
          </g>
        ))}
        <g transform="translate(200 120) scale(.84)">
          <path d="M-20 4C-21 21 -12 25 0 25C12 25 21 21 20 4L0 14Z" fill="#123a2b" />
          <path d="M-42 0L0 -17L42 0L0 17Z" fill="#1f5a43" />
          <path d="M0 0C14 2 26 4 31 8C34 14 33 20 34 24" fill="none" stroke="#b8862f" strokeWidth="2.4" />
          <path d="M30 23H38L40 38H28Z" fill="#b8862f" />
        </g>
      </g>
    </Sheet>
  );
}

function Seal({ uid }: ArtProps) {
  const teeth = times(40, (i) => polar(200, 62, i % 2 ? 46 : 52, i * 9).join(' ')).join('L');
  return (
    <Sheet box="0 0 400 150">
      <defs>
        <radialGradient id={`${uid}wax`} cx=".36" cy=".3">
          <stop offset="0" stopColor="#e0604f" />
          <stop offset=".6" stopColor="#b02a2a" />
          <stop offset="1" stopColor="#7c1519" />
        </radialGradient>
      </defs>
      <path d="M180 82L160 148L178 138L190 150L204 92ZM220 82L240 148L222 138L210 150L196 92Z" fill="#8f1c20" />
      <path d={`M${teeth}Z`} fill={`url(#${uid}wax)`} />
      <circle cx="200" cy="62" r="37" fill="none" stroke="#f3b3a4" strokeWidth="1.4" opacity=".8" />
      <circle cx="200" cy="62" r="32" fill="none" stroke="#5f0d12" strokeWidth="1" opacity=".6" />
      <path d="M200 38L206.5 54.5L224 55.6L210.4 66.8L215 84L200 74.4L185 84L189.6 66.8L176 55.6L193.5 54.5Z" fill="#f6c9bb" opacity=".9" />
      <Glint x={178} y={38} r={9} className="ia-twinkle w3" />
    </Sheet>
  );
}

export const GRADUATION_ART = {
  'caps-in-the-air': { Art: CapsInTheAir },
  'laurel-seal': { Art: Rosette, Foot: Seal },
};
