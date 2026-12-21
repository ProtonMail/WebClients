import { useEffect } from 'react';

import { c, msgid } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { LUMO_APP_NAME } from '@proton/shared/lib/constants';

import { useUpgrade } from '../hooks/useUpgrade';
import type { TranslateTier } from '../lib/tiers';
import { TIER_LIMITS } from '../lib/tiers';
import { useTier } from '../providers/TierProvider';
import { Notice } from './Notice';
import type { UpsellReason } from './UpsellPrompt';

/** Files with an allowance of their own each month. */
export type LimitedKind = 'documents' | 'images';

interface Props {
    onUpsell: (reason: UpsellReason) => void;
    /** What was being translated, when it has a monthly allowance of its own. */
    kind?: LimitedKind;
}

const LIMIT_REASONS = { documents: 'documentLimit', images: 'imageLimit' } as const satisfies Record<
    LimitedKind,
    UpsellReason
>;

/** The upsell reason for a limit reached while translating `kind`. */
export const getLimitReason = (kind: LimitedKind | undefined): UpsellReason => (kind ? LIMIT_REASONS[kind] : 'limit');

/** What reached its monthly allowance, for an upsell reason that is such a limit. */
export const getLimitedKind = (reason: UpsellReason): LimitedKind | undefined => {
    if (reason === LIMIT_REASONS.documents) {
        return 'documents';
    }
    return reason === LIMIT_REASONS.images ? 'images' : undefined;
};

/**
 * The monthly allowance of documents or images, for the plans that have one and something above them: a free account
 * and a paid plan. `undefined` otherwise, where the general limit message applies.
 */
export const getKindLimitMessage = (tier: TranslateTier, kind: LimitedKind | undefined) => {
    if (tier === 'registered') {
        if (kind === 'documents') {
            const count = TIER_LIMITS.registered.monthlyDocuments ?? 0;
            return c('Info').ngettext(
                msgid`Free accounts can translate ${count} document per month. Upgrade to unlock more private translations.`,
                `Free accounts can translate ${count} documents per month. Upgrade to unlock more private translations.`,
                count
            );
        }
        if (kind === 'images') {
            const count = TIER_LIMITS.registered.monthlyImages ?? 0;
            return c('Info').ngettext(
                msgid`Free accounts can translate ${count} image per month. Upgrade to unlock more private translations.`,
                `Free accounts can translate ${count} images per month. Upgrade to unlock more private translations.`,
                count
            );
        }
    }
    if (tier === 'paid') {
        if (kind === 'documents') {
            // translator: ${LUMO_APP_NAME} is "Lumo"
            return c('Info')
                .t`You have hit the monthly document translation limit. Upgrade to a plan with ${LUMO_APP_NAME} translation API to translate even more documents.`;
        }
        if (kind === 'images') {
            // translator: ${LUMO_APP_NAME} is "Lumo"
            return c('Info')
                .t`You have hit the monthly image translation limit. Upgrade to a plan with ${LUMO_APP_NAME} translation API to translate even more images.`;
        }
    }
    return undefined;
};

export const getLimitMessage = (tier: TranslateTier) =>
    tier === 'free'
        ? c('Error').t`You've reached the translation limit for visitors.`
        : c('Error').t`You've reached your plan's translation limit for now.`;

export const getLimitAction = (tier: TranslateTier) =>
    tier === 'free' ? c('Action').t`Sign in to keep translating` : c('Action').t`See plans`;

export const useLimitUpsell = (onUpsell: (reason: UpsellReason) => void, kind?: LimitedKind) => {
    useEffect(() => {
        onUpsell(getLimitReason(kind));
    }, []);
};

export const LimitNotice = ({ onUpsell, kind }: Props) => {
    const { tier } = useTier();
    const upgrade = useUpgrade(onUpsell);
    useLimitUpsell(onUpsell, kind);

    // A plan with the Lumo API has nothing above it: it waits for the limit to reset, or for its credits.
    if (tier === 'api') {
        return (
            <Notice tone="problem" title={c('Title').t`Translation limit reached`}>
                {getLimitMessage(tier)}
            </Notice>
        );
    }

    const kindMessage = getKindLimitMessage(tier, kind);
    const getMessage = () => {
        if (kindMessage) {
            return kindMessage;
        }
        return tier === 'free'
            ? c('Info')
                  .t`You've reached the translation limit for visitors. Sign in or create a free account to keep going.`
            : c('Info')
                  .t`You've reached your plan's translation limit for now. Upgrade for more translations every month.`;
    };
    return (
        <Notice
            tone="upsell"
            title={tier === 'free' ? c('Title').t`Keep translating` : c('Title').t`Translate more`}
            actions={
                // The plans when signed in, the upgrade prompt otherwise.
                <Button color="norm" size="small" onClick={() => upgrade(getLimitReason(kind))}>
                    {kindMessage ? c('Action').t`Upgrade` : getLimitAction(tier)}
                </Button>
            }
        >
            {getMessage()}
        </Notice>
    );
};
