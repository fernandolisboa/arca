import { type ReactNode, useId } from 'react';
import { markPaths, markViewBox } from '../mark.js';
import { NightSky } from './night-sky.js';

/**
 * The spot illustrations (spec 0006, Illustrations): small drawings made from the shapes and
 * woods of the mark, one per menu area (ark for the home, people for the family, places for the
 * destinations, logbook for the plan, chest for the vault) plus documents and bags. Their colours
 * are the `il-*` and `area-*` tokens, so they follow the theme, the mode and high contrast.
 */
export const spotNames = [
  'ark',
  'people',
  'places',
  'documents',
  'chest',
  'logbook',
  'bags',
] as const;

export type SpotName = (typeof spotNames)[number];

export interface SpotProps {
  readonly name: SpotName;
  /** Size in px; defaults to 96. */
  readonly size?: number;
  /** The ark's sky after dark: the moon in place of the sun. */
  readonly night?: boolean;
  readonly className?: string;
}

const roundStroke = 'fill-none [stroke-linecap:round] [stroke-linejoin:round]';
const outline = `${roundStroke} stroke-il-line`;
/** A part that lands like a stamp once the drawing is shown; at rest it is simply there. */
const stamped = '[transform-box:fill-box] origin-center animate-stamp';

function Ark({ night }: { readonly night: boolean }) {
  const [x0, y0] = markViewBox.split(' ').map(Number) as [number, number];
  return (
    <>
      {night ? (
        <NightSky
          x={20}
          y={28}
          scale={0.25}
          stars={[
            [44, 14],
            [78, 30],
          ]}
        />
      ) : (
        <circle cx="20" cy="28" r="8" className="fill-il-light" />
      )}
      <g transform={`translate(${String(22 - x0)} ${String(18 - y0)}) scale(0.95)`}>
        <path className="fill-il-wood" d={markPaths.hull} />
        <path className="fill-il-wood-light" fillRule="evenodd" d={markPaths.house} />
        <path className="fill-il-wood-dark" d={markPaths.roof} />
        <path className="fill-il-paper" d={markPaths.windows} />
        <path className="fill-il-wood-light" d={markPaths.ramp} />
      </g>
      <path d="M8 70 q8 -6 16 0 t16 0 t16 0 t16 0 t16 0 V96 H8Z" className="fill-il-sea" />
      <path
        d="M14 80 q6 -4 12 0 M52 84 q6 -4 12 0"
        strokeWidth="2.5"
        className={`${outline} opacity-50`}
      />
    </>
  );
}

function People() {
  return (
    <>
      <circle cx="30" cy="38" r="9" className="fill-il-wood-light" />
      <path d="M16 74 V62 a14 14 0 0 1 28 0 V74Z" className="fill-il-wood" />
      <circle cx="64" cy="34" r="10" className="fill-il-wood-light" />
      <path d="M48 74 V60 a16 16 0 0 1 32 0 V74Z" className="fill-il-wood-dark" />
      <circle cx="47" cy="54" r="7" className="fill-il-light" />
      <path d="M37 74 V70 a10 10 0 0 1 20 0 V74Z" className="fill-area-family" />
    </>
  );
}

function Places() {
  return (
    <>
      <ellipse cx="48" cy="77" rx="22" ry="5" className="fill-il-sea" />
      <rect x="45" y="20" width="5" height="57" rx="2" className="fill-il-wood" />
      <path d="M50 24 H74 L82 32 L74 40 H50Z" className="fill-area-destinations" />
      <path d="M45 46 H22 L14 54 L22 62 H45Z" className="fill-il-light" />
    </>
  );
}

function Documents() {
  return (
    <>
      <rect
        x="24"
        y="24"
        width="38"
        height="50"
        rx="4"
        transform="rotate(-8 43 49)"
        className="fill-il-paper stroke-il-line"
        strokeWidth="1.5"
      />
      <rect
        x="32"
        y="22"
        width="38"
        height="50"
        rx="4"
        className="fill-il-paper stroke-il-line"
        strokeWidth="1.5"
      />
      <path d="M39 34 H62 M39 42 H62 M39 50 H54" strokeWidth="2.5" className={outline} />
      <g className={stamped}>
        <circle cx="62" cy="62" r="12" strokeWidth="3" className="fill-il-paper stroke-area-plan" />
        <path d="M56 62 l4 4 l8 -9" strokeWidth="3" className={`${roundStroke} stroke-area-plan`} />
      </g>
    </>
  );
}

function Chest() {
  return (
    <>
      <path
        d="M20 46 V40 a14 14 0 0 1 14 -14 H62 a14 14 0 0 1 14 14 V46Z"
        className="fill-il-wood-dark"
      />
      <rect x="20" y="46" width="56" height="26" rx="3" className="fill-il-wood" />
      <rect x="30" y="26" width="6" height="46" className="fill-il-wood-light" />
      <rect x="60" y="26" width="6" height="46" className="fill-il-wood-light" />
      <rect x="41" y="41" width="14" height="16" rx="3" className="fill-area-vault" />
      <circle cx="48" cy="48" r="2.5" className="fill-il-light" />
    </>
  );
}

function Logbook() {
  return (
    <>
      <path
        d="M18 30 Q33 24 48 30 V72 Q33 66 18 72Z"
        className="fill-il-paper stroke-il-line"
        strokeWidth="1.5"
      />
      <path
        d="M78 30 Q63 24 48 30 V72 Q63 66 78 72Z"
        className="fill-il-paper stroke-il-line"
        strokeWidth="1.5"
      />
      <path
        d="M25 40 Q33 37 41 40 M25 48 Q33 45 41 48 M55 40 Q63 37 71 40 M55 48 Q63 45 71 48 M55 56 Q63 53 71 56"
        strokeWidth="2.2"
        className={`${outline} opacity-60`}
      />
      <path d="M60 24 V44 L64 40 L68 44 V24Z" className="fill-area-plan" />
    </>
  );
}

function Bags() {
  return (
    <>
      <path
        d="M32 40 V34 a4 4 0 0 1 4 -4 h6 a4 4 0 0 1 4 4 V40"
        strokeWidth="4"
        className="fill-none stroke-il-wood-dark"
      />
      <rect x="22" y="40" width="34" height="32" rx="5" className="fill-il-wood" />
      <rect x="22" y="52" width="34" height="5" className="fill-il-wood-light" />
      <rect x="60" y="44" width="8" height="5" rx="2" className="fill-il-wood-dark" />
      <rect x="52" y="48" width="24" height="24" rx="4" className="fill-area-plan" />
      <path d="M62 20 l14 -4 l-4 12Z" className="fill-il-sea" />
    </>
  );
}

const drawings: Readonly<Record<SpotName, (props: { readonly night: boolean }) => ReactNode>> = {
  ark: Ark,
  people: People,
  places: Places,
  documents: Documents,
  chest: Chest,
  logbook: Logbook,
  bags: Bags,
};

/** A spot illustration on its sky disc. Decorative: whatever it shows is said in the text beside it. */
export function Spot({ name, size = 96, night = false, className = '' }: SpotProps) {
  const Drawing = drawings[name];
  const clipId = useId();
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 96 96"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
      data-spot={name}
      className={`shrink-0 ${className}`}
    >
      <defs>
        <clipPath id={clipId}>
          <circle cx="48" cy="48" r="46" />
        </clipPath>
      </defs>
      <circle cx="48" cy="48" r="46" className={night ? 'fill-band' : 'fill-il-sky'} />
      <g clipPath={`url(#${clipId})`}>
        <Drawing night={night} />
      </g>
    </svg>
  );
}
