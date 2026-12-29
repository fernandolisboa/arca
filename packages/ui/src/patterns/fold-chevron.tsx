import { Icon } from '../icon.js';

/**
 * The chevron of a fold, turned when it is open, on the motion token. A native `<details>` passes
 * no `open` and turns it with a `group-open:rotate-90` class of its own.
 */
export function FoldChevron({
  open = false,
  size = 18,
  className = '',
}: {
  readonly open?: boolean;
  readonly size?: number;
  readonly className?: string;
}) {
  return (
    <span
      data-open={open || undefined}
      className={`inline-flex shrink-0 text-muted transition-transform duration-(--arca-duration-base) ease-out data-open:rotate-90 ${className}`}
    >
      <Icon name="chevron" size={size} />
    </span>
  );
}
