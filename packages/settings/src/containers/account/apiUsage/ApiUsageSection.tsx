import { useState } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { ApiTokenUsageChart } from '@proton/lumo-usage/ApiTokenUsageChart';
import {
    type UsagePeriod,
    getCostLabel,
    getPeriodDates,
    getSourceUsageDays,
    sumUsage,
} from '@proton/lumo-usage/apiUsage';
import {
    TRANSLATE_CHARACTER_SERIES,
    type TokenSeries,
    USAGE_TOKEN_SERIES,
    getSwatchStyle,
} from '@proton/lumo-usage/tokenSeries';
import { formatTokenCount } from '@proton/lumo-usage/usageFormat';
import type { useApiUsageSummary } from '@proton/lumo-usage/useApiUsageSummary';
import { APPS, LUMO_APP_NAME, TRANSLATE_APP_NAME } from '@proton/shared/lib/constants';

import TranslatePricingCard from './TranslatePricingCard';
import { type ApiUsageApp, getAppUsage } from './apiUsageApp';

const PERIODS: UsagePeriod[] = ['last-7-days', 'last-30-days', 'last-90-days'];

const getPeriodLabel = (period: UsagePeriod) =>
    ({
        'last-7-days': c('Option').t`Last 7 days`,
        'last-30-days': c('Option').t`Last 30 days`,
        'previous-30-days': c('Option').t`Previous 30 days`,
        'last-90-days': c('Option').t`Last 90 days`,
    })[period];

const Metric = ({ label, value }: { label: string; value: string }) => (
    <div
        className="flex-1 flex flex-column gap-1 p-4 rounded-lg bg-weak min-w-custom"
        style={{ '--min-w-custom': '10em' }}
    >
        <span className="text-sm color-weak">{label}</span>
        <span className="text-2xl text-semibold">{value}</span>
    </div>
);

/**
 * Names the chart's shades. Each swatch has its name beside it, and cached input is striped as in the chart, so
 * nothing is told apart by colour alone.
 */
const UsageLegend = ({ series }: { series: TokenSeries[] }) => (
    <ul className="unstyled m-0 mb-4 flex flex-wrap gap-x-4 gap-y-1 text-sm color-weak">
        {series.map(({ key, fill, light, hatched, getLabel }) => (
            <li key={key} className="flex flex-nowrap items-center gap-2">
                <span
                    aria-hidden="true"
                    className="shrink-0 w-custom h-custom"
                    style={{
                        ...getSwatchStyle(fill, light),
                        '--w-custom': '0.625rem',
                        '--h-custom': '0.625rem',
                        // The columns' corner radius, so a swatch looks like a piece of a column
                        borderRadius: '0.125rem',
                        background: hatched
                            ? 'repeating-linear-gradient(-45deg, var(--swatch) 0 4.1px, color-mix(in srgb, var(--swatch) 45%, transparent) 4.1px 5.7px)'
                            : 'var(--swatch)',
                    }}
                />
                {getLabel()}
            </li>
        ))}
    </ul>
);

/**
 * The totals shown above the chart, credits first: they're what's paid. Translate's usage is in characters, which
 * its API reports as input tokens, with no output.
 */
const getMetrics = (app: ApiUsageApp, totals: ReturnType<typeof sumUsage>) => {
    const creditsUsed = { label: c('Label').t`Credits used`, value: getCostLabel(totals.cost) };
    if (app === APPS.PROTONTRANSLATE) {
        return [
            creditsUsed,
            { label: c('Label').t`Characters translated`, value: formatTokenCount(totals.inputTokens) },
        ];
    }
    return [
        creditsUsed,
        { label: c('Label').t`Input tokens`, value: formatTokenCount(totals.inputTokens) },
        { label: c('Label').t`Output tokens`, value: formatTokenCount(totals.outputTokens) },
    ];
};

/** The page's description: whose calls to which API the page shows */
export const getApiUsageIntro = (app: ApiUsageApp, isOrganizationAdmin: boolean) => {
    // Translate's pricing card says where its credits come from
    if (app === APPS.PROTONTRANSLATE) {
        return isOrganizationAdmin
            ? c('Info').t`Calls to the ${TRANSLATE_APP_NAME} API by your organization.`
            : c('Info').t`Your calls to the ${TRANSLATE_APP_NAME} API.`;
    }
    return isOrganizationAdmin
        ? c('Info').t`Calls to the ${LUMO_APP_NAME} API by your organization.`
        : c('Info').t`Your calls to the ${LUMO_APP_NAME} API.`;
};

/**
 * Usage of one product's API: Lumo's or Translate's. An organization's admins see the whole organization's usage, everyone else their own: the page's description says which.
 */
const ApiUsageSection = ({ app, summary }: { app: ApiUsageApp; summary: ReturnType<typeof useApiUsageSummary> }) => {
    const { dates, rows, isLoading, error } = summary;
    const [period, setPeriod] = useState<UsagePeriod>('last-30-days');

    const periodDates = getPeriodDates(dates, period);
    const periodRows = getAppUsage(rows, app)
        .filter((row) => periodDates.includes(row.Date))
        // Every row left is a call to this product's API, which the chart draws as API usage whatever its client
        // type: Translate API calls have their own, which Lumo's dashboard doesn't count as API usage
        .map((row) => ({ ...row, ClientType: 'api' }));
    const totals = sumUsage(periodRows);
    const series = app === APPS.PROTONTRANSLATE ? TRANSLATE_CHARACTER_SERIES : USAGE_TOKEN_SERIES.api;

    const getContent = () => {
        if (isLoading) {
            return <p className="m-0 color-weak">{c('Info').t`Loading usage…`}</p>;
        }
        if (error) {
            return <p className="m-0 color-danger">{c('Error').t`Usage couldn't be loaded. Try again later.`}</p>;
        }
        if (!periodRows.length) {
            return <p className="m-0 color-weak">{c('Info').t`No API calls in this period.`}</p>;
        }
        return (
            <>
                <div className="flex flex-wrap gap-4 mb-6">
                    {getMetrics(app, totals).map(({ label, value }) => (
                        <Metric key={label} label={label} value={value} />
                    ))}
                </div>
                {/* A single series is named by the metric above it */}
                {series.length > 1 && <UsageLegend series={series} />}
                <ApiTokenUsageChart
                    days={getSourceUsageDays(periodRows, periodDates)}
                    series={series}
                    formatBalance={getCostLabel}
                />
            </>
        );
    };

    return (
        <>
            {app === APPS.PROTONTRANSLATE && <TranslatePricingCard />}
            <fieldset className="m-0 p-0 border-none flex flex-wrap gap-2 mb-6">
                <legend className="sr-only">{c('Label').t`Period`}</legend>
                {PERIODS.map((option) => (
                    <Button
                        key={option}
                        size="small"
                        shape={option === period ? 'solid' : 'outline'}
                        color={option === period ? 'norm' : 'weak'}
                        aria-pressed={option === period}
                        onClick={() => setPeriod(option)}
                    >
                        {getPeriodLabel(option)}
                    </Button>
                ))}
            </fieldset>
            {getContent()}
        </>
    );
};

export default ApiUsageSection;
