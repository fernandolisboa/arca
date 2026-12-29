import { markPaths, markViewBox } from '../mark.js';
import { NightSky } from './night-sky.js';

/** Where the family is on each leg of the crossing, in order. */
export type MapStopState = 'done' | 'current' | 'later';

export interface MapSceneProps {
  /** Each stop's own key, such as its stage, with where the family is on it. */
  readonly stops: readonly { readonly id: string; readonly state: MapStopState }[];
  readonly night?: boolean;
}

const span = 400;
const height = 170;
const shore = 122;
const [markX, markY] = markViewBox.split(' ').map(Number) as [number, number];
const roundStroke = 'fill-none [stroke-linecap:round] [stroke-linejoin:round]';

function Island() {
  return (
    <>
      <ellipse rx="70" ry="16" className="fill-band-light" />
      <ellipse cy="-5" rx="52" ry="10" className="fill-band-land opacity-70" />
    </>
  );
}

/** A stop already reached: a house and a palm, stamped done. */
function Reached() {
  return (
    <>
      <rect x="-24" y="-32" width="24" height="20" rx="2" className="fill-il-paper" />
      <path d="M-28 -31 L-12 -45 L4 -31Z" className="fill-area-family" />
      <rect x="20" y="-36" width="3" height="24" className="fill-il-wood" />
      <path
        d="M21 -38 q-14 -4 -16 6 M21 -38 q14 -4 16 6 M21 -38 q-4 -12 -14 -8 M21 -38 q6 -12 14 -6"
        strokeWidth="3.5"
        className={`${roundStroke} stroke-band-land`}
      />
      <g className="animate-stamp [transform-box:fill-box] origin-center">
        <circle cx="-50" cy="-42" r="13" className="fill-band-light" />
        <path d="M-56 -42 l4 4 l8 -9" strokeWidth="3" className={`${roundStroke} stroke-band`} />
      </g>
    </>
  );
}

/** A stop ahead: a signpost. */
function Signpost() {
  return (
    <>
      <rect x="-2" y="-48" width="4" height="36" className="fill-il-wood" />
      <path d="M2 -46 H26 L32 -40 L26 -34 H2Z" className="fill-band-ink" />
      <path d="M-2 -32 H-24 L-30 -26 L-24 -20 H-2Z" className="fill-band-light" />
    </>
  );
}

/** The last stop: a lighthouse whose beam dims and comes back. */
function Lighthouse() {
  return (
    <g transform="translate(-7 -54)">
      <path
        d="M6 -6 L60 -22 L60 10 Z"
        className="animate-beam fill-band-light opacity-40 [transform-box:fill-box] origin-left"
      />
      <path d="M0 40 L3 0 H11 L14 40Z" className="fill-band-ink" />
      <path d="M1.5 20 H12.5 L13.2 30 H0.8Z" className="fill-area-family" />
      <rect x="1" y="-8" width="12" height="8" rx="1.5" className="fill-band-light" />
      <path d="M-1 -8 L7 -15 L15 -8Z" className="fill-area-family" />
    </g>
  );
}

/** The ark where the family is now, bobbing on the spot. */
function Ark() {
  return (
    <g transform={`translate(-48 -78) scale(1.5) translate(${String(-markX)} ${String(-markY)})`}>
      <g className="animate-bob [transform-box:fill-box] origin-[50%_90%]">
        <path className="fill-il-wood" d={markPaths.hull} />
        <path className="fill-il-wood-light" fillRule="evenodd" d={markPaths.house} />
        <path className="fill-il-wood-dark" d={markPaths.roof} />
        <path className="fill-il-paper" d={markPaths.windows} />
        <path className="fill-il-wood-light" d={markPaths.ramp} />
      </g>
    </g>
  );
}

function wavelet(x: number, y: number): string {
  return `M${String(x)} ${String(y)} q6 -6 12 0 t12 0 t12 0`;
}

/**
 * The Mapa da travessia home's scene (spec 0006, Home): one island per stop, joined by a route that
 * draws itself once where the family has already sailed, and dotted ahead; the ark sits on the
 * current stop. Labels are the page's text, laid out under each island, so the drawing is hidden.
 */
export function MapScene({ stops, night = false }: MapSceneProps) {
  const width = span * stops.length;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${String(width)} ${String(height)}`}
      aria-hidden="true"
      focusable="false"
      data-scene="map"
      className="block h-auto w-full"
    >
      {night && (
        <NightSky
          x={width - 44}
          y={30}
          scale={0.6}
          stars={stops.flatMap((_, index) => [
            [index * span + 20, 18] as const,
            [index * span + 210, 40] as const,
            [index * span + 330, 90] as const,
          ])}
        />
      )}
      <path
        d={stops
          .map((_, index) => {
            const x = index * span;
            return `${wavelet(x + 30, 60)} ${wavelet(x + 300, 30)} ${wavelet(x + 120, 160)}`;
          })
          .join(' ')}
        strokeWidth="2"
        className={`${roundStroke} animate-drift stroke-band-foam opacity-50`}
      />
      {stops.slice(1).map(({ id, state }, index) => {
        const from = index * span + span / 2 + 76;
        const to = (index + 1) * span + span / 2 - 76;
        const d = `M${String(from)} ${String(shore - 10)} C${String(from + 60)} 30 ${String(to - 60)} 30 ${String(to)} ${String(shore - 10)}`;
        return state === 'later' ? (
          <path
            key={id}
            d={d}
            strokeWidth="3"
            strokeDasharray="2 12"
            className={`${roundStroke} stroke-band-foam`}
          />
        ) : (
          <path
            key={id}
            d={d}
            pathLength={1}
            strokeWidth="4"
            strokeDasharray="1"
            data-leg="sailed"
            className={`${roundStroke} animate-draw stroke-band-light`}
          />
        );
      })}
      {stops.map(({ id, state }, index) => (
        <g
          key={id}
          transform={`translate(${String(index * span + span / 2)} ${String(shore)})`}
          data-stop={state}
        >
          <Island />
          {state === 'done' ? (
            <Reached />
          ) : state === 'current' ? (
            <Ark />
          ) : index === stops.length - 1 ? (
            <Lighthouse />
          ) : (
            <Signpost />
          )}
        </g>
      ))}
    </svg>
  );
}
