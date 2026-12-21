import { c } from 'ttag';

import { useEntitlementChecksForOrgAndUser } from '@proton/account/entitlementCatalog/hooks';
import { useMember } from '@proton/account/member/hook';
import { usePaymentMethods } from '@proton/account/paymentMethods/hooks';
import { usePaymentStatus } from '@proton/account/paymentStatus/hooks';
import { useUser } from '@proton/account/user/hooks';
import { useConfig } from '@proton/app-context/useConfig';
import { Button } from '@proton/atoms/Button/Button';
import useModalState from '@proton/components/components/modalTwo/useModalState';
import SettingsSectionWide from '@proton/components/containers/account/SettingsSectionWide';
import { getBalanceEstimate, getSpendingLimitSummary } from '@proton/lumo-usage/apiKeysHelpers';
import { formatCredits } from '@proton/lumo-usage/apiTokenPricing';
import { getAverageDailySpend, getPeriodDates } from '@proton/lumo-usage/apiUsage';
import {
    canChargeAutoTopUp,
    getAutoTopUpReasonMessage,
    getAutoTopUpStatusMessage,
    getAutoTopUpSummary,
    getAutoTopUpTitle,
    getBalanceStatus,
    getBalanceStatusMessage,
    getCanBuyLumoCredits,
    getCanManageLumoBalance,
} from '@proton/lumo-usage/balanceSettings';
import { isLumoNativeMobileApp } from '@proton/lumo-usage/nativeMobileApp';
import type { useApiUsageSummary } from '@proton/lumo-usage/useApiUsageSummary';
import { useLumoCredits } from '@proton/lumo-usage/useLumoCredits';
import { LumoCreditsModal } from '@proton/payments-ui/ui/containers/LumoCreditsModal';
import { MEMBER_SUBSCRIBER } from '@proton/shared/lib/constants';
import { useFlag } from '@proton/unleash/useFlag';

import ApiBalanceSettingsModal from './ApiBalanceSettingsModal';

/**
 * The API credit balance, topping it up, and automatic top-ups. The balance is the paying user's: someone who doesn't
 * pay for the subscription can't read it.
 */
const ApiBalanceSection = ({ summary }: { summary: ReturnType<typeof useApiUsageSummary> }) => {
    const { APP_NAME } = useConfig();
    const [user] = useUser();
    const [member, isMemberLoading] = useMember();
    const [entitlements] = useEntitlementChecksForOrgAndUser();
    const [paymentMethods] = usePaymentMethods();
    const [paymentStatus, isPaymentStatusLoading] = usePaymentStatus();
    const allowPurchasingCredits = useFlag('LumoAllowPurchasingCredits');
    const showAutoTopUp = useFlag('LumoAllowAutomaticCreditTopUps');

    const isPayer = member?.Subscriber !== MEMBER_SUBSCRIBER.NON_PAYER;
    const credits = useLumoCredits(!isMemberLoading && isPayer);
    const [creditsModalProps, setCreditsModalOpen, renderCreditsModal] = useModalState();
    const [settingsModalProps, setSettingsModalOpen, renderSettingsModal] = useModalState();

    if (isMemberLoading) {
        return (
            <SettingsSectionWide>
                <p className="m-0 color-weak">{c('Info').t`Loading balance…`}</p>
            </SettingsSectionWide>
        );
    }

    if (!isPayer) {
        return (
            <SettingsSectionWide>
                <p className="m-0 color-weak">
                    {c('Info').t`Only the person who pays for the subscription can see the API balance.`}
                </p>
            </SettingsSectionWide>
        );
    }

    const { hasLumoCredits } = entitlements;
    // Store rules forbid the native apps from offering web purchases.
    const isWebPurchaseEnabled = !isLumoNativeMobileApp();
    const canManageBalance =
        isWebPurchaseEnabled && getCanManageLumoBalance({ canPay: user.canPay, member, hasLumoCredits });
    const canTopUp = isWebPurchaseEnabled && getCanBuyLumoCredits({ allowPurchasingCredits, member, hasLumoCredits });
    const { balance, spent, settings, autoTopUpStatus, autoTopUpReason } = credits;
    const recentDates = getPeriodDates(summary.dates, 'last-30-days');
    const averageDailySpend = getAverageDailySpend(
        summary.rows.filter((row) => recentDates.includes(row.Date)),
        recentDates.length
    );
    const balanceStatus = balance === undefined ? undefined : getBalanceStatus(balance);
    const spendingLimitSummary = getSpendingLimitSummary(spent, settings.autoTopUp, settings.spendingLimit);
    const autoTopUpReasonMessage = getAutoTopUpReasonMessage(autoTopUpReason);

    return (
        <SettingsSectionWide>
            <div className="flex flex-wrap items-start justify-space-between gap-4 mb-4">
                <div className="flex flex-column gap-1">
                    <span className="text-sm color-weak">{c('collider_2025: Label').t`Remaining balance`}</span>
                    {balance === undefined ? (
                        <span className="color-weak">
                            {credits.loading
                                ? c('collider_2025: Info').t`Loading balance…`
                                : c('collider_2025: Info').t`Balance unavailable`}
                        </span>
                    ) : (
                        <>
                            <span className="text-2xl text-semibold">{formatCredits(balance)}</span>
                            <span className="text-sm color-weak">{getBalanceEstimate(balance, averageDailySpend)}</span>
                        </>
                    )}
                </div>
                {canTopUp && (
                    <Button
                        color="norm"
                        disabled={isPaymentStatusLoading || !paymentStatus}
                        onClick={() => setCreditsModalOpen(true)}
                    >
                        {c('collider_2025: Action').t`Top up balance`}
                    </Button>
                )}
            </div>

            {balanceStatus && balanceStatus !== 'available' && (
                <p className={balanceStatus === 'empty' ? 'mt-0 mb-4 color-danger' : 'mt-0 mb-4 color-warning'}>
                    {getBalanceStatusMessage(balanceStatus, canTopUp)}
                </p>
            )}

            {showAutoTopUp && (
                <div className="flex flex-wrap items-center justify-space-between gap-4 pt-4 border-top border-weak">
                    <div className="flex flex-column gap-1">
                        <span className="text-semibold">
                            {getAutoTopUpTitle(settings.autoTopUp.enabled, autoTopUpStatus)}
                        </span>
                        {autoTopUpStatus ? (
                            <span className="text-sm color-warning">
                                {getAutoTopUpStatusMessage(autoTopUpStatus, canManageBalance)}
                                {autoTopUpReasonMessage && ` ${autoTopUpReasonMessage}`}
                            </span>
                        ) : (
                            <span className="text-sm color-weak">
                                {settings.autoTopUp.enabled
                                    ? getAutoTopUpSummary(settings.autoTopUp)
                                    : c('collider_2025: Info').t`Keep API requests running when your balance gets low.`}
                            </span>
                        )}
                        {spendingLimitSummary && (
                            <span
                                className={
                                    spendingLimitSummary.isLimitReached ? 'text-sm color-danger' : 'text-sm color-weak'
                                }
                            >
                                {spendingLimitSummary.text}
                            </span>
                        )}
                    </div>
                    {canManageBalance && !credits.loading && !credits.error && (
                        <Button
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
                    canChargeAutoTopUp={canChargeAutoTopUp(paymentMethods)}
                    onSave={credits.saveSettings}
                />
            )}
            {canTopUp && renderCreditsModal && paymentStatus && (
                <LumoCreditsModal
                    app={APP_NAME}
                    paymentStatus={paymentStatus}
                    onSuccess={credits.waitForBalanceIncrease}
                    formatCredits={formatCredits}
                    {...creditsModalProps}
                />
            )}
        </SettingsSectionWide>
    );
};

export default ApiBalanceSection;
