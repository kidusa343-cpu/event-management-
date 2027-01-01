import { Flame, Leaf, Sheet, between, pick, round, scatter, times, wait, type ArtProps } from './kit';

/** Whether a point (-1.2…1.2 both ways, y upwards) lies inside a heart. */
const inHeart = (x: number, y: number) => (x * x + y * y - 1) ** 3 - x * x * y ** 3 <= 0;

/** Places spread evenly over a heart about 340 wide. */
function heartPlaces(next: () => number, n: number): [number, number][] {
  const places: [number, number][] = [];
  while (places.length < n) {
    const x = next() * 2.4 - 1.2;
    const y = next() * 2.4 - 1.1;
    if (inHeart(x, y)) places.push([round(200 + x * 150), round(172 - y * 136)]);
  }
  return places;
}

function TwoTrees() {
  const next = scatter(29);
  const copper = ['#c9622f', '#e08a3c', '#a9472a', '#f0b45a'];
  const rose = ['#b23a5c', '#d7647d', '#8a2a4e', '#ec9aa2'];
  return (
    <Sheet box="0 0 400 420">
      <g className="ia-far">
        <ellipse cx="200" cy="166" rx="190" ry="160" fill="#fff4dc" opacity=".55" />
      </g>
      <g className="ia-near" fill="none" strokeLinecap="round">
        {/* Two trunks wind round each other, then each carries its own half of the crown. */}
        <path d="M150 402C176 372 236 352 224 312C214 280 172 268 180 232C186 206 150 190 120 160" stroke="#4a2a3e" strokeWidth="17" />
        <path d="M250 402C224 372 164 352 176 312C186 280 228 268 220 232C214 206 250 190 280 160" stroke="#6b3a50" strokeWidth="17" />
        <path d="M150 402C176 372 200 362 213 347M181 250C176 262 184 270 196 280" stroke="#4a2a3e" strokeWidth="17" />
        <path d="M150 401C172 374 222 356 217 318" stroke="#7d4f66" strokeWidth="2" opacity=".8" />
        <path d="M181 236C178 206 200 180 196 110M150 188C130 176 104 180 80 150M140 178C142 150 130 120 138 92" stroke="#4a2a3e" strokeWidth="7" />
        <path d="M219 236C222 206 204 190 214 130M250 188C270 176 296 180 320 150M260 178C258 150 270 120 262 92" stroke="#6b3a50" strokeWidth="7" />
        <path d="M150 402C130 414 96 408 60 417M158 398C150 410 138 416 120 420M250 402C270 414 304 408 340 417M242 398C250 410 262 416 280 420M192 380C196 396 204 396 208 380" stroke="#4a2a3e" strokeWidth="6" />
      </g>
      <g className="ia-nearer">
        {heartPlaces(next, 290).map(([x, y], i) => {
          const mine = x < 200 + between(next, -18, 18);
          return <Leaf key={i} x={x} y={y} length={between(next, 20, 34)} turn={between(next, 0, 360)} fill={pick(next, mine ? copper : rose)} />;
        })}
      </g>
      {times(8, (i) => (
        <g key={i} transform={`translate(${between(next, 90, 320)} ${between(next, 170, 260)})`}>
          <path className={`ia-petal ${wait(i)}`} d="M0 0C5 -5 12 -4 13 1C9 7 3 6 0 0Z" fill={pick(next, [...copper, ...rose])} />
        </g>
      ))}
    </Sheet>
  );
}

function Chair({ flip }: { flip?: boolean }) {
  return (
    <g transform={flip ? 'translate(400 0) scale(-1 1)' : undefined} fill="none" stroke="#130a0d" strokeWidth="6.5" strokeLinecap="round">
      <path d="M62 316V184C62 150 92 150 94 184V246" />
      <path d="M70 236V190C70 168 86 168 87 190V236" strokeWidth="3" />
      <path d="M60 248H124" strokeWidth="11" />
      <path d="M118 250L124 316M66 284H120" />
    </g>
  );
}

function TableForTwo({ uid }: ArtProps) {
  return (
    <Sheet box="0 0 400 340">
      <defs>
        <radialGradient id={`${uid}glow`}>
          <stop offset="0" stopColor="#ffcf7a" stopOpacity=".95" />
          <stop offset=".35" stopColor="#f0913c" stopOpacity=".5" />
          <stop offset="1" stopColor="#c2501f" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${uid}cloth`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fbe7c6" />
          <stop offset="1" stopColor="#a8623f" />
        </linearGradient>
      </defs>
      <g className="ia-far">
        {/* The window, and the town outside */}
        <path d="M84 214V96C84 26 316 26 316 96V214Z" fill="#26335c" />
        <path d="M84 214V182H112V162H138V190H160V150H176V180H206V166H232V196H256V156H284V184H316V214Z" fill="#141c3a" />
        {times(16, (i) => (
          <rect key={i} x={92 + ((i * 47) % 212)} y={184 + ((i * 13) % 24)} width="3.4" height="4.4" fill="#ffd98a" opacity={i % 3 ? 0.9 : 0.5} />
        ))}
        {times(14, (i) => (
          <circle key={`s${i}`} cx={100 + ((i * 61) % 200)} cy={62 + ((i * 29) % 78)} r={i % 3 ? 0.9 : 1.5} fill="#fff" className={i % 3 ? undefined : `ia-twinkle ${wait(i)}`} />
        ))}
        <path d="M84 214V96C84 26 316 26 316 96V214ZM200 44V214M84 124H316" fill="none" stroke="#120a0c" strokeWidth="7" />
      </g>
      <circle className="ia-glow" cx="200" cy="206" r="176" fill={`url(#${uid}glow)`} />
      <g className="ia-near">
        <Chair />
        <Chair flip />
        <path d="M120 232C106 268 100 296 104 322C118 312 126 326 142 318C156 310 166 326 182 319C194 313 206 313 218 319C234 326 244 310 258 318C274 326 282 312 296 322C300 296 294 268 280 232Z" fill={`url(#${uid}cloth)`} />
        <path d="M150 240C142 268 140 294 142 316M200 244V314M250 240C258 268 260 294 258 316" fill="none" stroke="#7e4430" strokeWidth="1.6" opacity=".5" />
        <ellipse cx="200" cy="233" rx="82" ry="14" fill="#fff0d4" />
        <ellipse cx="158" cy="233" rx="21" ry="4.4" fill="#fff" stroke="#d6a982" />
        <ellipse cx="242" cy="233" rx="21" ry="4.4" fill="#fff" stroke="#d6a982" />
      </g>
      <g className="ia-nearer">
        {[178, 222].map((x) => (
          <g key={x} transform={`translate(${x} 232)`}>
            <path d="M-8 -34C-9 -20 -5 -14 0 -13C5 -14 9 -20 8 -34Z" fill="#fff" opacity=".55" />
            <path d="M-8 -26C-7 -17 -4 -14 0 -13C4 -14 7 -17 8 -26Z" fill="#9c1f3c" />
            <path d="M0 -13V-1M-6 0H6" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
          </g>
        ))}
        <path d="M196 232V186H204V232Z" fill="#fffaf0" />
        <path d="M188 234H212" stroke="#c48a3a" strokeWidth="5" strokeLinecap="round" />
        <Flame x={200} y={186} size={19} />
      </g>
    </Sheet>
  );
}

export const ANNIVERSARY_ART = {
  'two-trees': { Art: TwoTrees },
  'table-for-two': { Art: TableForTwo },
};
