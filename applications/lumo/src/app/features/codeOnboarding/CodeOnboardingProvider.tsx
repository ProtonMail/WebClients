import type { ReactNode } from 'react';
import { useCallback, useEffect, useState } from 'react';

import { useEntitlementChecksForOrgAndUser } from '@proton/account/entitlementCatalog/hooks';
import { useModalStateObject } from '@proton/components/components/modalTwo/useModalState';
import { isDesktopEnvironment } from '@proton/lumo-api-client/core/desktop-tools';
import { useLumoPlanOptions } from '@proton/lumo-plans/useLumoPlanOptions';
import { EntitlementName } from '@proton/payments/core/entitlements/entitlement-names';
import { LUMO_UPSELL_PATHS } from '@proton/shared/lib/constants';

import { useNativeComposerVisibilityApi } from '../../components/Composer/hooks/useNativeComposerVisibilityApi';
import { useLumoFlags } from '../../hooks/useLumoFlags';
import { useIsGuest } from '../../providers/IsGuestProvider';
import { useLumoSelector } from '../../redux/hooks';
import { selectMasterKeyState } from '../../redux/selectors';
import { openLumoUpsellModal } from '../../upsells/providers/LumoUpsellModalProvider';
import type { CodeOnboardingEndMethod, CodeOnboardingSurface } from '../../util/telemetry';
import {
    sendCodeOnboardingEndedEvent,
    sendCodeOnboardingInstallClickedEvent,
    sendCodeOnboardingShownEvent,
    sendCodeOnboardingStepViewedEvent,
} from '../../util/telemetry';
import {
    OnboardingBlockingProvider,
    useIsDesktopOnboardingBlocking,
} from '../desktopOnboarding/DesktopOnboardingProvider';
import { getDesktopOnboardingSurface } from '../desktopOnboarding/desktopOnboardingSurface';
import { CodeOnboardingModal } from './CodeOnboardingModal';
import type { CodeOnboardingStep } from './codeOnboardingSteps';
import { getCodeOnboardingSteps, shouldShowUltraStep } from './codeOnboardingSteps';
import type { CodeOnboardingOutcome } from './codeOnboardingStorage';
import { hasSeenCodeOnboarding, markCodeOnboardingOutcome, markCodeOnboardingShown } from './codeOnboardingStorage';

export const LUMO_CODE_PAGE_URL = 'https://proton.me/lumo/code';

/** Same delay as What's new and the desktop introductions, so the app has settled before the tour opens. */
const OPEN_DELAY_MS = 500;

/**
 * idle: not shown (yet) · waiting: about to open · open: on screen · done: shown in this session.
 */
type Phase = 'idle' | 'waiting' | 'open' | 'done';

const OUTCOME_BY_METHOD: Record<CodeOnboardingEndMethod, CodeOnboardingOutcome> = {
    close: 'closed',
    'got-it': 'got-it',
    'see-plans': 'see-plans',
};

/**
 * The tour itself; mounted only for signed-in users who are due to see it, so guests never load
 * plans or entitlements for it.
 */
const CodeOnboardingTour = () => {
    const isMasterKeyReady = useLumoSelector(selectMasterKeyState).status === 'ready';
    const isOtherOnboardingBlocking = useIsDesktopOnboardingBlocking();
    const planOptions = useLumoPlanOptions();
    const [entitlements, isEntitlementsLoading] = useEntitlementChecksForOrgAndUser();

    const [surface] = useState<CodeOnboardingSurface>(() => {
        return isDesktopEnvironment() ? 'desktop-app' : 'web';
    });
    const [phase, setPhase] = useState<Phase>('idle');
    const [steps, setSteps] = useState<CodeOnboardingStep[]>([]);
    const [stepIndex, setStepIndex] = useState(0);

    const { modalProps, openModal, render } = useModalStateObject();

    const isPlanSettled = !planOptions.isLoading && !isEntitlementsLoading;

    useNativeComposerVisibilityApi({ hideComposer: render && modalProps.open });

    useEffect(() => {
        // Waits while a desktop introduction is due, open, or was shown in this session: one tour per session.
        if (phase === 'idle' && isMasterKeyReady && isPlanSettled && !isOtherOnboardingBlocking) {
            setPhase('waiting');
        }
    }, [phase, isMasterKeyReady, isPlanSettled, isOtherOnboardingBlocking]);
    useEffect(() => {
        if (phase !== 'waiting') {
            return;
        }
        const timer = window.setTimeout(() => {
            // Frozen for the whole tour, so a plan change while it is open doesn't reshuffle the dots.
            const tourSteps = getCodeOnboardingSteps({
                includeUltra: shouldShowUltraStep({
                    showPlanCards: planOptions.showPlanCards,
                    hasLumoCode: entitlements.hasEntitlement(EntitlementName.LumoCode),
                    isB2B: entitlements.isB2B,
                }),
            });
            markCodeOnboardingShown();
            sendCodeOnboardingShownEvent({ surface, stepCount: tourSteps.length });
            sendCodeOnboardingStepViewedEvent({ surface, step: tourSteps[0] });
            setSteps(tourSteps);
            setStepIndex(0);
            setPhase('open');
            openModal(true);
        }, OPEN_DELAY_MS);
        return () => {
            window.clearTimeout(timer);
        };
    }, [phase]);

    const goNext = useCallback(() => {
        const next = Math.min(stepIndex + 1, steps.length - 1);
        setStepIndex(next);
        sendCodeOnboardingStepViewedEvent({ surface, step: steps[next] });
    }, [stepIndex, steps, surface]);

    const finish = useCallback(
        (method: CodeOnboardingEndMethod) => {
            sendCodeOnboardingEndedEvent({ surface, step: steps[stepIndex], method, stepCount: steps.length });
            markCodeOnboardingOutcome(OUTCOME_BY_METHOD[method]);
            setPhase('done');
            openModal(false);
        },
        [steps, stepIndex, surface, openModal]
    );

    const handleInstallLumoCode = useCallback(() => {
        sendCodeOnboardingInstallClickedEvent({ surface });
        window.open(LUMO_CODE_PAGE_URL, '_blank', 'noopener,noreferrer');
    }, [surface]);

    const handleSeePlans = useCallback(() => {
        finish('see-plans');
        // The in-app plan cards, the same as the sidebar's Upgrade button; works in the desktop app too.
        openLumoUpsellModal(LUMO_UPSELL_PATHS.LUMO_CODE_ONBOARDING);
    }, [finish]);

    if (!render || steps.length === 0) {
        return null;
    }

    return (
        <CodeOnboardingModal
            {...modalProps}
            steps={steps}
            stepIndex={stepIndex}
            onClose={() => {
                finish('close');
            }}
            onNext={goNext}
            onInstallLumoCode={handleInstallLumoCode}
            onGotIt={() => {
                finish('got-it');
            }}
            onSeePlans={handleSeePlans}
        />
    );
};

interface Props {
    children: ReactNode;
}

/**
 * One-time Lumo Code tour (Lumo Code, the API, then Lumo Ultra), behind the LumoCodeOnboardingModal flag.
 * On the web and in the desktop app, never on phones, tablets or in the iOS/Android apps. Once per device
 * (local storage). While it is due or open, What's new and the announcement panels stay hidden.
 */
export const CodeOnboardingProvider = ({ children }: Props) => {
    const { codeOnboardingModal: isFlagEnabled } = useLumoFlags();
    const isGuest = useIsGuest();
    // Read once: the record is written when the tour opens, and the tour must stay mounted until it ends.
    const [hasSeen] = useState(hasSeenCodeOnboarding);
    // 'web' also covers the desktop app; the rest are phones, tablets and the iOS/Android apps.
    const [isComputer] = useState(() => {
        return getDesktopOnboardingSurface() === 'web';
    });

    const isEligible = isFlagEnabled && !isGuest && !hasSeen && isComputer;

    return (
        <>
            <OnboardingBlockingProvider isBlocking={isEligible}>{children}</OnboardingBlockingProvider>
            {/* Outside the blocking provider: the tour reads whether a desktop introduction holds the screen. */}
            {isEligible && <CodeOnboardingTour />}
        </>
    );
};
