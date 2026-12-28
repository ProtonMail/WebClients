import type { ReactNode } from 'react';
import { useEffect, useMemo, useState } from 'react';

import { useEntitlementChecksForOrgAndUser } from '@proton/account/entitlementCatalog/hooks';
import { useUser } from '@proton/account/user/hooks';
import { useWelcomeFlags } from '@proton/account/welcomeFlags';
import type { ModalStateProps } from '@proton/components/components/modalTwo/useModalState';
import { isMobile } from '@proton/shared/lib/helpers/browser';
import isTruthy from '@proton/utils/isTruthy';

import { useOnboarding } from '../../legacy/components/onboarding/useOnboarding';
import { useDesktopDownloads } from '../../legacy/hooks/drive/useDesktopDownloads';
import { Actions, countActionWithTelemetry } from '../../utils/telemetry';
import type { DriveOnboardingModalViewProps } from './DriveOnboardingModalView';
import { B2BInviteStep, B2BInviteStepButtons } from './steps/B2BInviteStep';
import { DesktopAppStep, DesktopAppStepButtons } from './steps/DesktopAppStep';
import { MobileAppStep, MobileAppStepButtons } from './steps/MobileAppStep';
import { PendingInvitationStep, PendingInvitationStepButtons } from './steps/PendingInvitationStep';
import { ThemeStep, ThemeStepButtons } from './steps/ThemeStep';
import { WelcomeStep, WelcomeStepButtons } from './steps/WelcomeStep';

export const useDriveOnboardingModalState = ({
    open,
    onClose,
    ...modalProps
}: ModalStateProps): DriveOnboardingModalViewProps => {
    const { setDone: setWelcomeFlagsDone } = useWelcomeFlags();

    const { isLoading: isOnboardingLoading, hasPendingExternalInvitations } = useOnboarding();
    const [{ isAdmin }] = useUser();
    const [entitlements, isEntitlementsLoading] = useEntitlementChecksForOrgAndUser();

    const { downloads: desktopDownloads, isLoading: isDesktopDownloadsLoading } = useDesktopDownloads();
    const isLoading = isOnboardingLoading || isDesktopDownloadsLoading || isEntitlementsLoading;
    const preferredPlatform = useMemo(
        () => desktopDownloads.find((platform) => platform.isPreferred),
        [desktopDownloads]
    );

    const [step, setStep] = useState(0);

    const showB2BInviteStep = entitlements.isDriveB2B && isAdmin;
    const showDesktopAppStep = !!preferredPlatform && !isMobile();
    const showPendingInvitationsStep = !showB2BInviteStep && hasPendingExternalInvitations;

    useEffect(() => {
        if (open) {
            void countActionWithTelemetry(Actions.OnboardingV2Shown);
        }
    }, [open]);

    const steps = [
        [WelcomeStep, WelcomeStepButtons],
        [ThemeStep, ThemeStepButtons],
        showDesktopAppStep && [
            DesktopAppStep,
            DesktopAppStepButtons,
            {
                download: preferredPlatform.startDownload,
                platform: preferredPlatform.platform,
            },
        ],
        [MobileAppStep, MobileAppStepButtons],
        showB2BInviteStep && [B2BInviteStep, B2BInviteStepButtons],
        showPendingInvitationsStep && [PendingInvitationStep, PendingInvitationStepButtons],
    ].filter(isTruthy) as [() => ReactNode, () => ReactNode, any][];

    const onNext = () => {
        if (step < steps.length - 1) {
            setStep((step) => step + 1);
        } else {
            setWelcomeFlagsDone();
            onClose?.();
        }
    };

    const onBack = step > 0 ? () => setStep((s) => s - 1) : undefined;

    return {
        open,
        onClose,
        ...modalProps,
        isLoading,
        step,
        steps,
        onNext,
        onBack,
    };
};
