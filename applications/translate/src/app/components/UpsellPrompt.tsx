import type { ReactElement } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { ButtonLike } from '@proton/atoms/Button/ButtonLike';
import SettingsLink from '@proton/components/components/link/SettingsLink';
import Prompt from '@proton/components/components/prompt/Prompt';
import { getCheckoutPath } from '@proton/payments/core/checkout';
import { BRAND_NAME, LUMO_APP_NAME } from '@proton/shared/lib/constants';

import type { TranslateTier } from '../lib/tiers';
import { useAccount } from '../providers/AccountProvider';
import { useTier } from '../providers/TierProvider';

// A paid Lumo plan unlocks Translate's paid features.
const UPGRADE_PATH = getCheckoutPath({ totalLumo: 1 });

/** `limit`: the API answered 429, the plan's usage limit is reached. */
export type UpsellReason = 'images' | 'documents' | 'length' | 'voice' | 'careful' | 'limit';

/** Careful translation needs a paid plan, whatever the plan now. */
const PAID_ONLY_REASONS: UpsellReason[] = ['careful'];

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

const getMessage = (reason: UpsellReason, requiredTier: TranslateTier) => {
    if (reason === 'careful') {
        // translator: ${BRAND_NAME} is "Proton"
        return c('Info').t`Careful translations are only available with a paid ${BRAND_NAME} Account.`;
    }
    if (reason === 'documents') {
        return requiredTier === 'registered'
            ? c('Info').t`Document translation requires registering with a free account.`
            : c('Info').t`Translate whole files in one go. Documents are translated in memory and never stored.`;
    }
    if (reason === 'limit') {
        return requiredTier === 'registered'
            ? c('Info')
                  .t`You've reached the translation limit for visitors. Sign in or create a free account to keep translating.`
            : c('Info').t`You've reached the translation limit for now. Upgrade for higher limits, or try again later.`;
    }
    if (reason === 'voice') {
        return c('Info').t`Audio transcription and translation requires registering with a free account.`;
    }
    if (reason === 'images') {
        return requiredTier === 'registered'
            ? c('Info').t`Image translation requires registering with a free account.`
            : c('Info')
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

export const UpsellPrompt = ({ reason, open, onClose }: Props) => {
    const { tier } = useTier();
    const { isSignedIn, signIn, signUp, openPlans } = useAccount();
    const requiredTier = getRequiredTier(tier, reason);
    const isUpgrade = requiredTier !== 'registered';

    const isLimit = reason === 'limit';
    // A visitor needs an account before buying a plan.
    const isVisitorUpgrade = !isSignedIn && isUpgrade;

    const getTitle = () => {
        if (isLimit) {
            return c('Title').t`Translation limit reached`;
        }
        if (requiredTier === 'api') {
            // translator: ${LUMO_APP_NAME} is "Lumo", the product whose API also pays for translations
            return c('Title').t`Upgrade to a plan with the ${LUMO_APP_NAME} API`;
        }
        // Any paid plan unlocks these, Lumo's or not.
        return requiredTier === 'paid' ? c('Title').t`Upgrade to a paid plan` : c('Title').t`Create a free account`;
    };
    const title = getTitle();

    const getPaidCta = () => {
        // Signed in: Lumo's plan picker, in the app. Otherwise the account checkout, which asks to sign in first.
        if (openPlans) {
            return (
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
            );
        }
        return (
            <ButtonLike as={SettingsLink} path={UPGRADE_PATH} color="norm" key="upgrade">
                {c('Action').t`Upgrade`}
            </ButtonLike>
        );
    };

    const cta = isUpgrade ? (
        getPaidCta()
    ) : (
        <Button onClick={signUp} color="norm" key="signup">
            {c('Action').t`Get a free account`}
        </Button>
    );

    const closeButton = (
        <Button key="close" onClick={onClose}>
            {c('Action').t`Not now`}
        </Button>
    );

    const getButtons = (): [ReactElement, ReactElement] | [ReactElement, ReactElement, ReactElement] => {
        if (isVisitorUpgrade) {
            return [
                <Button color="norm" key="signin" onClick={() => signIn({ thenShowPlans: true })}>
                    {c('Action').t`Sign in to upgrade`}
                </Button>,
                // Lumo's sign-up asks for a plan before creating the account.
                <Button key="signup" onClick={signUp}>
                    {c('Action').t`Create an account`}
                </Button>,
                closeButton,
            ];
        }
        // Signing in lifts the visitor limit, and the user may already have an account.
        if (isLimit && requiredTier === 'registered') {
            return [
                cta,
                <Button onClick={() => signIn()} key="signin">
                    {c('Action').t`Sign in`}
                </Button>,
                closeButton,
            ];
        }
        return [cta, closeButton];
    };

    return (
        <Prompt open={open} onClose={onClose} title={title} buttons={getButtons()}>
            <p className="m-0 lumo-body-medium lumo-color-glyph-mid">{getMessage(reason, requiredTier)}</p>
            {isVisitorUpgrade && (
                <p className="mt-3 mb-0 lumo-body-medium lumo-color-glyph-mid">
                    {
                        // translator: ${LUMO_APP_NAME} is "Lumo", the product whose plans unlock Translate's paid features
                        c('Info').t`Sign in to choose a ${LUMO_APP_NAME} plan, or create an account with one.`
                    }
                </p>
            )}
        </Prompt>
    );
};
