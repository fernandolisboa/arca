/**
 * The moon and stars the home's scenes show at night, when the greeting says so. Still, so they
 * read the same with motion off.
 */
export function NightSky({
  x,
  y,
  scale = 1,
  stars,
}: {
  /** Where the moon's centre sits, in the scene's units. */
  readonly x: number;
  readonly y: number;
  readonly scale?: number;
  readonly stars: readonly (readonly [number, number])[];
}) {
  return (
    <g data-sky="night">
      <path
        transform={`translate(${String(x)} ${String(y)}) scale(${String(scale)})`}
        d="M8 -37 A38 38 0 1 0 37 9 A30 30 0 0 1 8 -37Z"
        className="fill-band-light"
      />
      <g className="fill-band-ink">
        {stars.map(([cx, cy]) => (
          <circle key={`${String(cx)}-${String(cy)}`} cx={cx} cy={cy} r={2.5 * scale} />
        ))}
      </g>
    </g>
  );
}
