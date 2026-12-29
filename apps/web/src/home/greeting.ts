import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { dayPart } from './next-step.js';

/** What the greeting and the scene read from the device's clock, so they never disagree. */
export function homeClock(now: Date): {
  readonly part: ReturnType<typeof dayPart>;
  night: boolean;
} {
  const part = dayPart(now.getHours());
  return { part, night: part === 'evening' };
}

export interface Greeting {
  readonly date: string;
  readonly greeting: string;
  /** The greeting says good night, so the scene shows the moon. */
  readonly night: boolean;
}

export function useGreeting(name: string | undefined): Greeting {
  const { t, i18n } = useTranslation();
  const [now] = useState(() => new Date());
  const { part, night } = homeClock(now);
  return {
    night,
    date: new Intl.DateTimeFormat(i18n.language, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }).format(now),
    greeting:
      name === undefined ? t('home.greeting', { part }) : t('home.greetingNamed', { part, name }),
  };
}
