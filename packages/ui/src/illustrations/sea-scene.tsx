import { markPaths, markViewBox } from '../mark.js';

export interface SeaSceneProps {
  readonly className?: string;
}

const width = 640;
const height = 370;

/** A band of sea from `y` down to the foot, wider than the picture so it can sway sideways. */
function wave(y: number, amplitude: number, length: number): string {
  let path = `M${String(-length)} ${String(y)}`;
  for (let x = -length; x < width + length; x += length) {
    path += ` q ${String(length / 4)} ${String(-amplitude)} ${String(length / 2)} 0 t ${String(length / 2)} 0`;
  }
  return `${path} V${String(height)} H${String(-length)}Z`;
}

function Cloud({
  x,
  y,
  scale = 1,
}: {
  readonly x: number;
  readonly y: number;
  readonly scale?: number;
}) {
  return (
    <g transform={`translate(${String(x)} ${String(y)}) scale(${String(scale)})`}>
      <rect x="0" y="10" width="72" height="18" rx="9" />
      <rect x="16" y="0" width="36" height="20" rx="10" />
    </g>
  );
}

const [markX, markY] = markViewBox.split(' ').map(Number) as [number, number];
const roundStroke = 'fill-none [stroke-linecap:round] [stroke-linejoin:round]';

/**
 * The Diário de bordo home's scene (spec 0006, Illustrations): the ark under way towards a coast
 * with a lighthouse. Its idle loops (the ark bobbing, the waves and clouds swaying, the beam
 * breathing) each end where they start, so with motion off the picture is complete and still.
 * Decorative: the home says in words where the family stands. It slices to fill its box, keeping
 * the sea at the foot, so any width shows the ark and the lighthouse.
 */
export function SeaScene({ className = '' }: SeaSceneProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${String(width)} ${String(height)}`}
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
      focusable="false"
      data-scene="sea"
      className={`block size-full ${className}`}
    >
      <rect width={width} height={height} className="fill-il-sky" />
      <circle cx="450" cy="120" r="38" className="fill-il-light" />
      <g className="animate-drift fill-il-paper [animation-duration:26s]">
        <Cloud x={90} y={70} />
        <Cloud x={300} y={40} scale={0.8} />
        <Cloud x={520} y={150} scale={0.7} />
      </g>
      <path
        d="M256 150 q5 -6 10 0 q5 -6 10 0 M282 136 q5 -6 10 0 q5 -6 10 0"
        strokeWidth="1.6"
        className={`${roundStroke} stroke-il-line`}
      />
      <g transform="translate(0 90)">
        <path
          d="M380 200 Q432 138 492 166 Q546 132 640 168 V210 H380Z"
          className="fill-il-wood-light opacity-50"
        />
        <path
          d="M450 200 Q500 170 540 184 Q580 168 640 190 V210 H450Z"
          className="fill-il-wood-light opacity-80"
        />
        <g transform="translate(536 136)">
          <path
            d="M6 -6 L60 -22 L60 10 Z"
            className="animate-beam fill-il-light opacity-40 [transform-box:fill-box] origin-left"
          />
          <path
            d="M0 40 L3 0 H11 L14 40Z"
            strokeWidth="1"
            className="fill-il-paper stroke-il-line"
          />
          <path d="M1.5 20 H12.5 L13.2 30 H0.8Z" className="fill-area-plan" />
          <rect x="1" y="-8" width="12" height="8" rx="1.5" className="fill-il-light" />
          <path d="M-1 -8 L7 -15 L15 -8Z" className="fill-area-plan" />
        </g>
        <path d={wave(196, 6, 64)} className="animate-drift fill-il-sea opacity-60" />
        <path
          d="M290 214 C350 226 410 224 500 204"
          strokeWidth="2.5"
          strokeDasharray="1 9"
          className={`${roundStroke} stroke-il-paper`}
        />
        <g
          transform={`translate(150 100) scale(2.1) translate(${String(-markX)} ${String(-markY)})`}
        >
          <g className="animate-bob [transform-box:fill-box] origin-[50%_90%]">
            <path className="fill-il-wood" d={markPaths.hull} />
            <path className="fill-il-wood-light" fillRule="evenodd" d={markPaths.house} />
            <path className="fill-il-wood-dark" d={markPaths.roof} />
            <path className="fill-il-paper" d={markPaths.windows} />
            <path className="fill-il-wood-light" d={markPaths.ramp} />
          </g>
        </g>
        <path
          d={wave(218, 7, 80)}
          className="animate-drift fill-il-sea opacity-80 [animation-direction:reverse] [animation-duration:12s]"
        />
        <path d={wave(246, 8, 96)} className="animate-drift fill-il-sea [animation-duration:7s]" />
      </g>
    </svg>
  );
}
