import { Leaf, Sheet, between, pick, scatter, times, wait, type ArtProps } from './kit';

function Lantern({ uid, x, y, s, i }: { uid: string; x: number; y: number; s: number; i: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <g className={`ia-float ${wait(i * 2)}`}>
        <circle r="74" fill={`url(#${uid}halo)`} />
        <path d="M-25 -33C-12 -40 12 -40 25 -33C31 -10 30 14 21 34H-21C-30 14 -31 -10 -25 -33Z" fill={`url(#${uid}paper)`} />
        <path d="M-12 -37C-16 -12 -15 14 -10 34M12 -37C16 -12 15 14 10 34" fill="none" stroke="#c4531f" strokeWidth="1" opacity=".5" />
        <ellipse cy="34" rx="21" ry="4.6" fill="#7d2c12" />
        <ellipse className={`ia-flicker ${wait(i)}`} cy="31" rx="7" ry="9" fill="#fffbe3" />
      </g>
    </g>
  );
}

function LanternDefs({ uid }: { uid: string }) {
  return (
    <defs>
      <radialGradient id={`${uid}halo`}>
        <stop offset=".2" stopColor="#ffc46b" stopOpacity=".55" />
        <stop offset="1" stopColor="#ffc46b" stopOpacity="0" />
      </radialGradient>
      <linearGradient id={`${uid}paper`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#e9793a" />
        <stop offset=".6" stopColor="#ffb54d" />
        <stop offset="1" stopColor="#fff0b0" />
      </linearGradient>
    </defs>
  );
}

function PaperLanterns({ uid }: ArtProps) {
  const lanterns: [number, number, number][] = [[46, 168, 0.5], [352, 176, 0.46], [136, 196, 0.38], [272, 30, 0.44], [30, 38, 0.36], [108, 92, 0.92], [300, 110, 1.02], [204, 138, 1.3], [196, 24, 0.5]];
  return (
    <Sheet box="0 0 400 236">
      <LanternDefs uid={uid} />
      {lanterns.map(([x, y, s], i) => (
        <g key={i} className={s > 0.9 ? 'ia-nearer' : 'ia-far'}><Lantern uid={uid} x={x} y={y} s={s} i={i} /></g>
      ))}
    </Sheet>
  );
}

function Waterside({ uid }: ArtProps) {
  const next = scatter(6);
  const person = (x: number, s: number, up: boolean, i: number) => (
    <g key={i} transform={`translate(${x} 128) scale(${s})`} fill="#0a2430" stroke="#0a2430" strokeLinecap="round">
      <circle cy="-62" r="7.5" stroke="none" />
      <path d="M-11 -50C-5 -55 5 -55 11 -50L10 -22L14 0H-14L-10 -22Z" stroke="none" />
      {up ? <path d="M-9 -47L-16 -74M9 -47L16 -74" strokeWidth="5" fill="none" /> : <path d="M-9 -47L-14 -26M9 -47L18 -34" strokeWidth="5" fill="none" />}
    </g>
  );
  return (
    <Sheet box="0 0 400 176">
      <LanternDefs uid={uid} />
      <path d="M-4 122C80 108 150 120 220 114C290 108 350 122 404 112V180H-4Z" fill="#0f3a49" />
      {person(64, 0.86, true, 0)}
      {person(96, 0.62, true, 1)}
      {person(190, 1, true, 2)}
      {person(226, 0.94, false, 3)}
      {person(318, 0.9, true, 4)}
      <Lantern uid={uid} x={190} y={36} s={0.62} i={3} />
      <Lantern uid={uid} x={64} y={46} s={0.5} i={5} />
      <path d="M-4 134C90 126 180 132 260 128C330 126 370 132 404 128V180H-4Z" fill="#0a2430" />
      {times(12, (i) => (
        <path key={i} className={`ia-ripple ${wait(i)}`} d={`M${between(next, 10, 300)} ${142 + i * 2.6}h${between(next, 24, 80)}`} stroke="#ffb54d" strokeWidth="1.6" strokeLinecap="round" opacity=".55" />
      ))}
    </Sheet>
  );
}

function WrappingPaper() {
  const next = scatter(61);
  return (
    <svg viewBox="0 0 400 1800" preserveAspectRatio="xMidYMin slice" aria-hidden="true" focusable="false">
      {times(150, (i) => {
        const x = (i % 5) * 92 + (Math.floor(i / 5) % 2 ? 46 : 0) - 8;
        const y = Math.floor(i / 5) * 60 + 24;
        const turn = between(next, 0, 360);
        return (
          <g key={i} transform={`translate(${x} ${y}) rotate(${turn})`}>
            <path d="M0 22V-16" stroke="#5d8a3f" strokeWidth="1.6" />
            {[-1, 1].map((side) => times(3, (k) => <Leaf key={`${side}${k}`} x={0} y={14 - k * 12} length={15 - k * 2} turn={side * 52} fill={pick(next, ['#8ab865', '#6c9f4a'])} />))}
            <circle cy="-20" r="4.6" fill="#f26b5e" />
          </g>
        );
      })}
      <rect x="180" width="40" height="1800" fill="#2541a8" />
      <path d="M186 0V1800M214 0V1800" stroke="#5f7be0" strokeWidth="1.6" />
    </svg>
  );
}

function Bow() {
  return (
    <Sheet box="0 0 400 172">
      <rect x="-2" y="92" width="404" height="40" fill="#2541a8" />
      <path d="M-2 98H402M-2 126H402" stroke="#5f7be0" strokeWidth="1.6" />
      <g className="ia-near">
        <path d="M196 116C170 138 150 150 128 184L150 178L160 198C176 166 196 142 206 120ZM204 116C230 138 250 150 272 184L250 178L240 198C224 166 204 142 194 120Z" fill="#1c3288" />
      </g>
      <g className="ia-nearer">
        <g className="ia-bow">
          <path d="M200 112C168 60 104 26 78 52C56 76 92 130 200 112Z" fill="#3455cf" />
          <path d="M200 112C232 60 296 26 322 52C344 76 308 130 200 112Z" fill="#3455cf" />
          <path d="M200 112C170 92 128 70 108 78C96 86 126 116 200 112Z" fill="#1c3288" />
          <path d="M200 112C230 92 272 70 292 78C304 86 274 116 200 112Z" fill="#1c3288" />
          <path d="M92 56C112 40 152 66 184 98M308 56C288 40 248 66 216 98" fill="none" stroke="#8ea4f0" strokeWidth="3" strokeLinecap="round" opacity=".8" />
          <rect x="180" y="92" width="40" height="42" rx="12" fill="#2f4dc0" />
          <path d="M188 98C186 108 186 120 189 128M211 98C213 108 213 120 210 128" fill="none" stroke="#1c3288" strokeWidth="2" strokeLinecap="round" />
        </g>
      </g>
    </Sheet>
  );
}

export const OCCASION_ART = {
  'paper-lanterns': { Art: PaperLanterns, Foot: Waterside },
  'silk-ribbon': { Back: WrappingPaper, Art: Bow },
};
