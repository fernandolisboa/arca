import type { ReactNode, RefObject } from 'react';

export interface SheetProps {
  readonly dialogRef: RefObject<HTMLDialogElement | null>;
  /** The dialog's name: its own text, or the id of a heading inside it. */
  readonly name: { readonly label: string } | { readonly labelledBy: string };
  /** Width and other panel classes past the shared sheet. */
  readonly className?: string;
  readonly onClose?: () => void;
  readonly children: ReactNode;
}

/**
 * A modal dialog that rises from the bottom on a phone and sits centred from `sm` up. The owner
 * opens it with `dialogRef.current.showModal()`; a click on the backdrop, Escape or `close()`
 * closes it.
 */
export function Sheet({ dialogRef, name, className = '', onClose, children }: SheetProps) {
  return (
    <dialog
      ref={dialogRef}
      {...('label' in name ? { 'aria-label': name.label } : { 'aria-labelledby': name.labelledBy })}
      className={`fixed inset-x-0 top-auto bottom-0 m-0 max-h-[85dvh] w-full max-w-none flex-col rounded-t-card border border-line bg-surface p-0 text-ink backdrop:bg-ink/40 open:flex sm:top-[10vh] sm:bottom-auto sm:mx-auto sm:max-h-[75vh] sm:rounded-card ${className}`}
      onClick={(event) => {
        // A click on the dialog itself is one on its backdrop: the panel inside fills the box.
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
      onClose={onClose}
    >
      {children}
    </dialog>
  );
}
