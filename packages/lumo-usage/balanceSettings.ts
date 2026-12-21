import { useState } from 'react';

import { c } from 'ttag';

import type { LumoCreditAutoTopUpStatus } from '@proton/payments/core/api/lumoCredit';
import { Autopay, PAYMENT_METHOD_TYPES } from '@proton/payments/core/constants';
import type { SavedPaymentMethod } from '@proton/payments/core/interface';
import { getApiError } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import { MEMBER_SUBSCRIBER } from '@proton/shared/lib/constants';
import type { Member } from '@proton/shared/lib/interfaces/Member';

import { getSpendingLimitSummary, parseApiAmount } from './apiKeysHelpers';
import { formatCredits } from './apiTokenPricing';

const MIN_AUTO_TOP_UP_AMOUNT = 25;
const MAX_AUTO_TOP_UP_AMOUNT = 100;
const MIN_AUTO_TOP_UP_THRESHOLD = 1;
const NOT_PRIMARY_ADMIN_CODE = 2011;
const MISSING_SCOPE_CODE = 9100;
const ACTIVE_OPERATION_CODE = 2502;

interface ApiAutoTopUpSettings {
    enabled: boolean;
    amount: number;
    threshold: number;
}

interface ApiSpendingLimitSettings {
    enabled: boolean;
    limit: number;
}

export interface ApiBalanceSettings {
    autoTopUp: ApiAutoTopUpSettings;
    spendingLimit: ApiSpendingLimitSettings;
}

/** Buying credits: only whoever pays for the subscription, and only while credit purchases are on */
export const getCanBuyLumoCredits = ({
    allowPurchasingCredits,
    member,
    hasLumoCredits,
}: {
    allowPurchasingCredits: boolean;
    member: Member | undefined;
    hasLumoCredits: boolean;
}) => allowPurchasingCredits && member?.Subscriber === MEMBER_SUBSCRIBER.PAYER && hasLumoCredits;

/** Changing automatic top-ups and the spending limit: anyone who can pay, unless they don't pay for the subscription */
export const getCanManageLumoBalance = ({
    canPay,
    member,
    hasLumoCredits,
}: {
    canPay: boolean;
    member: Member | undefined;
    hasLumoCredits: boolean;
}) => canPay && member?.Subscriber !== MEMBER_SUBSCRIBER.NON_PAYER && hasLumoCredits;

const asynchronouslyChargedMethodTypes: SavedPaymentMethod['Type'][] = [
    PAYMENT_METHOD_TYPES.CHARGEBEE_SEPA_DIRECT_DEBIT,
    PAYMENT_METHOD_TYPES.CHARGEBEE_IDEAL,
];

/** Automatic top-ups charge the default payment method straight away, which only cards and PayPal with autopay allow. */
export const canChargeAutoTopUp = (paymentMethods: SavedPaymentMethod[] = []) => {
    const defaultMethod = paymentMethods.find((method) => method.IsDefault);
    return (
        !!defaultMethod &&
        !asynchronouslyChargedMethodTypes.includes(defaultMethod.Type) &&
        (!('Autopay' in defaultMethod) || defaultMethod.Autopay === Autopay.ENABLE)
    );
};

const getAmountRangeMessage = () => {
    const formattedMinAmount = formatCredits(MIN_AUTO_TOP_UP_AMOUNT);
    const formattedMaxAmount = formatCredits(MAX_AUTO_TOP_UP_AMOUNT);
    return c('collider_2025: Error')
        .t`Top-up amount must be a whole amount between ${formattedMinAmount} and ${formattedMaxAmount}`;
};

const getThresholdRangeMessage = (amount: number) => {
    const formattedMinThreshold = formatCredits(MIN_AUTO_TOP_UP_THRESHOLD);
    const formattedMaxThreshold = formatCredits(amount - 1);
    return c('collider_2025: Error')
        .t`Threshold must be a whole amount between ${formattedMinThreshold} and ${formattedMaxThreshold}`;
};

export const getAutoTopUpSummary = ({ amount, threshold }: Pick<ApiAutoTopUpSettings, 'amount' | 'threshold'>) => {
    const formattedAmount = formatCredits(amount);
    const formattedThreshold = formatCredits(threshold);
    return c('collider_2025: Info').t`Adding ${formattedAmount} when your balance reaches ${formattedThreshold}`;
};

/** Mirrors the backend: it tops up at or below the threshold unless the monthly spending limit would be exceeded. */
export const getImmediateTopUpWarning = ({
    balance,
    amount,
    threshold,
    spent,
    spendingLimit,
}: {
    balance: number;
    amount: number;
    threshold: number;
    spent: number;
    spendingLimit: number | undefined;
}) => {
    if (balance > threshold || (spendingLimit !== undefined && spent + amount > spendingLimit)) {
        return;
    }
    const formattedBalance = formatCredits(balance);
    const formattedAmount = formatCredits(amount);
    return c('collider_2025: Warning')
        .t`Your balance of ${formattedBalance} has reached the threshold, so saving will top up ${formattedAmount} right away.`;
};

export const getBalanceSettingsSaveErrorMessage = (error: unknown) => {
    const { status, code } = getApiError(error);
    if (code === NOT_PRIMARY_ADMIN_CODE || (status === 403 && code === MISSING_SCOPE_CODE)) {
        return c('collider_2025: Error').t`Only the organization's primary admin can change these settings.`;
    }
    if (code === ACTIVE_OPERATION_CODE) {
        return c('collider_2025: Error').t`A top-up is already in progress. Try again in a minute.`;
    }
    return c('collider_2025: Error').t`Automatic top-up could not be saved. Please try again.`;
};

export const getBalanceStatus = (balance: number) => {
    if (balance <= 0) {
        return 'empty';
    }
    return balance < 5 ? 'low' : 'available';
};

export const getBalanceStatusMessage = (status: 'empty' | 'low', canTopUp: boolean) => {
    if (status === 'empty') {
        return canTopUp
            ? c('collider_2025: Status').t`API requests are paused. Top up your balance to resume requests.`
            : c('collider_2025: Status').t`API requests are paused.`;
    }
    return canTopUp
        ? c('collider_2025: Status').t`Your API balance is running low. Top up your balance to avoid interruptions.`
        : c('collider_2025: Status').t`Your API balance is running low.`;
};

export const getAutoTopUpReasonMessage = (reason: string | undefined) => {
    if (reason === 'PaymentFailed') {
        return c('collider_2025: Status').t`The last payment did not go through.`;
    }
    if (reason === 'NoAutopay') {
        return c('collider_2025: Status').t`Automatic payments are off for your payment method.`;
    }
    return undefined;
};

export const getAutoTopUpTitle = (enabled: boolean, status: LumoCreditAutoTopUpStatus | undefined) => {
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

export const getAutoTopUpStatusMessage = (status: LumoCreditAutoTopUpStatus, canManageBalance: boolean) => {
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

const isSectionChanged = <Section extends { enabled: boolean }>(
    opened: Section,
    edited: Section,
    valueKeys: (keyof Section)[]
) => opened.enabled !== edited.enabled || (edited.enabled && valueKeys.some((key) => opened[key] !== edited[key]));

/**
 * The automatic top-up and spending limit form: its fields as typed, whether they're valid, and the settings saving
 * would send. The settings it opened with stay fixed, so updates to them while it's open don't reset what was typed.
 */
export const useBalanceSettingsForm = ({
    settings,
    balance,
    spent,
    canChargeAutoTopUp,
}: {
    settings: ApiBalanceSettings;
    balance: number | undefined;
    spent: number;
    canChargeAutoTopUp: boolean;
}) => {
    const [openedSettings] = useState(settings);
    const [autoTopUpEnabled, setAutoTopUpEnabled] = useState(openedSettings.autoTopUp.enabled);
    const [amount, setAmount] = useState(String(openedSettings.autoTopUp.amount));
    const [threshold, setThreshold] = useState(String(openedSettings.autoTopUp.threshold));
    const [limitEnabled, setLimitEnabled] = useState(openedSettings.spendingLimit.enabled);
    const [limit, setLimit] = useState(String(openedSettings.spendingLimit.limit));

    const parsedAmount = parseApiAmount(amount);
    const parsedThreshold = parseApiAmount(threshold);
    const parsedLimit = parseApiAmount(limit);
    const isAmountValid =
        parsedAmount !== null &&
        Number.isInteger(parsedAmount) &&
        parsedAmount >= MIN_AUTO_TOP_UP_AMOUNT &&
        parsedAmount <= MAX_AUTO_TOP_UP_AMOUNT;
    const savedAmount = isAmountValid ? parsedAmount : openedSettings.autoTopUp.amount;
    const isThresholdValid =
        parsedThreshold !== null &&
        Number.isInteger(parsedThreshold) &&
        parsedThreshold >= MIN_AUTO_TOP_UP_THRESHOLD &&
        parsedThreshold < savedAmount;
    const savedThreshold = isThresholdValid ? parsedThreshold : openedSettings.autoTopUp.threshold;
    const isLimitValid = parsedLimit !== null && Number.isInteger(parsedLimit) && parsedLimit >= savedAmount;
    const isValid = !autoTopUpEnabled || (isAmountValid && isThresholdValid && (!limitEnabled || isLimitValid));

    const edited: ApiBalanceSettings = autoTopUpEnabled
        ? {
              autoTopUp: { enabled: true, amount: savedAmount, threshold: savedThreshold },
              spendingLimit: {
                  enabled: limitEnabled,
                  limit: isLimitValid ? parsedLimit : openedSettings.spendingLimit.limit,
              },
          }
        : { ...openedSettings, autoTopUp: { ...openedSettings.autoTopUp, enabled: false } };
    const hasChanges =
        isSectionChanged(openedSettings.autoTopUp, edited.autoTopUp, ['amount', 'threshold']) ||
        isSectionChanged(openedSettings.spendingLimit, edited.spendingLimit, ['limit']);

    const immediateTopUpWarning =
        autoTopUpEnabled && isValid && canChargeAutoTopUp && hasChanges && balance !== undefined
            ? getImmediateTopUpWarning({
                  balance,
                  amount: savedAmount,
                  threshold: savedThreshold,
                  spent,
                  spendingLimit: limitEnabled && parsedLimit !== null ? parsedLimit : undefined,
              })
            : undefined;
    const spendingLimitSummary = isLimitValid
        ? getSpendingLimitSummary(
              spent,
              { enabled: autoTopUpEnabled, amount: savedAmount },
              { enabled: limitEnabled, limit: parsedLimit }
          )
        : undefined;

    const formattedSpent = formatCredits(spent);
    const formattedLimit = isLimitValid ? formatCredits(parsedLimit) : '';
    const formattedSavedAmount = formatCredits(savedAmount);

    return {
        fields: {
            autoTopUpEnabled,
            setAutoTopUpEnabled,
            amount,
            setAmount,
            threshold,
            setThreshold,
            limitEnabled,
            setLimitEnabled,
            limit,
            setLimit,
        },
        isAmountValid,
        isThresholdValid,
        isLimitValid,
        isValid,
        hasChanges,
        edited,
        immediateTopUpWarning,
        spendingLimitSummary,
        /** Shown under the amount and threshold once both are valid */
        autoTopUpSummary:
            isAmountValid && isThresholdValid
                ? getAutoTopUpSummary({ amount: savedAmount, threshold: savedThreshold })
                : undefined,
        thresholdError: isAmountValid && !isThresholdValid ? getThresholdRangeMessage(savedAmount) : undefined,
        amountError: isAmountValid ? undefined : getAmountRangeMessage(),
        limitSummary: isLimitValid
            ? c('collider_2025: Info').t`${formattedSpent} of ${formattedLimit} bought automatically this month`
            : undefined,
        limitError: isLimitValid
            ? undefined
            : c('collider_2025: Error').t`Limit must be a whole amount of at least ${formattedSavedAmount}`,
    };
};
