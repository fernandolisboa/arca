import { useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { slideClass } from './auto-hide.js';
import { NavList, type DockEdge, type NavItem, type ShellLink } from './nav.js';

export type DockKind = 'fixed' | 'floating';

const placement = {
  fixed:
    'inset-x-0 bottom-0 pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]',
  bottom:
    'inset-x-[14px] bottom-[calc(14px+env(safe-area-inset-bottom))] md:inset-x-auto md:left-1/2 md:-translate-x-1/2',
  left: 'top-1/2 left-[calc(14px+env(safe-area-inset-left))] w-20 -translate-y-1/2',
  right: 'top-1/2 right-[calc(14px+env(safe-area-inset-right))] w-20 -translate-y-1/2',
} as const;

/** Where an auto-hidden dock waits: just past its edge, back in view while it holds the focus. */
const hiddenAt = {
  fixed: 'translate-y-[calc(100%+1px)] has-[:focus-visible]:translate-y-0',
  bottom:
    'translate-y-[calc(100%+14px+env(safe-area-inset-bottom))] has-[:focus-visible]:translate-y-0',
  left: '-translate-x-[calc(100%+14px+env(safe-area-inset-left))] has-[:focus-visible]:translate-x-0',
  right:
    'translate-x-[calc(100%+14px+env(safe-area-inset-right))] has-[:focus-visible]:translate-x-0',
} as const;

/**
 * A row of cells on a phone cannot grow with the text size, so the room around it is in px and its
 * labels stop where all of them still fit: `--dock-em` is the average width of a cell in ems, larger for the dyslexic font.
 */
const fittedLabels =
  'max-md:@container [--dock-em:3.6] in-data-[font=dyslexic]:[--dock-em:4.8] max-md:[--text-caption:min(0.75rem,calc(100cqi/(var(--dock-cells)*var(--dock-em))))]';

/** How far, in px, the pointer moves before a press on the grip becomes a drag. */
const dragThreshold = 10;

/** Snaps a drop point to the nearest of the three edges a floating dock may use. */
export function nearestEdge(x: number, y: number, width: number, height: number): DockEdge {
  const distances: readonly (readonly [DockEdge, number])[] = [
    ['bottom', height - y],
    ['left', x],
    ['right', width - x],
  ];
  return distances.reduce((nearest, entry) => (entry[1] < nearest[1] ? entry : nearest))[0];
}

interface DockProps {
  readonly kind: DockKind;
  readonly edge: DockEdge;
  readonly label: string;
  readonly items: readonly NavItem[];
  readonly link: ShellLink;
  readonly className: string;
  readonly inert: boolean;
  /** Icons only, with the labels read and shown as tooltips. */
  readonly collapsed?: boolean;
  /** Slid out past its edge while the page scrolls down (auto-hide). */
  readonly hidden?: boolean;
  /** Present when the person may drag the floating dock to another edge. */
  readonly onEdgeChange?: (edge: DockEdge) => void;
}

/**
 * The fixed dock on the bottom edge, or the floating dock on any edge. Dragging the floating dock
 * by its grip snaps it to the nearest edge; Settings offers the same choice without a pointer.
 */
export function Dock({
  kind,
  edge,
  label,
  items,
  link,
  className,
  inert,
  collapsed = false,
  hidden = false,
  onEdgeChange,
}: DockProps) {
  const vertical = kind === 'floating' && edge !== 'bottom';
  const startRef = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const [offset, setOffset] = useState<{ x: number; y: number } | null>(null);

  function onPointerDown(event: PointerEvent<HTMLSpanElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    startRef.current = { x: event.clientX, y: event.clientY, moved: false };
  }

  function onPointerMove(event: PointerEvent<HTMLSpanElement>) {
    const start = startRef.current;
    if (start === null) return;
    const x = event.clientX - start.x;
    const y = event.clientY - start.y;
    // A tap is not a drag: the dock follows the pointer only once it has moved past the threshold.
    if (!start.moved && Math.hypot(x, y) < dragThreshold) return;
    start.moved = true;
    setOffset({ x, y });
  }

  function onPointerEnd(event: PointerEvent<HTMLSpanElement>) {
    const start = startRef.current;
    if (start === null) return;
    startRef.current = null;
    setOffset(null);
    if (event.type !== 'pointerup' || !start.moved) return;
    const next = nearestEdge(event.clientX, event.clientY, window.innerWidth, window.innerHeight);
    if (next !== edge) onEdgeChange?.(next);
  }

  const shape =
    kind === 'fixed'
      ? // A shadow line instead of a border, so the dock is exactly the height content clears.
        'bg-surface shadow-[0_-1px_0_0_var(--arca-line)]'
      : 'rounded-dock bg-surface px-[4px] py-1 shadow-lg ring-1 shadow-ink/15 ring-line';
  const where = kind === 'fixed' ? 'fixed' : edge;
  return (
    <nav
      aria-label={label}
      inert={inert}
      data-dock={kind}
      data-edge={kind === 'fixed' ? 'bottom' : edge}
      data-hidden={hidden ? '' : undefined}
      className={`fixed z-20 flex ${vertical ? 'flex-col' : 'flex-row'} items-stretch ${shape} ${placement[where]} ${hidden ? hiddenAt[where] : ''} ${slideClass} ${className}`}
      {...(offset === null
        ? {}
        : { style: { transform: `translate(${String(offset.x)}px, ${String(offset.y)}px)` } })}
    >
      {kind === 'floating' && onEdgeChange !== undefined && (
        <span
          aria-hidden="true"
          data-dock-grip=""
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          className={`flex shrink-0 touch-none cursor-grab items-center justify-center active:cursor-grabbing ${vertical ? 'h-5' : 'w-[20px]'}`}
        >
          <span className={`rounded-full bg-line ${vertical ? 'h-1 w-8' : 'h-8 w-1'}`} />
        </span>
      )}
      <div
        className={`min-w-0 flex-1 ${kind === 'fixed' ? 'px-[4px] py-1' : ''} ${vertical ? '' : fittedLabels}`}
        style={{ '--dock-cells': items.length } as CSSProperties}
      >
        <NavList
          items={items}
          link={link}
          place={kind === 'fixed' ? 'dock' : 'floating-dock'}
          shape="cell"
          direction={vertical ? 'column' : 'row'}
          hideLabel={collapsed}
        />
      </div>
    </nav>
  );
}
