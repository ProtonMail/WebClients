import { useState } from 'react';

import { c } from 'ttag';

import { useOrganization } from '@proton/account/organization/hooks';
import { useUser } from '@proton/account/user/hooks';
import { Button } from '@proton/atoms/Button/Button';
import SettingsParagraph from '@proton/components/containers/account/SettingsParagraph';
import SettingsSectionWide from '@proton/components/containers/account/SettingsSectionWide';
import { getIsLumoOrganizationAdmin } from '@proton/lumo-plans/lumoPlanState';
import { ApiTokenUsageChart } from '@proton/lumo-usage/ApiTokenUsageChart';
import {
    type UsagePeriod,
    getCostLabel,
    getPeriodDates,
    getSourceUsageDays,
    sumUsage,
} from '@proton/lumo-usage/apiUsage';
import { isLumoApiUsage, isTranslateUsage } from '@proton/lumo-usage/productUsage';
import { USAGE_TOKEN_SERIES } from '@proton/lumo-usage/tokenSeries';
import { formatTokenCount } from '@proton/lumo-usage/usageFormat';
import { useApiUsageSummary } from '@proton/lumo-usage/useApiUsageSummary';
import { APPS, LUMO_APP_NAME, LUMO_SHORT_APP_NAME, TRANSLATE_APP_NAME } from '@proton/shared/lib/constants';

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

type ApiUsageApp = typeof APPS.PROTONLUMO | typeof APPS.PROTONTRANSLATE;

const getIntro = (app: ApiUsageApp, isOrganizationAdmin: boolean) => {
    if (app === APPS.PROTONTRANSLATE) {
        return isOrganizationAdmin
            ? c('Info')
                  .t`Calls to the ${TRANSLATE_APP_NAME} API by your organization. They're paid from the same credits as the ${LUMO_SHORT_APP_NAME} API.`
            : c('Info')
                  .t`Your calls to the ${TRANSLATE_APP_NAME} API. They're paid from the same credits as the ${LUMO_SHORT_APP_NAME} API.`;
    }
    return isOrganizationAdmin
        ? c('Info').t`Calls to the ${LUMO_APP_NAME} API by your organization.`
        : c('Info').t`Your calls to the ${LUMO_APP_NAME} API.`;
};

/**
 * Usage of one product's API: Lumo's or Translate's, which are recorded and billed together and picked apart here.
 * An organization's admins see the whole organization's usage, everyone else their own.
 */
const ApiUsageSection = ({ app }: { app: ApiUsageApp }) => {
    const [user] = useUser();
    const [organization] = useOrganization();
    // The same check as Lumo's own usage page, so both ask for the same scope
    const isOrganizationAdmin = getIsLumoOrganizationAdmin(user, organization);
    const { dates, rows, isLoading, error } = useApiUsageSummary(isOrganizationAdmin ? 'organization' : 'self');
    const [period, setPeriod] = useState<UsagePeriod>('last-30-days');

    const periodDates = getPeriodDates(dates, period);
    const periodRows = rows
        .filter(
            (row) =>
                (app === APPS.PROTONTRANSLATE ? isTranslateUsage(row) : isLumoApiUsage(row)) &&
                periodDates.includes(row.Date)
        )
        // Every row left is a call to this product's API, which the chart draws as API usage whatever its client
        // type: Translate API calls have their own, which Lumo's dashboard doesn't count as API usage
        .map((row) => ({ ...row, ClientType: 'api' }));
    const totals = sumUsage(periodRows);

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
                    <Metric label={c('Label').t`Credits used`} value={getCostLabel(totals.cost)} />
                    <Metric label={c('Label').t`Input tokens`} value={formatTokenCount(totals.inputTokens)} />
                    <Metric label={c('Label').t`Output tokens`} value={formatTokenCount(totals.outputTokens)} />
                </div>
                <ApiTokenUsageChart
                    days={getSourceUsageDays(periodRows, periodDates)}
                    series={USAGE_TOKEN_SERIES.api}
                    formatBalance={getCostLabel}
                />
            </>
        );
    };

    return (
        <SettingsSectionWide>
            <SettingsParagraph>{getIntro(app, isOrganizationAdmin)}</SettingsParagraph>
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
        </SettingsSectionWide>
    );
};

export default ApiUsageSection;
