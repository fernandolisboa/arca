import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { dayPart } from './next-step.js';

/** The weekday and date, and "Bom dia", "Boa tarde" or "Boa noite" by the device's hour. */
export function useGreeting(name: string | undefined): {
  readonly date: string;
  readonly greeting: string;
} {
  const { t, i18n } = useTranslation();
  const [now] = useState(() => new Date());
  const part = dayPart(now.getHours());
  return {
    date: new Intl.DateTimeFormat(i18n.language, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }).format(now),
    greeting:
      name === undefined ? t('home.greeting', { part }) : t('home.greetingNamed', { part, name }),
  };
}
