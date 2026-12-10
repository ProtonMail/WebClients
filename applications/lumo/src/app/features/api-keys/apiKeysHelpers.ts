import { CryptoProxy } from '@protontech/crypto';
import type { PublicKeyReference } from '@protontech/crypto';
import { differenceInCalendarDays } from 'date-fns';
import { c, msgid } from 'ttag';

import { LUMO_SHORT_APP_NAME, MEMBER_SUBSCRIBER } from '@proton/shared/lib/constants';
import { dateLocale } from '@proton/shared/lib/i18n';
import type { Member } from '@proton/shared/lib/interfaces/Member';

import type { PersonalAccessToken } from '../../remote/personalAccessToken';
import { formatCredits } from '../api-docs/apiTokenPricing';

export const EXPIRATION_OPTIONS = [
    { value: '30', text: c('collider_2025: Option').t`30 days` },
    { value: '90', text: c('collider_2025: Option').t`90 days` },
    { value: '180', text: c('collider_2025: Option').t`180 days` },
    { value: '365', text: c('collider_2025: Option').t`1 year` },
];

const EXPIRING_SOON_THRESHOLD = 7 * 86400;

/** Slim only returns the balance of the subscription the session user owns. */
export const canSeeBalance = (isOrgMember: boolean, member: Member | undefined) =>
    !isOrgMember && member?.Subscriber !== MEMBER_SUBSCRIBER.NON_PAYER;

export const getExpirationTimestamp = (days: number) => Math.floor(Date.now() / 1000) + days * 86400;

export const formatDate = (unixTs: number) =>
    new Date(unixTs * 1000).toLocaleDateString(dateLocale.code, { year: 'numeric', month: 'short', day: 'numeric' });

export async function buildPersonalAccessTokenKey(publicKey: PublicKeyReference): Promise<string> {
    const tokenKeyBytes = crypto.getRandomValues(new Uint8Array(32));
    const encrypted = await CryptoProxy.encryptMessage({
        binaryData: tokenKeyBytes,
        encryptionKeys: publicKey,
        format: 'binary',
    });
    return encrypted.message.toBase64();
}

export type TokenStatus = 'active' | 'expiring' | 'expired';

export const getTokenStatus = (expireTime: number): TokenStatus => {
    const now = Math.floor(Date.now() / 1000);
    if (expireTime < now) return 'expired';
    if (expireTime - now < EXPIRING_SOON_THRESHOLD) return 'expiring';
    return 'active';
};

export const getExpiryLabel = (expireTime: number) => {
    const date = formatDate(expireTime);
    if (getTokenStatus(expireTime) === 'expired') {
        return c('collider_2025: Info').t`Expired ${date}`;
    }
    const daysLeft = differenceInCalendarDays(new Date(expireTime * 1000), new Date());
    if (daysLeft === 0) {
        return c('collider_2025: Info').t`Expires today`;
    }
    if (daysLeft === 1) {
        return c('collider_2025: Info').t`Expires tomorrow`;
    }
    return c('collider_2025: Info').t`Expires ${date}`;
};

export const sortNewestFirst = (tokens: PersonalAccessToken[]) =>
    [...tokens].sort((a, b) => b.CreateTime - a.CreateTime);

export const getCreationDisabledNotice = (isOrgAdmin: boolean) =>
    isOrgAdmin
        ? c('collider_2025: Info').t`API key creation is turned off for your organization.`
        : c('collider_2025: Info').t`Your organization has turned off API key creation. Contact your administrator.`;

export const getNoSeatNotice = (isOrgAdmin: boolean) =>
    isOrgAdmin
        ? c('collider_2025: Info').t`Assign a ${LUMO_SHORT_APP_NAME} seat to create a personal API key.`
        : c('collider_2025: Info')
              .t`Ask your organization administrator to assign you a ${LUMO_SHORT_APP_NAME} seat to create API keys.`;

export const formatTokenCount = (n: number): string => {
    if (n >= 999_950) return `${(n / 1_000_000).toFixed(1)}M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
    return String(n);
};

const DAYS_IN_A_YEAR = 365;

export const getBalanceEstimate = (balance: number, averageDailySpend: number) => {
    if (balance <= 0) {
        return undefined;
    }
    if (averageDailySpend <= 0) {
        return c('collider_2025: Info').t`Usage estimate unavailable`;
    }
    const estimatedDays = Math.floor(balance / averageDailySpend);
    if (estimatedDays === 0) {
        return c('collider_2025: Info').t`Less than one day left at current usage`;
    }
    if (estimatedDays > DAYS_IN_A_YEAR) {
        return c('collider_2025: Info').t`More than a year left at current usage`;
    }
    return c('collider_2025: Info').ngettext(
        msgid`About ${estimatedDays} day left at current usage`,
        `About ${estimatedDays} days left at current usage`,
        estimatedDays
    );
};

export const getSpendingLimitSummary = (
    spent: number,
    autoTopUp: { enabled: boolean; amount: number },
    spendingLimit: { enabled: boolean; limit: number }
) => {
    if (!autoTopUp.enabled) {
        return undefined;
    }
    if (!spendingLimit.enabled) {
        return { isLimitReached: false, text: c('collider_2025: Info').t`No monthly limit on automatic top-ups` };
    }
    if (spent + autoTopUp.amount > spendingLimit.limit) {
        return {
            isLimitReached: true,
            text: c('collider_2025: Info')
                .t`Monthly spending limit reached. Automatic top-ups are paused until next month.`,
        };
    }
    const formattedSpent = formatCredits(spent);
    const formattedLimit = formatCredits(spendingLimit.limit);
    const limitSpentPercent = Math.round((spent / spendingLimit.limit) * 100);
    return {
        isLimitReached: false,
        text: c('collider_2025: Info')
            .t`Monthly spending limit: ${formattedSpent} of ${formattedLimit} bought automatically (${limitSpentPercent}%)`,
    };
};

/** Parses a user-entered amount; returns null for empty, non-numeric, or negative input. */
export const parseApiAmount = (value: string): number | null => {
    if (value.trim() === '') {
        return null;
    }
    const amount = Number(value);
    return Number.isFinite(amount) && amount >= 0 ? amount : null;
};

export const shortDayLabel = (isoDate: string) =>
    new Date(isoDate).toLocaleDateString(dateLocale.code, { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** Placeholder sparkline shown when a key has no usage yet */
export const GHOST_DATA = [3, 5, 7, 4, 8, 6, 3, 5, 9, 4, 7, 6, 3, 8, 5, 4, 7, 3, 6, 9, 4, 5, 8, 3, 7, 6, 4, 8, 5, 7];
