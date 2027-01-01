import { Glint, Leaf, Rose, Sheet, between, initialsOf, pick, polar, round, scatter, times, wait, type ArtProps } from './kit';

const BLUSH = ['#f3c9cc', '#e9aeb5', '#b56472'] as const;
const WINE = ['#a64457', '#8c2f45', '#5b1729'] as const;
const IVORY = ['#fffaf2', '#f6e7d8', '#c9a58c'] as const;
const GREENS = ['#7e9a83', '#5f8069', '#9db59c', '#476650'] as const;

/** Where the arch runs: up the left post, over the top and down the right post. */
function archPoint(t: number): [number, number, number] {
  const post = 205;
  const r = 138;
  const total = post * 2 + Math.PI * r;
  const d = t * total;
  if (d < post) return [62, 428 - d, -90];
  if (d > total - post) return [338, 428 - (total - d), 90];
  const a = 180 + ((d - post) / (Math.PI * r)) * 180;
  const [x, y] = polar(200, 223, r, a);
  return [x, y, a + 90];
}

/** Two people seen close, foreheads together. No faces: hair, posture and clothes say who they are. */
export function BrideAndGroom({ uid }: { uid: string }) {
  return (
    <g>
      <defs>
        <linearGradient id={`${uid}gown`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#e6dcd8" />
        </linearGradient>
        <linearGradient id={`${uid}veil`} x1="1" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity=".95" />
          <stop offset="1" stopColor="#ffffff" stopOpacity=".28" />
        </linearGradient>
        <linearGradient id={`${uid}suit`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3b3350" />
          <stop offset="1" stopColor="#231d33" />
        </linearGradient>
      </defs>

      {/* Groom, on the right */}
      <path d="M212 318L208 424H226L231 346L238 424H257L254 312Z" fill="#2a2440" />
      <path d="M205 424h22v6h-27c0-4 2-5 5-6Zm33 0h21c4 1 6 3 6 6h-27Z" fill="#15111f" />
      <path d="M216 237C232 231 250 238 256 252C263 276 262 306 258 334C240 340 220 339 207 333C208 300 206 262 216 237Z" fill={`url(#${uid}suit)`} />
      <path d="M215 238L223 234L229 262L219 284Z" fill="#fff" />
      <path d="M219 240l5 1-1 6 2 22-5 9-3-10 3-22Z" fill="#8c2f45" />
      <path d="M226 235C232 250 229 274 219 292L214 262" fill="none" stroke="#4d4468" strokeWidth="2" />
      <circle cx="238" cy="261" r="3.6" fill="#e9aeb5" />
      <path d="M216 226h14v12c-4 5-10 6-14 2Z" fill="#7a4a33" />
      <ellipse cx="219" cy="213" rx="12.5" ry="16" fill="#8a5439" transform="rotate(-10 219 213)" />
      <path d="M208 203C209 192 224 188 233 195C241 202 238 217 233 225C231 217 230 210 226 206C219 207 212 206 208 203Z" fill="#1d1418" />

      {/* Bride, on the left */}
      <g className="ia-veil">
        <path d="M168 215C146 232 133 290 112 344C98 380 84 408 62 428C104 434 140 430 158 424C164 360 172 280 180 232Z" fill={`url(#${uid}veil)`} />
        <path d="M166 222C148 262 138 330 96 424M171 228C160 280 152 350 134 428" fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth=".8" />
      </g>
      <path d="M172 296C160 330 138 388 118 426C150 434 196 434 216 427C212 388 201 330 192 294Z" fill={`url(#${uid}gown)`} />
      <path d="M176 300C168 340 158 390 148 429M184 300C184 345 184 390 182 431M190 300C198 340 205 390 207 428" fill="none" stroke="#cdbfc0" strokeWidth=".9" opacity=".8" />
      {/* The woven border of a habesha kemis, along the hem */}
      <path d="M121 420C152 428 194 428 215 421" fill="none" stroke="#b88a3a" strokeWidth="5" />
      <path d="M121 420C152 428 194 428 215 421" fill="none" stroke="#8c2f45" strokeWidth="2" strokeDasharray="3 4" />
      <path d="M170 250C178 243 190 244 196 252C198 268 195 284 193 298C186 302 176 302 171 298C168 282 167 264 170 250Z" fill="#fff" />
      <path d="M171 292C178 297 188 297 194 292L193 299C187 303 176 303 171 299Z" fill="#b88a3a" />
      <path d="M179 228h12v18c-4 4-9 4-12 0Z" fill="#8a5439" />
      <ellipse cx="189" cy="221" rx="11" ry="14.5" fill="#9a6044" transform="rotate(12 189 221)" />
      <path d="M197 211C190 203 176 204 171 214C165 212 158 218 160 226C162 234 172 236 177 231C179 223 186 214 197 211Z" fill="#2a1a1c" />
      {times(4, (i) => (
        <circle key={i} cx={166 + i * 5.5} cy={round(213 - i * 2.4)} r="2.3" fill={i % 2 ? '#f6e7d8' : '#e9aeb5'} />
      ))}

      {/* Arms and the bouquet between them */}
      <path d="M176 254C174 276 186 290 203 293" fill="none" stroke="#9a6044" strokeWidth="6.5" strokeLinecap="round" />
      <path d="M246 252C252 280 234 297 208 295" fill="none" stroke="#2f2843" strokeWidth="11" strokeLinecap="round" />
      <path d="M213 296l-7 -1" stroke="#fff" strokeWidth="9" />
      <circle cx="203" cy="294" r="5" fill="#8a5439" />
      <g>
        {times(7, (i) => (
          <Leaf key={i} x={201} y={300} length={19} turn={-130 + i * 44} fill={GREENS[i % 4]!} />
        ))}
        <Rose x={194} y={298} r={9} tone={WINE} />
        <Rose x={208} y={302} r={9} tone={BLUSH} />
        <Rose x={200} y={311} r={8} tone={IVORY} />
        <Rose x={202} y={292} r={7} tone={IVORY} />
      </g>
    </g>
  );
}

function GardenArch({ uid }: ArtProps) {
  const next = scatter(7);
  const leaves = times(118, (i) => {
    const [x, y, a] = archPoint(i / 117);
    const out = (i % 2 ? 90 : -90) + between(next, -50, 50);
    return <Leaf key={i} x={round(x + between(next, -5, 5))} y={round(y + between(next, -5, 5))} length={between(next, 17, 32)} turn={a + out} fill={pick(next, GREENS)} />;
  });
  const roses = times(52, (i) => {
    const t = i / 51;
    const [x, y] = archPoint(t);
    const crown = 1 - Math.abs(t - 0.5) * 2; // fuller towards the top
    const spread = 6 + crown * 13;
    return (
      <Rose
        key={i}
        x={round(x + between(next, -spread, spread))}
        y={round(y + between(next, -spread, spread))}
        r={round(between(next, 7, 10) + crown * 7)}
        tone={pick(next, [BLUSH, BLUSH, IVORY, WINE])}
      />
    );
  });
  const petals = times(9, (i) => {
    const x = between(next, 90, 310);
    return (
      <g key={i} transform={`translate(${x} ${between(next, 110, 200)})`}>
        <path className={`ia-petal ${wait(i)}`} d="M0 0C4 -4 9 -3 9 1C7 6 2 6 0 0Z" fill={pick(next, ['#e9aeb5', '#f3c9cc', '#a64457'])} />
      </g>
    );
  });
  return (
    <Sheet box="0 40 400 400">
      <defs>
        <radialGradient id={`${uid}sun`}>
          <stop offset="0" stopColor="#fff8e6" />
          <stop offset="1" stopColor="#fff8e6" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="200" cy="250" r="170" fill={`url(#${uid}sun)`} />
      <g className="ia-near">
        <path d="M30 432C100 420 300 420 372 432C300 442 100 442 30 432Z" fill="#9db59c" opacity=".55" />
        <BrideAndGroom uid={uid} />
      </g>
      <g className="ia-nearer">
        {leaves}
        {roses}
      </g>
      {petals}
    </Sheet>
  );
}

function Waltz() {
  // He turns her under his arm: two clear figures with the moon between them.
  return (
    <g className="ia-waltz" strokeLinecap="round" strokeLinejoin="round">
      <path d="M151 205C130 224 120 250 92 266C122 268 148 252 160 232Z" opacity=".5" />
      <path d="M104 337C130 320 150 292 159 264H174C183 292 202 320 228 334C200 350 132 351 104 337Z" />
      <path d="M157 233C154 245 157 258 159 268H174C177 256 179 244 175 233C170 229 162 229 157 233Z" />
      <path d="M163 221h7v13h-7Z" />
      <ellipse cx="167" cy="214" rx="9" ry="12" transform="rotate(8 167 214)" />
      <circle cx="157" cy="206" r="6.5" />
      <path d="M174 237C186 226 193 206 198 181M159 238C146 254 134 254 121 243" fill="none" stroke="currentColor" strokeWidth="5.5" />
      <path d="M230 217C226 240 232 264 231 288H266C264 264 268 240 261 218C252 211 239 211 230 217Z" />
      <path d="M232 284L228 344H242L249 300L259 344H274L263 284Z" />
      <path d="M224 341h19v6h-23c0-3 2-5 4-6ZM258 341h18c3 1 5 3 5 6h-23Z" />
      <path d="M241 206h9v10h-9Z" />
      <ellipse cx="244" cy="196" rx="10" ry="13" transform="rotate(-6 244 196)" />
      <path d="M233 223C219 214 206 200 199 181M259 223C276 240 274 256 260 265" fill="none" stroke="currentColor" strokeWidth="8" />
    </g>
  );
}

function NightSky() {
  const next = scatter(11);
  return (
    <Sheet box="0 0 400 420">
      {times(64, (i) => (
        <circle key={i} cx={between(next, 0, 400)} cy={between(next, 0, 400)} r={between(next, 0.4, 1.5)} fill="#fff" className={i % 4 ? undefined : `ia-twinkle ${wait(i)}`} opacity={i % 3 ? 0.5 : 0.9} />
      ))}
    </Sheet>
  );
}

function MoonlitLake({ uid }: ArtProps) {
  const next = scatter(5);
  return (
    <Sheet box="0 0 400 430">
      <defs>
        <radialGradient id={`${uid}moon`} cx=".42" cy=".38">
          <stop offset="0" stopColor="#fffdf2" />
          <stop offset=".8" stopColor="#f6e9c8" />
          <stop offset="1" stopColor="#e6d2a4" />
        </radialGradient>
        <radialGradient id={`${uid}glow`}>
          <stop offset=".45" stopColor="#fdf3d0" stopOpacity=".5" />
          <stop offset="1" stopColor="#fdf3d0" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${uid}lake`} gradientUnits="userSpaceOnUse" x1="0" y1="342" x2="0" y2="700">
          <stop offset="0" stopColor="#4a5aa6" />
          <stop offset=".12" stopColor="#1d2760" />
          <stop offset="1" stopColor="#0b112d" />
        </linearGradient>
      </defs>
      <g className="ia-far">
        <circle cx="200" cy="200" r="200" fill={`url(#${uid}glow)`} />
        <circle cx="200" cy="200" r="128" fill={`url(#${uid}moon)`} />
        <g fill="#e3cf9f" opacity=".45">
          <circle cx="150" cy="150" r="17" />
          <circle cx="252" cy="128" r="11" />
          <circle cx="268" cy="236" r="22" />
          <circle cx="136" cy="238" r="9" />
        </g>
      </g>
      {/* Deep enough to stay under the words, however many there are. */}
      <rect x="-2" y="342" width="404" height="2400" fill={`url(#${uid}lake)`} />
      <path d="M-10 346C40 318 92 330 120 340C92 352 20 352 -10 350ZM410 342C372 312 326 326 292 340C330 352 392 352 410 350Z" fill="#131a42" />
      <g fill="#131a42">
        {times(9, (i) => (
          <path key={i} d={`M${i * 13 - 4} 344L${i * 13 + 3} ${round(300 - (i % 4) * 11)}L${i * 13 + 10} 344ZM${296 + i * 13} 342L${303 + i * 13} ${round(296 - ((i * 3) % 5) * 9)}L${310 + i * 13} 342Z`} />
        ))}
      </g>
      <g fill="#0b102b" color="#0b102b">
        <path d="M84 344C140 336 260 336 316 344C262 354 138 354 84 344Z" />
        <Waltz />
      </g>
      <g stroke="#fdf3d0" strokeLinecap="round">
        {times(13, (i) => {
          const w = between(next, 16, 96 - i * 4);
          const x = 200 + between(next, -14, 14);
          return <path key={i} className={`ia-ripple ${wait(i)}`} d={`M${round(x - w / 2)} ${359 + i * 5.6}H${round(x + w / 2)}`} strokeWidth={round(2.4 - i * 0.1)} opacity={round(0.62 - i * 0.035)} />;
        })}
      </g>
      {times(8, (i) => (
        <Glint key={i} x={between(next, 20, 380)} y={between(next, 260, 410)} r={between(next, 2, 4)} fill="#ffe9a8" className={`ia-twinkle ${wait(i * 2)}`} />
      ))}
    </Sheet>
  );
}

function GoldWreath({ uid, title }: ArtProps) {
  const [a, b] = initialsOf(title);
  const sprig = (from: number, direction: 1 | -1) =>
    times(15, (i) => {
      const angle = from + direction * (i * 10.6 + 6);
      const [x, y] = polar(200, 200, 150, angle);
      const along = angle + (direction === 1 ? 180 : 0);
      return (
        <g key={i} className={`ia-leafin ${wait(i)}`}>
          <path d="M0 0C6 -7 8 -19 0 -32C-8 -19-6 -7 0 0ZM0 0V-26" transform={`translate(${x} ${y}) rotate(${round(along + 34)})`} />
          <path d="M0 0C5 -6 7 -15 0 -26C-7 -15-5 -6 0 0ZM0 0V-20" transform={`translate(${x} ${y}) rotate(${round(along - 36)})`} />
          {i % 3 === 1 && <circle cx={polar(200, 200, 174, angle)[0]} cy={polar(200, 200, 174, angle)[1]} r="3.4" />}
        </g>
      );
    });
  return (
    <Sheet box="0 0 400 400">
      <defs>
        <linearGradient id={`${uid}foil`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f7e3a8" />
          <stop offset=".35" stopColor="#c9963f" />
          <stop offset=".55" stopColor="#fff1c2" />
          <stop offset=".8" stopColor="#b57f2c" />
          <stop offset="1" stopColor="#f0d48a" />
        </linearGradient>
      </defs>
      <g className="ia-near" fill="none" stroke={`url(#${uid}foil)`} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path className="ia-draw" pathLength="1" d="M200 350A150 150 0 0 1 200 50" />
        <path className="ia-draw" pathLength="1" d="M200 350A150 150 0 0 0 200 50" />
        {sprig(90, 1)}
        {sprig(90, -1)}
        <circle cx="200" cy="200" r="112" strokeWidth=".8" />
      </g>
      <g className="inv-monogram ia-nearer" fill={`url(#${uid}foil)`} textAnchor="middle">
        {b ? (
          <>
            <text x="160" y="232" fontSize="116">{a}</text>
            <text x="243" y="266" fontSize="116">{b}</text>
            <path d="M232 128L172 284" stroke={`url(#${uid}foil)`} strokeWidth="1.2" />
          </>
        ) : (
          <text x="200" y="250" fontSize="150">{a}</text>
        )}
      </g>
    </Sheet>
  );
}

export const WEDDING_ART = {
  'garden-vows': { Art: GardenArch },
  'moonlit-waltz': { Back: NightSky, Art: MoonlitLake },
  'gilded-wreath': { Art: GoldWreath },
};
