import { iconButtonClass } from '../button.js';
import { Icon } from '../icon.js';
import { focusRing, navRowClass } from './nav.js';

/** Leaving the account, offered by every layout with room for it while someone is signed in. */
export interface SignOut {
  /** "Sair", or what it says while the session ends. */
  readonly label: string;
  readonly busy: boolean;
  readonly onSelect: () => void;
}

interface SignOutButtonProps {
  readonly signOut: SignOut;
  /** A row with the label, or the icon alone with the label read and shown as a tooltip. */
  readonly shape?: 'row' | 'icon';
}

/** Set apart in `danger-ink` from the links around it (spec 0006, Menu). */
export function SignOutButton({ signOut, shape = 'row' }: SignOutButtonProps) {
  const icon = shape === 'icon';
  return (
    <button
      type="button"
      disabled={signOut.busy}
      aria-busy={signOut.busy}
      onClick={signOut.onSelect}
      {...(icon ? { title: signOut.label } : {})}
      className={`${icon ? iconButtonClass : `${navRowClass} ${focusRing} w-full`} text-danger-ink transition-colors hover:bg-danger-bg`}
    >
      <Icon name="signOut" />
      <span className={icon ? 'sr-only' : ''}>{signOut.label}</span>
    </button>
  );
}
