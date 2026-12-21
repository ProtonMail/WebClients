import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { ButtonLike } from '@proton/atoms/Button/ButtonLike';
import SettingsLink from '@proton/components/components/link/SettingsLink';
import Prompt from '@proton/components/components/prompt/Prompt';
import { getCheckoutPath } from '@proton/payments/core/checkout';
import { BRAND_NAME, LUMO_APP_NAME } from '@proton/shared/lib/constants';

import { getSignUpMessage, isSignUpFeature, useGuestPlanChoice } from '../hooks/useGuestPlanChoice';
import { getPlanPairNote } from '../lib/planPairs';
import type { TranslateTier } from '../lib/tiers';
import { useAccount } from '../providers/AccountProvider';
import { useTier } from '../providers/TierProvider';
import { getKindLimitMessage, getLimitedKind } from './LimitNotice';
import { PlanChoiceModal } from './PlanChoiceModal';

// Any paid Proton plan unlocks Translate's paid features; this checkout offers Lumo's.
const UPGRADE_PATH = getCheckoutPath({ totalLumo: 1 });

/**
 * `limit`: the API answered 429, the plan's usage limit is reached. `documentLimit` and `imageLimit`: the same while
 * translating a document or an image, which have monthly allowances of their own.
 */
export type UpsellReason =
    | 'images'
    | 'documents'
    | 'length'
    | 'voice'
    | 'careful'
    | 'limit'
    | 'documentLimit'
    | 'imageLimit';

/** Careful translation needs a paid plan, whatever the plan now. */
const PAID_ONLY_REASONS: UpsellReason[] = ['careful'];

const isLimitReason = (reason: UpsellReason) => reason === 'limit' || getLimitedKind(reason) !== undefined;

/** The next plan up: a free account for visitors, a paid plan for free accounts, a plan with the Lumo API after it. */
const getRequiredTier = (tier: TranslateTier, reason: UpsellReason): TranslateTier => {
    if (tier === 'paid' || tier === 'api') {
        return 'api';
    }
    return tier === 'registered' || PAID_ONLY_REASONS.includes(reason) ? 'paid' : 'registered';
};

interface Props {
    reason: UpsellReason;
    open: boolean;
    onClose: () => void;
}

const getTitle = (reason: UpsellReason, requiredTier: TranslateTier) => {
    if (isLimitReason(reason)) {
        return c('Title').t`Translation limit reached`;
    }
    if (requiredTier === 'api') {
        // translator: ${LUMO_APP_NAME} is "Lumo", the product whose API also pays for translations
        return c('Title').t`Upgrade to a plan with the ${LUMO_APP_NAME} API`;
    }
    // Any paid plan unlocks these, Lumo's or not. A visitor is offered the paid plans before the free account.
    return requiredTier === 'paid' ? c('Title').t`Upgrade to a paid plan` : c('Title').t`Choose a plan`;
};

const getMessage = (reason: UpsellReason, tier: TranslateTier, requiredTier: TranslateTier) => {
    if (requiredTier === 'registered' && isSignUpFeature(reason)) {
        return getSignUpMessage(reason);
    }
    if (reason === 'careful') {
        // translator: ${BRAND_NAME} is "Proton"
        return c('Info').t`Careful translations are only available with a paid ${BRAND_NAME} account.`;
    }
    const kindMessage = getKindLimitMessage(tier, getLimitedKind(reason));
    if (kindMessage) {
        return kindMessage;
    }
    if (isLimitReason(reason)) {
        return requiredTier === 'registered'
            ? c('Info')
                  .t`You've reached the translation limit for visitors. Sign in or create a free account to keep translating.`
            : c('Info').t`You've reached the translation limit for now. Upgrade for higher limits, or try again later.`;
    }
    if (reason === 'documents') {
        return c('Info').t`Translate whole files in one go. Documents are translated in memory and never stored.`;
    }
    if (reason === 'images') {
        return c('Info')
            .t`Translate the text in photos and screenshots. Images are translated in memory and never stored.`;
    }
    if (requiredTier === 'api') {
        // translator: ${LUMO_APP_NAME} is "Lumo"
        return c('Info').t`Translate longer texts in one go with a plan that includes the ${LUMO_APP_NAME} API.`;
    }
    return requiredTier === 'paid'
        ? c('Info').t`Translate longer texts in one go with a paid plan.`
        : c('Info').t`Translate longer texts in one go with a free account.`;
};

interface GuestUpsellProps extends Props {
    title: string;
    message: string;
    /** Offers the free account beside the paid plans, when it lifts what the visitor ran into. */
    canUseFreeAccount: boolean;
}

/** A visitor gets the plans, and the free account when it is enough, in one dialog. */
const GuestUpsell = ({ title, message, canUseFreeAccount, open, onClose }: GuestUpsellProps) => {
    const choice = useGuestPlanChoice({ canUseFreeAccount, onLeave: onClose });
    return (
        <PlanChoiceModal
            open={open}
            onClose={onClose}
            title={title}
            messages={[message, getPlanPairNote('paid')]}
            {...choice}
        />
    );
};

export const UpsellPrompt = ({ reason, open, onClose }: Props) => {
    const { tier } = useTier();
    const { isSignedIn, openPlans } = useAccount();
    const requiredTier = getRequiredTier(tier, reason);
    const title = getTitle(reason, requiredTier);
    const message = getMessage(reason, tier, requiredTier);

    if (!isSignedIn) {
        return (
            <GuestUpsell
                reason={reason}
                open={open}
                onClose={onClose}
                title={title}
                message={message}
                canUseFreeAccount={requiredTier === 'registered'}
            />
        );
    }

    // Signed in: Lumo's plan picker, in the app. Otherwise the account checkout, which asks to sign in first.
    const upgradeButton = openPlans ? (
        <Button
            color="norm"
            key="upgrade"
            onClick={() => {
                onClose();
                openPlans(requiredTier === 'api' ? 'api' : 'paid');
            }}
        >
            {c('Action').t`Upgrade`}
        </Button>
    ) : (
        <ButtonLike as={SettingsLink} path={UPGRADE_PATH} color="norm" key="upgrade">
            {c('Action').t`Upgrade`}
        </ButtonLike>
    );
    const closeButton = (
        <Button key="close" onClick={onClose}>
            {c('Action').t`Not now`}
        </Button>
    );

    return (
        <Prompt open={open} onClose={onClose} title={title} buttons={[upgradeButton, closeButton]}>
            <p className="m-0 lumo-body-medium lumo-color-glyph-mid">{message}</p>
        </Prompt>
    );
};
