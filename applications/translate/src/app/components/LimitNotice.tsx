import { useEffect } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';

import { useUpgrade } from '../hooks/useUpgrade';
import type { TranslateTier } from '../lib/tiers';
import { useTier } from '../providers/TierProvider';
import { Notice } from './Notice';
import type { UpsellReason } from './UpsellPrompt';

interface Props {
    onUpsell: (reason: UpsellReason) => void;
}

export const getLimitMessage = (tier: TranslateTier) =>
    tier === 'free'
        ? c('Error').t`You've reached the translation limit for visitors.`
        : c('Error').t`You've reached your plan's translation limit for now.`;

export const getLimitAction = (tier: TranslateTier) =>
    tier === 'free' ? c('Action').t`Sign in to keep translating` : c('Action').t`See plans`;

export const useLimitUpsell = (onUpsell: (reason: UpsellReason) => void) => {
    useEffect(() => {
        onUpsell('limit');
    }, []);
};

export const LimitNotice = ({ onUpsell }: Props) => {
    const { tier } = useTier();
    const upgrade = useUpgrade(onUpsell);
    useLimitUpsell(onUpsell);

    // A plan with the Lumo API has nothing above it: it waits for the limit to reset, or for its credits.
    if (tier === 'api') {
        return (
            <Notice tone="problem" title={c('Title').t`Translation limit reached`}>
                {getLimitMessage(tier)}
            </Notice>
        );
    }
    return (
        <Notice
            tone="upsell"
            title={tier === 'free' ? c('Title').t`Keep translating` : c('Title').t`Translate more`}
            actions={
                <Button
                    color="norm"
                    size="small"
                    onClick={() => (tier === 'free' ? onUpsell('limit') : upgrade('limit'))}
                >
                    {getLimitAction(tier)}
                </Button>
            }
        >
            {tier === 'free'
                ? c('Info')
                      .t`You've reached the translation limit for visitors. Sign in or create a free account to keep going.`
                : c('Info')
                      .t`You've reached your plan's translation limit for now. Upgrade for more translations every month.`}
        </Notice>
    );
};
