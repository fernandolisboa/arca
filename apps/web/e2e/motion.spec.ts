import { expect, test, type Page } from '@playwright/test';
import { reportViolations, signedOut } from './problems.js';

test.beforeEach(async ({ page }) => {
  await reportViolations(page);
});

/** Adds an element that asks for motion and reads back what the cascade leaves of it. */
async function motionOf(page: Page) {
  return page.evaluate(() => {
    const probe = document.createElement('div');
    probe.style.transition = 'opacity 300ms ease 100ms';
    probe.style.animation = 'arca-probe 2s linear 50ms infinite';
    document.body.append(probe);
    const style = getComputedStyle(probe);
    const result = {
      transitionDuration: style.transitionDuration,
      transitionDelay: style.transitionDelay,
      animationDuration: style.animationDuration,
      animationIterationCount: style.animationIterationCount,
    };
    probe.remove();
    return result;
  });
}

const stopped = {
  transitionDuration: '0s',
  transitionDelay: '0s',
  animationDuration: '0s',
  animationIterationCount: '1',
};

test('keeps motion by default', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  expect(await motionOf(page)).toEqual({
    transitionDuration: '0.3s',
    transitionDelay: '0.1s',
    animationDuration: '2s',
    animationIterationCount: 'infinite',
  });
});

test('stops every transition and animation when motion is off', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  await page.evaluate(() => {
    document.documentElement.setAttribute('data-motion', 'off');
  });
  expect(await motionOf(page)).toEqual(stopped);
});

test('stops motion when the system asks for reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  expect(await motionOf(page)).toEqual(stopped);
});

/** Starts a view transition and counts the animations it runs. */
async function viewTransitionAnimations(page: Page) {
  return page.evaluate(async () => {
    const transition = document.startViewTransition(() => {
      document.body.dataset['probe'] = String(Date.now());
    });
    await transition.ready;
    const count = document.getAnimations().length;
    await transition.finished;
    return count;
  });
}

test('animates page view transitions only while motion is on', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await signedOut(page);
  await page.goto('/');
  expect(await viewTransitionAnimations(page)).toBeGreaterThan(0);
  await page.evaluate(() => {
    document.documentElement.setAttribute('data-motion', 'off');
  });
  expect(await viewTransitionAnimations(page)).toBe(0);
});

test('transitions the properties the menu toggle actually changes', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  // The same classes MenuToggle uses: Tailwind 4 writes rotate and translate as their own properties.
  const style = await page.evaluate(() => {
    const line = document.createElement('span');
    line.className = 'transition-[translate,rotate,opacity] translate-y-1.5 rotate-45';
    document.body.append(line);
    const computed = getComputedStyle(line);
    const result = {
      transitioned: computed.transitionProperty,
      rotate: computed.rotate,
      transform: computed.transform,
    };
    line.remove();
    return result;
  });
  expect(style.transitioned).toBe('translate, rotate, opacity');
  expect(style.rotate).toBe('45deg');
  expect(style.transform).toBe('none');
});

/** Adds the illustrations' entrances and reads where they stand at once. */
async function entrancesAtStart(page: Page) {
  return page.evaluate(() =>
    ['animate-rise', 'animate-stamp'].map((name) => {
      const probe = document.createElement('div');
      probe.className = name;
      document.body.append(probe);
      const style = getComputedStyle(probe);
      const result = { name, opacity: style.opacity, transform: style.transform };
      probe.remove();
      return result;
    }),
  );
}

const atRest = [
  { name: 'animate-rise', opacity: '1', transform: 'matrix(1, 0, 0, 1, 0, 0)' },
  { name: 'animate-stamp', opacity: '1', transform: 'matrix(1, 0, 0, 1, 0, 0)' },
];

test('leaves the illustrations’ entrances at their final, visible state when motion is off', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  await page.evaluate(() => {
    document.documentElement.setAttribute('data-motion', 'off');
  });
  expect(await entrancesAtStart(page)).toEqual(atRest);
});

test('leaves the illustrations’ entrances at their final, visible state with reduced motion', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  expect(await entrancesAtStart(page)).toEqual(atRest);
});

test('plays the illustrations’ entrances while motion is on', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const start = await entrancesAtStart(page);
  expect(start.map(({ opacity }) => opacity)).toEqual(['0', '0']);
});

/** The home scene's idle loops (the ark, the waves, the clouds, the beam), as the cascade leaves them. */
async function sceneLoops(page: Page) {
  const scene = page.locator('svg[data-scene="sea"]');
  await expect(scene).toHaveCount(1);
  return scene.evaluate((svg) =>
    [...svg.querySelectorAll('[class*="animate-"]')].map((part) => {
      const style = getComputedStyle(part);
      return {
        name: style.animationName,
        count: style.animationIterationCount,
        duration: style.animationDuration,
        opacity: style.opacity,
      };
    }),
  );
}

test('leaves the home scene still and complete when motion is off', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    localStorage.setItem('arca.appearance', JSON.stringify({ v: 1, axes: { motion: 'off' } }));
  });
  await signedOut(page);
  await page.goto('/');
  const loops = await sceneLoops(page);
  expect(loops.map(({ name }) => name).sort()).toEqual(
    ['arca-beam', 'arca-bob', 'arca-drift', 'arca-drift', 'arca-drift', 'arca-drift'].sort(),
  );
  for (const loop of loops) {
    expect(loop).toMatchObject({ count: '1', duration: '0s' });
    expect(Number(loop.opacity)).toBeGreaterThan(0);
  }
});

test('keeps the home scene moving while motion is on', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await signedOut(page);
  await page.goto('/');
  const loops = await sceneLoops(page);
  expect(loops.length).toBe(6);
  for (const loop of loops) expect(loop.count).toBe('infinite');
});
