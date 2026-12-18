import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Button } from '../src/button.js';

const label = 'Avançar';

describe('Button', () => {
  it('is a primary, non-submitting button by default', () => {
    const html = renderToStaticMarkup(<Button>{label}</Button>);
    expect(html).toContain('type="button"');
    expect(html).toContain('bg-primary');
    expect(html).toContain('min-h-touch');
  });

  it('has a quieter outlined secondary variant with the same touch target', () => {
    const html = renderToStaticMarkup(<Button variant="secondary">{label}</Button>);
    expect(html).not.toContain('bg-primary');
    expect(html).toContain('border-line');
    expect(html).toContain('min-h-touch');
    expect(html).not.toContain('variant=');
  });

  it('has a quiet variant for an action in place: outlined, not underlined, at the touch target', () => {
    const html = renderToStaticMarkup(<Button variant="quiet">{label}</Button>);
    expect(html).toContain('border-line');
    expect(html).toContain('text-ink');
    expect(html).toContain('min-h-touch');
    expect(html).toContain('not-disabled:hover:bg-soft');
    expect(html).toContain('focus-visible:outline-primary');
    expect(html).toContain('disabled:opacity-60');
    expect(html).not.toContain('underline');
    expect(html).not.toContain('bg-primary');
  });

  it('has a quiet danger variant for an action that destroys something', () => {
    const html = renderToStaticMarkup(<Button variant="quiet-danger">{label}</Button>);
    expect(html).toContain('text-danger-ink');
    expect(html).toContain('not-disabled:hover:bg-danger-bg');
    expect(html).toContain('min-h-touch');
    expect(html).not.toContain('underline');
  });
});
