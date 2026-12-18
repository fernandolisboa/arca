import type { ButtonHTMLAttributes } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'quiet' | 'quiet-danger';

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className'> {
  /**
   * `secondary` is the outlined button beside a primary one, such as "Voltar". `quiet` is an
   * in-place action such as "Editar" or "Ocultar"; `quiet-danger` is one that destroys something,
   * such as "Excluir". Links, not buttons, go to another page.
   */
  readonly variant?: ButtonVariant;
}

const quiet =
  'self-start border border-line bg-transparent px-3 not-disabled:hover:bg-soft not-disabled:active:bg-track';

const variants: Readonly<Record<ButtonVariant, string>> = {
  primary: 'bg-primary px-4 text-on-primary hover:bg-primary-hover active:bg-primary-pressed',
  secondary: 'border border-line bg-surface px-4 text-ink hover:bg-soft',
  quiet: `${quiet} text-ink`,
  'quiet-danger': `${quiet} text-danger-ink not-disabled:hover:bg-danger-bg not-disabled:active:bg-track`,
};

/** A button's classes, also for a link or a summary that should look like one. */
export function buttonClass(variant: ButtonVariant = 'primary'): string {
  return `inline-flex min-h-touch min-w-touch items-center justify-center gap-2 rounded-control font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60 ${variants[variant]}`;
}

/** An icon-only button's shape and focus ring: the 44 px touch target, with no colour of its own. */
export const iconButtonClass =
  'inline-flex min-h-touch min-w-touch shrink-0 items-center justify-center rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';

/** A button, never smaller than the 44 px touch target. */
export function Button({ type = 'button', variant = 'primary', ...props }: ButtonProps) {
  return <button type={type} className={buttonClass(variant)} {...props} />;
}
