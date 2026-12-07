import { Suspense, lazy } from 'react';

import { logger } from '@protontech/logger';

import { useEntitlementChecksForOrgAndUser } from '@proton/account/entitlementCatalog/hooks';
import { useUser } from '@proton/account/user/hooks';
import ErrorBoundary from '@proton/components/containers/app/ErrorBoundary';
import { isAdmin } from '@proton/shared/lib/user/helpers';
import { useFlag } from '@proton/unleash/useFlag';

import MailB2COnboardingModal from './MailB2COnboardingModal';
import type { OnboardingDoneResult } from './interface';

const B2BOnboardingModal = lazy(
    () =>
        import(
            /* webpackChunkName: "B2BOnboardingModal" */
            '@proton/components/components/onboarding/b2b/B2BOnboardingModal'
        )
);

interface MailOnboardingProps {
    hideDiscoverApps?: boolean;
    showGenericSteps?: boolean;
    onClose?: () => void;
    onDone?: (result?: OnboardingDoneResult) => void;
    onExit?: () => void;
    open?: boolean;
}

const MailOnboardingModal = ({ hideDiscoverApps, showGenericSteps, ...props }: MailOnboardingProps) => {
    const [entitlements] = useEntitlementChecksForOrgAndUser();
    const [user] = useUser();
    const b2bOnboardingDisabled = useFlag('B2BOnboardingDisabled');

    const canSeeB2BOnboarding = isAdmin(user) && entitlements.hasB2BOnboarding;

    if (canSeeB2BOnboarding && !b2bOnboardingDisabled) {
        return (
            <ErrorBoundary logger={logger}>
                <Suspense fallback={null}>
                    <B2BOnboardingModal source="onboarding" {...props} />
                </Suspense>
            </ErrorBoundary>
        );
    }

    return (
        <MailB2COnboardingModal hideDiscoverApps={hideDiscoverApps} showGenericSteps={showGenericSteps} {...props} />
    );
};

export default MailOnboardingModal;
