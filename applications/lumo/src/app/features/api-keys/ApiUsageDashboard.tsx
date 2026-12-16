import { type ComponentProps, useState } from 'react';

import { c } from 'ttag';

import { usePaymentStatus } from '@proton/account/paymentStatus/hooks';
import { useConfig } from '@proton/app-context/useConfig';
import { Button } from '@proton/atoms/Button/Button';
import useModalState from '@proton/components/components/modalTwo/useModalState';
import Option from '@proton/components/components/option/Option';
import SelectTwo from '@proton/components/components/selectTwo/SelectTwo';
import { LumoCreditsModal } from '@proton/payments-ui/ui/containers/LumoCreditsModal';
import type { LumoCreditAutoTopUpStatus } from '@proton/payments/core/api/lumoCredit';

import { LumoIcon } from '../../components/LumoIcon/LumoIcon';
import { useDebugApiCreditBalance, useDebugApiEmptyUsage } from '../../services/apiUsageDebugStore';
import { type ApiTokenPricingModelId, formatCredits } from '../api-docs/apiTokenPricing';
import { ApiBalanceSettingsModal, getAutoTopUpSummary } from './ApiBalanceSettingsModal';
import { ApiPayAsYouGoCard } from './ApiPayAsYouGoCard';
import { ApiTokenUsageChart } from './ApiTokenUsageChart';
import { ApiTokenUsageLegend, USAGE_TOKEN_SERIES, getSwatchClassName, getSwatchStyle } from './ApiTokenUsageLegend';
import { ApiUsageMembers } from './ApiUsageMembers';
import { ApiUsageMetricCard } from './ApiUsageMetricCard';
import { ApiUsageModelStats } from './ApiUsageModelStats';
import { formatTokenCount, getBalanceEstimate, getSpendingLimitSummary } from './apiKeysHelpers';
import {
    type UsagePeriod,
    type UsageRow,
    type UsageSource,
    filterUsageRows,
    getAverageDailySpend,
    getCostLabel,
    getPeriodDates,
    getShownModelUsage,
    getSourceUsageDays,
    getUsageCsv,
    getUsageSourceLabel,
    isChatHiddenByModelFilter,
    shouldShowChatUsage,
    sumUsage,
} from './apiUsage';
import { useApiUsageSummary } from './useApiUsageSummary';
import { useLumoCredits } from './useLumoCredits';

const downloadUsageCsv = (csv: string, lastDate: string | undefined) => {
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `lumo-api-usage-${lastDate ?? 'export'}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
};

const InputTokensFigure = ({ tokens, caption, hatched }: { tokens: number; caption: string; hatched: boolean }) => (
    <span className="flex flex-column gap-0.5">
        {formatTokenCount(tokens)}
        <span
            className={`${getSwatchClassName(hatched)} inline-flex items-center gap-1 lumo-label-small lumo-color-glyph`}
            style={getSwatchStyle('neutral')}
        >
            {caption}
        </span>
    </span>
);

const ApiUsageOverviewContent = ({
    rows,
    dates,
    selectedModel,
    setSelectedModel,
    selectedSource,
    setSelectedSource,
    showChatUsage,
}: {
    rows: UsageRow[];
    dates: string[];
    selectedModel: 'all' | ApiTokenPricingModelId;
    setSelectedModel: (model: 'all' | ApiTokenPricingModelId) => void;
    selectedSource: 'all' | UsageSource;
    setSelectedSource: (source: 'all' | UsageSource) => void;
    showChatUsage: boolean;
}) => {
    const filteredRows = filterUsageRows(rows, selectedSource, selectedModel);
    const totals = sumUsage(filteredRows);
    const series = USAGE_TOKEN_SERIES[showChatUsage ? selectedSource : 'api'];
    return (
        <div className="api-usage-overview-content flex flex-column flex-nowrap gap-7">
            <div className="flex flex-column gap-2">
                <div className="flex flex-wrap gap-2">
                    {showChatUsage && (
                        <fieldset className="api-usage-model-filter m-0 api-usage-model-filter--sources flex items-center gap-0.5 radius-8 lumo-bg-control-fill">
                            <legend className="sr-only">{c('collider_2025: Label')
                                .t`Filter token usage by source`}</legend>
                            {(['all', 'api', 'chat'] as const).map((source) => (
                                <button
                                    key={source}
                                    type="button"
                                    aria-pressed={selectedSource === source}
                                    onClick={() => setSelectedSource(source)}
                                >
                                    {getUsageSourceLabel(source)}
                                </button>
                            ))}
                        </fieldset>
                    )}
                    <fieldset className="api-usage-model-filter m-0 flex items-center gap-0.5 radius-8 lumo-bg-control-fill">
                        <legend className="sr-only">{c('collider_2025: Label').t`Filter token usage by model`}</legend>
                        {(['all', 'lumo-lite', 'lumo-max'] as const).map((model) => (
                            <button
                                key={model}
                                type="button"
                                aria-pressed={selectedModel === model}
                                onClick={() => setSelectedModel(model)}
                            >
                                {model === 'all' ? c('collider_2025: Label').t`All models` : model}
                            </button>
                        ))}
                    </fieldset>
                </div>
                {isChatHiddenByModelFilter(rows, selectedModel, selectedSource) && (
                    <p className="m-0 lumo-body-small lumo-color-glyph-mid">
                        {c('collider_2025: Info')
                            .t`Some chat usage isn't broken down by model, so it's left out of the figures below. Select All models to include it.`}
                    </p>
                )}
            </div>

            <div className="api-usage-metrics gap-2.5">
                <ApiUsageMetricCard
                    icon="Coins"
                    label={c('collider_2025: Label').t`Balance used`}
                    value={getCostLabel(totals.cost)}
                    hint={c('collider_2025: Info').t`Estimated spend`}
                />
                <ApiUsageMetricCard
                    icon="ArrowDownToLine"
                    label={c('collider_2025: Label').t`Input tokens`}
                    value={
                        <span className="api-usage-metric__figures">
                            <InputTokensFigure
                                tokens={totals.uncachedInputTokens}
                                caption={c('collider_2025: Label (input tokens)').t`uncached`}
                                hatched={false}
                            />
                            <InputTokensFigure
                                tokens={totals.cachedInputTokens}
                                caption={c('collider_2025: Label (input tokens)').t`cached`}
                                hatched
                            />
                        </span>
                    }
                    hint={c('collider_2025: Info').t`Prompts and context`}
                />
                <ApiUsageMetricCard
                    icon="ArrowUpFromLine"
                    label={c('collider_2025: Label').t`Output tokens`}
                    value={formatTokenCount(totals.outputTokens)}
                    hint={c('collider_2025: Info').t`Model responses`}
                />
            </div>

            <section className="api-usage-chart-card bg-transparent p-0">
                <div className="api-usage-chart-header flex flex-column items-stretch justify-space-between gap-4 mb-4 md:flex-row md:items-start">
                    <div>
                        <h4 className="m-0 lumo-label-small lumo-color-glyph">{c('collider_2025: Title')
                            .t`Token usage`}</h4>
                        <p className="m-0 mt-1 lumo-body-small lumo-color-glyph-mid">
                            {c('collider_2025: Info').t`Daily usage by source and token type`}
                        </p>
                        <p className="m-0 lumo-body-small lumo-color-glyph-mid">
                            {c('collider_2025: Info').t`Days are in UTC.`}
                        </p>
                    </div>
                    <ApiTokenUsageLegend series={series} />
                </div>
                <div className="api-usage-main-chart">
                    <ApiTokenUsageChart
                        days={getSourceUsageDays(filteredRows, dates)}
                        series={series}
                        formatBalance={getCostLabel}
                    />
                </div>
            </section>

            <div className="api-usage-models-grid gap-2.5">
                {getShownModelUsage(filteredRows, selectedModel).map((usage) => (
                    <ApiUsageModelStats key={usage.model} usage={usage} />
                ))}
            </div>
        </div>
    );
};

const ApiUsageOverview = ({
    hasAnyUsage,
    isLoading,
    error,
    ...contentProps
}: ComponentProps<typeof ApiUsageOverviewContent> & {
    hasAnyUsage: boolean;
    isLoading: boolean;
    error: boolean;
}) => {
    if (isLoading) {
        return <p className="m-0 lumo-body-small lumo-color-glyph-mid">{c('collider_2025: Info').t`Loading usage…`}</p>;
    }

    if (error) {
        return (
            <p className="m-0 lumo-body-small lumo-color-glyph-mid">{c('collider_2025: Error')
                .t`Could not load usage.`}</p>
        );
    }

    if (!hasAnyUsage) {
        return (
            <div className="api-usage-empty p-6 flex flex-column items-center justify-center border radius-12 text-center lumo-bg-control-fill">
                <span className="api-usage-empty__icon flex items-center justify-center mb-3 radius-full lumo-color-glyph-brand-text lumo-bg-control-fill">
                    <LumoIcon name="Activity" size={20} />
                </span>
                <h4 className="m-0 lumo-label-small lumo-color-glyph">{c('collider_2025: Title')
                    .t`No API usage yet`}</h4>
                <p className="m-0 mt-1 lumo-body-small lumo-color-glyph-mid">
                    {c('collider_2025: Info').t`Usage data will appear here after the first API request.`}
                </p>
            </div>
        );
    }

    return <ApiUsageOverviewContent {...contentProps} />;
};

const ApiUsageHeader = ({ showBalance }: { showBalance: boolean }) => (
    <header className="min-w-0 pb-3">
        <h2 className="api-usage-dashboard__title m-0 mb-1 lumo-headline-small lumo-color-glyph">
            {showBalance ? c('collider_2025: Title').t`API usage & balance` : c('collider_2025: Title').t`API usage`}
        </h2>
        <p className="api-usage-dashboard__subtitle m-0 lumo-body-medium lumo-color-glyph-mid">
            {showBalance
                ? c('collider_2025: Info').t`Monitor your API balance, tokens, and spending controls.`
                : c('collider_2025: Info').t`Monitor your API token usage.`}
        </p>
    </header>
);

const getBalanceStatus = (balance: number) => {
    if (balance <= 0) {
        return 'empty';
    }
    return balance < 5 ? 'low' : 'available';
};

const getBalanceStatusMessage = (status: 'empty' | 'low', canTopUp: boolean) => {
    if (status === 'empty') {
        return canTopUp
            ? c('collider_2025: Status').t`API requests are paused. Top up your balance to resume requests.`
            : c('collider_2025: Status').t`API requests are paused.`;
    }
    return canTopUp
        ? c('collider_2025: Status').t`Your API balance is running low. Top up your balance to avoid interruptions.`
        : c('collider_2025: Status').t`Your API balance is running low.`;
};

const ApiBalanceStatusMessage = ({ balance, canTopUp }: { balance: number; canTopUp: boolean }) => {
    const status = getBalanceStatus(balance);
    if (status === 'available') {
        return null;
    }

    const message = getBalanceStatusMessage(status, canTopUp);

    return (
        <output
            className={`api-usage-balance-status py-2 px-3 lumo-color-glyph api-usage-balance-status--${status} flex flex-nowrap items-center gap-2 radius-12 lumo-body-small`}
        >
            <LumoIcon name={status === 'empty' ? 'Pause' : 'TriangleExclamationPoint'} size={14} className="shrink-0" />
            {message}
        </output>
    );
};

const getAutoTopUpReasonMessage = (reason: string | undefined) => {
    if (reason === 'PaymentFailed') {
        return c('collider_2025: Status').t`The last payment did not go through.`;
    }
    if (reason === 'NoAutopay') {
        return c('collider_2025: Status').t`Automatic payments are off for your payment method.`;
    }
    return undefined;
};

const getAutoTopUpTitle = (enabled: boolean, status: LumoCreditAutoTopUpStatus | undefined) => {
    if (status === 'Failed') {
        return c('collider_2025: Title').t`Automatic top-up failed`;
    }
    if (status === 'Paused') {
        return c('collider_2025: Title').t`Automatic top-up paused`;
    }
    return enabled
        ? c('collider_2025: Title').t`Automatic top-up enabled`
        : c('collider_2025: Title').t`Automatic top-up off`;
};

const getAutoTopUpStatusMessage = (status: LumoCreditAutoTopUpStatus, canManageBalance: boolean) => {
    if (status === 'Failed') {
        return canManageBalance
            ? c('collider_2025: Status')
                  .t`Automatic top-up failed. Update your payment method to resume automatic top-ups.`
            : c('collider_2025: Status').t`Automatic top-up failed.`;
    }
    return canManageBalance
        ? c('collider_2025: Status').t`Automatic top-up paused. Update your payment method to resume automatic top-ups.`
        : c('collider_2025: Status').t`Automatic top-up paused.`;
};

const ApiAutoTopUpStatusMessage = ({
    status,
    reason,
    canManageBalance,
}: {
    status: LumoCreditAutoTopUpStatus;
    reason: string | undefined;
    canManageBalance: boolean;
}) => {
    const reasonMessage = getAutoTopUpReasonMessage(reason);
    return (
        <output className="api-usage-balance-status py-2 px-3 lumo-color-glyph api-usage-balance-status--low flex flex-nowrap items-center gap-2 radius-12 lumo-body-small">
            <LumoIcon name="TriangleExclamationPoint" size={14} className="shrink-0" />
            <span>
                {getAutoTopUpStatusMessage(status, canManageBalance)}
                {reasonMessage && ` ${reasonMessage}`}
            </span>
        </output>
    );
};

const ApiBalanceCard = ({
    balance,
    isBalanceLoading,
    credits,
    averageDailySpend,
    canManageBalance,
    canChargeAutoTopUp,
    showAutoTopUp,
    topUpDisabled,
    onTopUp,
    canTopUp,
}: {
    balance: number | undefined;
    isBalanceLoading: boolean;
    credits: ReturnType<typeof useLumoCredits>;
    averageDailySpend: number;
    canManageBalance: boolean;
    canChargeAutoTopUp: boolean;
    showAutoTopUp: boolean;
    topUpDisabled: boolean;
    onTopUp: () => void;
    canTopUp: boolean;
}) => {
    const { settings, spent, autoTopUpStatus } = credits;
    const { autoTopUp, spendingLimit } = settings;
    const [settingsModalProps, setSettingsModalOpen, renderSettingsModal] = useModalState();

    const spendingLimitSummary = getSpendingLimitSummary(spent, autoTopUp, spendingLimit);

    return (
        <section
            className="api-usage-balance-card flex flex-column overflow-hidden border radius-16 lumo-bg-panel"
            aria-labelledby="api-usage-balance-label"
        >
            <div className="api-usage-balance-card__main flex flex-column gap-4">
                <div className="flex items-center justify-space-between gap-4 *:min-size-auto">
                    <div className="api-usage-credit-balance flex-1 flex flex-column items-start gap-1">
                        <h3 id="api-usage-balance-label" className="lumo-title-medium">
                            {c('collider_2025: Label').t`Remaining balance`}
                        </h3>
                        {balance === undefined ? (
                            <p className="m-0 lumo-body-small lumo-color-glyph-mid">
                                {isBalanceLoading
                                    ? c('collider_2025: Info').t`Loading balance…`
                                    : c('collider_2025: Info').t`Balance unavailable`}
                            </p>
                        ) : (
                            <>
                                <span className="api-usage-balance-amount">{formatCredits(balance)}</span>
                                <p className="m-0 lumo-body-small lumo-color-glyph-mid">
                                    {getBalanceEstimate(balance, averageDailySpend)}
                                </p>
                            </>
                        )}
                    </div>
                    {canTopUp && (
                        <Button color="norm" className="shrink-0" disabled={topUpDisabled} onClick={onTopUp}>
                            {c('collider_2025: Action').t`Top up balance`}
                        </Button>
                    )}
                </div>
                {balance !== undefined && <ApiBalanceStatusMessage balance={balance} canTopUp={canTopUp} />}
                {showAutoTopUp && autoTopUpStatus && (
                    <ApiAutoTopUpStatusMessage
                        status={autoTopUpStatus}
                        reason={credits.autoTopUpReason}
                        canManageBalance={canManageBalance}
                    />
                )}
            </div>

            {showAutoTopUp && (
                <div className="api-usage-balance-card__settings border-top lumo-border lumo-bg-control-fill py-5 api-usage-balance-row flex items-center gap-4 *:min-size-auto">
                    <span className="api-usage-balance-row__icon relative flex flex-none items-center justify-center border radius-12 lumo-color-glyph lumo-bg-panel">
                        <LumoIcon name="RefreshCw" size={18} />
                        {autoTopUp.enabled && !autoTopUpStatus && (
                            <span className="api-usage-balance-row__badge lumo-bg-signal-success absolute flex items-center justify-center radius-full">
                                <LumoIcon name="Check" size={10} strokeWidth={3} />
                            </span>
                        )}
                    </span>
                    <div className="flex flex-column gap-1 flex-1">
                        <strong className="lumo-color-glyph">
                            {getAutoTopUpTitle(autoTopUp.enabled, autoTopUpStatus)}
                        </strong>
                        {(autoTopUp.enabled || canManageBalance) && (
                            <span className="lumo-body-small lumo-color-glyph-mid">
                                {autoTopUp.enabled
                                    ? getAutoTopUpSummary(autoTopUp)
                                    : c('collider_2025: Info').t`Keep API requests running when your balance gets low.`}
                            </span>
                        )}
                        {spendingLimitSummary && (
                            <span
                                className={
                                    spendingLimitSummary.isLimitReached
                                        ? 'lumo-label-medium lumo-color-signal-danger'
                                        : 'lumo-body-small lumo-color-glyph-mid'
                                }
                            >
                                {spendingLimitSummary.text}
                            </span>
                        )}
                    </div>
                    {canManageBalance && !credits.loading && !credits.error && (
                        <Button
                            color="weak"
                            className="shrink-0"
                            aria-label={c('collider_2025: Action').t`Manage automatic top-up and spending limit`}
                            onClick={() => setSettingsModalOpen(true)}
                        >
                            {c('collider_2025: Action').t`Manage`}
                        </Button>
                    )}
                </div>
            )}

            {renderSettingsModal && (
                <ApiBalanceSettingsModal
                    {...settingsModalProps}
                    settings={settings}
                    balance={balance}
                    spent={spent}
                    canChargeAutoTopUp={canChargeAutoTopUp}
                    onSave={credits.saveSettings}
                />
            )}
        </section>
    );
};

export const ApiUsageDashboard = ({
    isOrgAdmin,
    showBalance,
    canManageBalance = true,
    canChargeAutoTopUp = true,
    showAutoTopUp = false,
    canTopUp = true,
    isChatBilled = false,
}: {
    isOrgAdmin: boolean;
    showBalance: boolean;
    canManageBalance?: boolean;
    canChargeAutoTopUp?: boolean;
    showAutoTopUp?: boolean;
    canTopUp?: boolean;
    isChatBilled?: boolean;
}) => {
    const { APP_NAME } = useConfig();
    const [paymentStatus, paymentStatusLoading] = usePaymentStatus();
    const lumoCredits = useLumoCredits(showBalance);
    const [creditModalProps, setCreditModalOpen, renderCreditModal] = useModalState();
    const creditBalanceOverride = useDebugApiCreditBalance();
    const emptyUsageEnabled = useDebugApiEmptyUsage();
    const displayedCreditBalance = creditBalanceOverride ?? lumoCredits.balance;
    const [usagePeriod, setUsagePeriod] = useState<UsagePeriod>('last-30-days');
    const usageSummary = useApiUsageSummary(isOrgAdmin ? 'organization' : 'self');
    const usageRows = emptyUsageEnabled ? [] : usageSummary.rows;
    const periodDates = getPeriodDates(usageSummary.dates, usagePeriod);
    const periodRows = usageRows.filter((row) => periodDates.includes(row.Date));
    const [selectedModel, setSelectedModel] = useState<'all' | ApiTokenPricingModelId>('all');
    const [selectedSource, setSelectedSource] = useState<'all' | UsageSource>('all');
    const exportRows = filterUsageRows(periodRows, selectedSource, selectedModel);
    const periodLabel = {
        'last-7-days': c('collider_2025: Date range').t`Last 7 days`,
        'last-30-days': c('collider_2025: Date range').t`Last 30 days`,
        'previous-30-days': c('collider_2025: Date range').t`Previous 30 days`,
        'last-90-days': c('collider_2025: Date range').t`Last 90 days`,
    }[usagePeriod];
    const recentDates = getPeriodDates(usageSummary.dates, 'last-30-days');
    const averageDailySpend = getAverageDailySpend(
        usageRows.filter((row) => recentDates.includes(row.Date)),
        recentDates.length
    );

    return (
        <section
            className="api-usage-dashboard flex flex-column gap-4 w-full min-w-0"
            aria-label={c('collider_2025: Title').t`API usage dashboard`}
        >
            <ApiUsageHeader showBalance={showBalance} />
            {showBalance && (
                <div className="api-usage-account-grid gap-4">
                    <ApiBalanceCard
                        balance={displayedCreditBalance}
                        isBalanceLoading={lumoCredits.loading}
                        credits={lumoCredits}
                        averageDailySpend={averageDailySpend}
                        canManageBalance={canManageBalance}
                        canChargeAutoTopUp={canChargeAutoTopUp}
                        showAutoTopUp={showAutoTopUp}
                        topUpDisabled={paymentStatusLoading || !paymentStatus}
                        onTopUp={() => setCreditModalOpen(true)}
                        canTopUp={canTopUp}
                    />
                    <ApiPayAsYouGoCard />
                </div>
            )}

            <section className="api-usage-overview-section w-full min-w-0 border radius-16 lumo-bg-panel">
                <div className="api-usage-period-row flex flex-column items-stretch justify-space-between gap-4 md:flex-row md:items-center">
                    <div>
                        <h3 className="m-0 lumo-title-medium lumo-color-glyph">{c('collider_2025: Title').t`Usage`}</h3>
                        <p className="m-0 mt-1 lumo-body-small lumo-color-glyph-mid">
                            {c('collider_2025: Info').t`Review token usage and balance deductions over time.`}
                        </p>
                    </div>
                    <div className="api-usage-period-actions flex items-center gap-2">
                        <Button
                            color="weak"
                            className="flex flex-nowrap items-center gap-2 shrink-0"
                            disabled={exportRows.length === 0}
                            onClick={() => downloadUsageCsv(getUsageCsv(exportRows, periodDates), periodDates.at(-1))}
                        >
                            <LumoIcon name="ArrowDownToLine" size={16} />
                            {c('collider_2025: Action').t`Export CSV`}
                        </Button>
                        <SelectTwo
                            className="api-usage-period"
                            value={usagePeriod}
                            onValue={(value) => setUsagePeriod(value as UsagePeriod)}
                            aria-label={c('collider_2025: Label').t`Usage period`}
                            fullWidth={false}
                        >
                            <Option value="last-7-days" title={c('collider_2025: Date range').t`Last 7 days`} />
                            <Option value="last-30-days" title={c('collider_2025: Date range').t`Last 30 days`} />
                            <Option
                                value="previous-30-days"
                                title={c('collider_2025: Date range').t`Previous 30 days`}
                            />
                            <Option value="last-90-days" title={c('collider_2025: Date range').t`Last 90 days`} />
                        </SelectTwo>
                    </div>
                </div>
                <ApiUsageOverview
                    rows={periodRows}
                    hasAnyUsage={usageRows.length > 0}
                    showChatUsage={shouldShowChatUsage(isChatBilled, usageRows)}
                    dates={periodDates}
                    selectedModel={selectedModel}
                    setSelectedModel={setSelectedModel}
                    selectedSource={selectedSource}
                    setSelectedSource={setSelectedSource}
                    isLoading={usageSummary.isLoading}
                    error={usageSummary.error}
                />
            </section>

            {isOrgAdmin && (
                <section className="api-usage-members-section w-full min-w-0 border radius-16 lumo-bg-panel">
                    <ApiUsageMembers
                        from={periodDates[0]}
                        to={periodDates.at(-1)}
                        periodLabel={periodLabel}
                        billedClientTypes={usageSummary.billedClientTypes}
                        isUsageSummaryLoading={usageSummary.isLoading}
                        isUsageSummaryError={usageSummary.error}
                    />
                </section>
            )}

            {canTopUp && renderCreditModal && paymentStatus && (
                <LumoCreditsModal
                    app={APP_NAME}
                    paymentStatus={paymentStatus}
                    onSuccess={lumoCredits.waitForBalanceIncrease}
                    formatCredits={formatCredits}
                    {...creditModalProps}
                />
            )}
        </section>
    );
};
