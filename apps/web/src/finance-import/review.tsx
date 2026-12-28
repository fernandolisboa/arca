import type { FeudoLineStatus, FeudoPreview, FeudoSummary } from '@arca/api-contract/client';
import { StatusChip, cardClass } from '@arca/ui';
import { type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from '@tanstack/react-router';
import { CountryField } from '../forms/country-field.js';
import { SelectField } from '../forms/select-field.js';
import { TextField } from '../forms/text-field.js';
import { textLinkClass } from '../forms/text-link.js';
import { PageColumns } from '../page.js';
import { useNames } from '../questions/editors.js';
import { formatAmount, formatDateValue } from '../questions/format.js';
import {
  type Choices,
  type IncomeChoice,
  type PositionChoice,
  addNew,
  isChosen,
  leaveOut,
  positionNames,
  retargetIncome,
  retargetPosition,
  tally,
} from './choices.js';

type Position = FeudoSummary['positions'][number];
type Category = FeudoPreview['incomes'][number]['category'];

const categoryKeys = {
  'income.salary': 'salary',
  'income.self-employed': 'selfEmployed',
  'income.profit-distribution': 'profitDistribution',
  'income.benefits': 'benefits',
  'income.yields': 'yields',
  'income.rent-received': 'rentReceived',
  'income.other': 'other',
} as const satisfies Record<Category, string>;

const tones = { new: 'unknown', update: 'ok', unchanged: 'unknown' } as const;
type Explained = Exclude<FeudoLineStatus, keyof typeof tones>;
const isToned = (status: FeudoLineStatus): status is keyof typeof tones => status in tones;

// The values of the two fields whose options have their own labels.
const liquidChoices = ['unknown', 'yes', 'no'] as const;
const incomeKindChoices = ['active', 'passive'] as const;

const incomesQuestion = { question: 'incomes' };

const lineGrid = 'grid grid-cols-[minmax(0,1fr)] gap-4 p-4 lg:grid-cols-2 lg:gap-6';
// Side by side only where the column is wide enough to show each field's choices whole.
const pairGrid = 'grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-3';

function Section({
  title,
  empty,
  children,
}: {
  readonly title: string;
  readonly empty: string | undefined;
  readonly children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className="font-display text-lead">{title}</h3>
      {empty === undefined ? (
        <ul className="flex flex-col gap-3">{children}</ul>
      ) : (
        <p className="text-muted">{empty}</p>
      )}
    </section>
  );
}

function Line({
  title,
  amount,
  status,
  facts,
  children,
}: {
  readonly title: string;
  readonly amount: string | undefined;
  readonly status: FeudoLineStatus;
  readonly facts: readonly string[];
  readonly children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <li className={cardClass} aria-label={title}>
      <div className={lineGrid}>
        <div className="flex min-w-0 flex-col items-start gap-1">
          <p className="font-medium break-words">{title}</p>
          {amount !== undefined && <p className="font-display text-lead">{amount}</p>}
          {facts.map((fact) => (
            <p key={fact} className="text-small text-muted">
              {fact}
            </p>
          ))}
          {isToned(status) ? (
            <StatusChip tone={tones[status]} label={t(`feudoImport.status.${status}`)} />
          ) : (
            // A sentence, not a chip: it says why the line is not saved as it is.
            <p className="rounded-control bg-warn-bg px-3 py-2 text-small text-warn-ink">
              {t(`feudoImport.status.${status satisfies Explained}`)}
            </p>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-3">{children}</div>
      </div>
    </li>
  );
}

/** The file's lines beside what the case has, each with what to do about it. */
export function Review({
  summary,
  preview,
  incomesProposedByOther,
  choices,
  countries,
  onChange,
  save,
  another,
}: {
  readonly summary: FeudoSummary;
  readonly preview: FeudoPreview;
  readonly incomesProposedByOther: boolean;
  readonly choices: Choices;
  readonly countries: readonly string[];
  readonly onChange: (choices: Choices) => void;
  /** The save button, beside the lines on a wide screen and after them on a narrow one. */
  readonly save: ReactNode;
  /** The field that opens another file. */
  readonly another: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const names = useNames();
  const money = (amount: { readonly amount: string; readonly currency: string }) =>
    formatAmount(amount, i18n.language);
  const date = (value: string) => formatDateValue(value, i18n.language);
  const assetKind = (kind: string) => t('questions.choice.assetKind', { value: kind });
  const incomeKind = (kind: string) => t(`feudoImport.${kind === 'active' ? 'active' : 'passive'}`);
  const labels = positionNames(summary.positions);
  const positions = new Map(summary.positions.map((line) => [line.reference, line]));
  const incomes = new Map(summary.incomes.map((line) => [line.category, line]));
  const setPosition = (reference: string, choice: PositionChoice) => {
    onChange({ ...choices, positions: new Map(choices.positions).set(reference, choice) });
  };
  const setIncome = (category: string, choice: IncomeChoice) => {
    onChange({ ...choices, incomes: new Map(choices.incomes).set(category, choice) });
  };
  const title = (position: Position) => {
    const label = labels.get(position.reference);
    return typeof label === 'string' ? label : t('feudoImport.account', { number: label ?? 0 });
  };
  const counts = tally(choices);

  const side = (
    <>
      <section className={`${cardClass} flex flex-col gap-3 p-4`}>
        <h3 className="font-display text-lead">{t('feudoImport.summary.title')}</h3>
        <p>{t('feudoImport.summary.count', { count: counts.chosen })}</p>
        {counts.undecided > 0 && (
          <p className="text-warn-ink">
            {t('feudoImport.summary.undecided', { count: counts.undecided })}
          </p>
        )}
        <p className="text-small text-muted">
          {t('feudoImport.generatedAt', { date: date(summary.generatedAt.slice(0, 10)) })}
        </p>
        <div className="hidden flex-col gap-3 lg:flex">{save}</div>
        {another}
      </section>
      <section className={`${cardClass} flex flex-col gap-2 p-4`}>
        <h3 className="font-display text-lead">{t('feudoImport.current.title')}</h3>
        <h4 className="font-medium">{t('feudoImport.current.assets')}</h4>
        {preview.assets.length === 0 ? (
          <p className="text-muted">{t('feudoImport.current.none')}</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {preview.assets.map((asset) => (
              <li key={asset.id}>
                {t('feudoImport.current.asset', {
                  kind: assetKind(asset.kind),
                  value: money(asset.value),
                  date: date(asset.valuedAt),
                })}
              </li>
            ))}
          </ul>
        )}
        <h4 className="font-medium">{t('feudoImport.current.incomes')}</h4>
        {preview.currentIncomes.length === 0 ? (
          <p className="text-muted">{t('feudoImport.current.none')}</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {preview.currentIncomes.map((income, index) => (
              <li key={index}>
                {t('feudoImport.current.income', {
                  kind: incomeKind(income.kind),
                  value: money(income.monthly),
                  country: names.country(income.sourceCountry),
                })}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );

  return (
    <PageColumns side={side}>
      {summary.positions.some(({ joint }) => joint) && summary.incomes.length > 0 && (
        <p className="rounded-control border border-line bg-warn-bg px-4 py-3">
          {t('feudoImport.jointIncomes')}
        </p>
      )}
      <Section
        title={t('feudoImport.positions')}
        empty={preview.positions.length === 0 ? t('feudoImport.noPositions') : undefined}
      >
        {preview.positions.map((line) => {
          const position = positions.get(line.reference);
          const choice = choices.positions.get(line.reference);
          if (position === undefined || choice === undefined) return null;
          return (
            <Line
              key={line.reference}
              title={title(position)}
              amount={line.balance === null ? undefined : money(line.balance)}
              status={line.status}
              facts={[
                [
                  t('feudoImport.kind', { value: position.kind }),
                  ...(position.joint ? [t('feudoImport.joint')] : []),
                ].join(' · '),
                t('feudoImport.readOn', { date: date(position.readOn) }),
                ...(line.stale ? [t('feudoImport.stale', { date: date(position.readOn) })] : []),
              ]}
            >
              {line.status !== 'unsupported' && (
                <SelectField
                  label={t('feudoImport.action')}
                  placeholder={t('feudoImport.choose')}
                  required
                  value={choice.target}
                  options={[
                    { value: addNew, label: t('feudoImport.addAsset') },
                    ...preview.assets.map((asset) => ({
                      value: asset.id,
                      label: t('feudoImport.updateAsset', {
                        kind: assetKind(asset.kind),
                        value: money(asset.value),
                        date: date(asset.valuedAt),
                      }),
                    })),
                    { value: leaveOut, label: t('feudoImport.skip') },
                  ]}
                  onChange={(target) => {
                    setPosition(
                      line.reference,
                      retargetPosition(choice, target, preview, position.joint),
                    );
                  }}
                />
              )}
              {isChosen(choice.target) && (
                <div className={pairGrid}>
                  <TextField
                    label={t('feudoImport.share')}
                    {...(position.joint ? { hint: t('feudoImport.shareHint') } : {})}
                    inputMode="decimal"
                    autoComplete="off"
                    required
                    pattern="100([.,]0{1,4})?|[0-9]{1,2}([.,][0-9]{1,4})?"
                    value={choice.share}
                    onChange={(event) => {
                      setPosition(line.reference, {
                        ...choice,
                        share: event.currentTarget.value,
                      });
                    }}
                  />
                  <SelectField
                    label={t('feudoImport.liquid')}
                    value={choice.liquid}
                    options={liquidChoices.map((value) => ({
                      value,
                      label: t(`feudoImport.${value}`),
                    }))}
                    onChange={(liquid) => {
                      setPosition(line.reference, {
                        ...choice,
                        liquid: liquid as PositionChoice['liquid'],
                      });
                    }}
                  />
                </div>
              )}
            </Line>
          );
        })}
      </Section>
      {incomesProposedByOther && (
        <p className="rounded-control border border-line bg-warn-bg px-4 py-3">
          {t('feudoImport.proposedByOther')}{' '}
          <Link to="/family/questions" search={incomesQuestion} className={textLinkClass}>
            {t('feudoImport.saved.questions')}
          </Link>
        </p>
      )}
      <Section
        title={t('feudoImport.incomes')}
        empty={preview.incomes.length === 0 ? t('feudoImport.noIncomes') : undefined}
      >
        {preview.incomes.map((line) => {
          const income = incomes.get(line.category);
          const choice = choices.incomes.get(line.category);
          if (income === undefined || choice === undefined) return null;
          return (
            <Line
              key={line.category}
              title={t(`feudoImport.category.${categoryKeys[line.category]}`)}
              amount={money(line.average)}
              status={line.status}
              facts={[
                t('feudoImport.months', {
                  count: income.months.length,
                  months: new Intl.ListFormat(i18n.language).format(income.months.map(date)),
                }),
              ]}
            >
              <SelectField
                label={t('feudoImport.action')}
                placeholder={t('feudoImport.choose')}
                required
                value={choice.target}
                options={[
                  { value: addNew, label: t('feudoImport.addIncome') },
                  ...preview.currentIncomes.map((current, index) => ({
                    value: String(index),
                    label: t('feudoImport.replaceIncome', {
                      kind: incomeKind(current.kind),
                      value: money(current.monthly),
                      country: names.country(current.sourceCountry),
                    }),
                  })),
                  { value: leaveOut, label: t('feudoImport.skip') },
                ]}
                onChange={(target) => {
                  setIncome(line.category, retargetIncome(choice, target, preview, line));
                }}
              />
              {isChosen(choice.target) && (
                <>
                  <div className={pairGrid}>
                    <SelectField
                      label={t('feudoImport.incomeKind')}
                      placeholder={t('feudoImport.choose')}
                      required
                      value={choice.kind}
                      options={incomeKindChoices.map((value) => ({
                        value,
                        label: incomeKind(value),
                      }))}
                      onChange={(kind) => {
                        setIncome(line.category, { ...choice, kind });
                      }}
                    />
                    <TextField
                      label={t('feudoImport.monthly')}
                      hint={t('feudoImport.fileAverage', { value: money(line.average) })}
                      inputMode="decimal"
                      autoComplete="off"
                      required
                      value={choice.monthly}
                      onChange={(event) => {
                        setIncome(line.category, {
                          ...choice,
                          monthly: event.currentTarget.value,
                        });
                      }}
                    />
                  </div>
                  <CountryField
                    label={t('feudoImport.country')}
                    placeholder={t('feudoImport.choose')}
                    value={choice.sourceCountry}
                    groups={[{ options: names.countryOptions(countries) }]}
                    onChange={(sourceCountry) => {
                      setIncome(line.category, { ...choice, sourceCountry });
                    }}
                  />
                </>
              )}
            </Line>
          );
        })}
      </Section>
      <div className="flex flex-col gap-3 lg:hidden">{save}</div>
    </PageColumns>
  );
}
