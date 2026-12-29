import { createFileRoute } from '@tanstack/react-router';

/** The vault's code loads on its own (vault.lazy.tsx); its title is known before it. */
export const Route = createFileRoute('/vault')({ staticData: { title: 'shell.areas.vault' } });
