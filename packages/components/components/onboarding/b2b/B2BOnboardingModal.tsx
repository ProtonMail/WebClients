import { useEffect, useRef, useState } from 'react';

import { useEntitlementChecksForOrgAndUser } from '@proton/account/entitlementCatalog/hooks';
import { useOrganization } from '@proton/account/organization/hooks';
import { useWelcomeFlags } from '@proton/account/welcomeFlags';
import { useApi } from '@proton/app-context/useApi';
import { useConfig } from '@proton/app-context/useConfig';
import { Loader } from '@proton/atoms/Loader/Loader';
import { Modal as ModalTwo } from '@proton/atoms/Modal/Modal';
import { useTrialInfo } from '@proton/payments-hooks/ui/hooks/useTrialInfo';
import { TelemetryB2BOnboardingEvents, TelemetryMeasurementGroups } from '@proton/shared/lib/api/telemetry';
import { getAppFromPathnameSafe } from '@proton/shared/lib/apps/slugHelper';
import { APPS } from '@proton/shared/lib/constants';
import { sendTelemetryReport } from '@proton/shared/lib/helpers/metrics';
import { hasOrganizationSetupWithKeys } from '@proton/shared/lib/helpers/organization';
import { useFlag } from '@proton/unleash/useFlag';

import useCanClaimProtonSubdomain from '../../../containers/organization/protonSubdomain/useCanClaimProtonSubdomain';
import OnboardingCreateSubdomainStep from './steps/OnboardingCreateSubdomainStep';
import OnboardingDiscoverFeaturesStep from './steps/OnboardingDiscoverFeaturesStep';
import OnboardingDomainChoiceStep from './steps/OnboardingDomainChoiceStep';
import OnboardingSetupOrgStep from './steps/OnboardingSetupOrgStep';
import OnboardingTrialStep from './steps/OnboardingTrialStep';

import './B2BOnboardingModal.scss';

enum B2B_ONBOARDING_STEPS {
    LOADING = 'LOADING',
    TRIAL = 'TRIAL',
    ORG_SETUP = 'ORG_SETUP',
    DOMAIN_CHOICE = 'DOMAIN_CHOICE',
    CREATE_SUBDOMAIN = 'CREATE_SUBDOMAIN',
    DISCOVER_FEATURES = 'DISCOVER_FEATURES',
}

interface Props {
    onClose?: () => void;
    onExit?: () => void;
    open?: boolean;
    source?: 'navbar-button' | 'onboarding' | 'post-subscription';
}

const B2BOnboardingModal = (props: Props) => {
    const { APP_NAME } = useConfig();
    const api = useApi();
    const [organization, loadingOrganization] = useOrganization();
    const [step, setStep] = useState<B2B_ONBOARDING_STEPS>(B2B_ONBOARDING_STEPS.LOADING);
    const orgSetupRef = useRef(false);
    const telemetrySentRef = useRef(false);
    const { welcomeFlags, setDone: setWelcomeFlagsDone } = useWelcomeFlags();
    const { hasAtLeastOneB2BTrial } = useTrialInfo();
    const b2bOnboardingDisabled = useFlag('B2BOnboardingDisabled');
    const [entitlements] = useEntitlementChecksForOrgAndUser();
    const b2bOnboardingEnabled = !b2bOnboardingDisabled && entitlements.hasB2BOnboarding;
    const protonSubdomain = useCanClaimProtonSubdomain();

    /**
     * Whether to ask about a domain is decided once the organization is set up, with fresh data: reading it from
     * whatever the hook answered while the modal was still on an earlier step, or treating "still loading" as "not
     * eligible", would skip the question for organizations that should see it. Until the answer is in, the modal
     * waits on its loading step.
     */
    const [decidingDomainChoice, setDecidingDomainChoice] = useState(false);

    const decideDomainChoice = () => {
        setDecidingDomainChoice(true);
        setStep(B2B_ONBOARDING_STEPS.LOADING);
    };

    useEffect(() => {
        if (!decidingDomainChoice || protonSubdomain.loading) {
            return;
        }

        setDecidingDomainChoice(false);
        // The question is about the organization's first domain: one that already has a domain keeps the previous
        // flow, as does one that cannot claim a subdomain.
        const hasNoDomainYet = (organization?.UsedDomains ?? 0) === 0;
        setStep(
            protonSubdomain.canClaim && hasNoDomainYet
                ? B2B_ONBOARDING_STEPS.DOMAIN_CHOICE
                : B2B_ONBOARDING_STEPS.DISCOVER_FEATURES
        );
    }, [decidingDomainChoice, protonSubdomain.loading, protonSubdomain.canClaim, organization]);

    const handleClose = () => {
        props?.onClose?.();

        // Set welcome flags so that the user does not see standard onboarding on next reload
        if (!welcomeFlags.isDone) {
            setWelcomeFlagsDone();
        }
    };

    const handleNextFromTrial = () => {
        // For now (as of 2025-06-19), if we have shown the trial onboarding step, and we're not in mail/calendar,
        // don't show any other steps and close the onboarding immediately
        const parentApp = getAppFromPathnameSafe(window.location.pathname);
        if (APP_NAME === APPS.PROTONACCOUNT && parentApp !== APPS.PROTONMAIL && parentApp !== APPS.PROTONCALENDAR) {
            handleClose();
            return;
        }

        // If the B2B onboarding is not enabled, only do the B2B trial onboarding
        if (!b2bOnboardingEnabled) {
            handleClose();
            return;
        }

        if (hasOrganizationSetupWithKeys(organization)) {
            decideDomainChoice();
        } else {
            setStep(B2B_ONBOARDING_STEPS.ORG_SETUP);
        }
    };

    // Show a loader while org is loading, then show the initial step that the user should actually see:
    // 1- Trial step if user is on B2B trial
    // 2- Org set up if not done yet
    // 3- B2B features list if org set up done
    useEffect(() => {
        // Update the initial state when org is loaded. Done once.
        if (!loadingOrganization && !orgSetupRef.current) {
            const hasOrganizationKey = hasOrganizationSetupWithKeys(organization);

            // Show trial step first for B2B trial users
            if (hasAtLeastOneB2BTrial && props.source === 'onboarding') {
                setStep(B2B_ONBOARDING_STEPS.TRIAL);
            } else if (hasOrganizationKey) {
                // Then the domain question if the organization is offered it, otherwise the features list
                decideDomainChoice();
            } else {
                setStep(B2B_ONBOARDING_STEPS.ORG_SETUP);
            }

            orgSetupRef.current = true;
        }
    }, [organization, loadingOrganization, hasAtLeastOneB2BTrial, props.source]);

    useEffect(() => {
        if (!telemetrySentRef.current) {
            telemetrySentRef.current = true;

            void sendTelemetryReport({
                api,
                measurementGroup: TelemetryMeasurementGroups.b2bOnboarding,
                event: TelemetryB2BOnboardingEvents.modal_displayed,
                dimensions: {
                    app: APP_NAME,
                    source: props.source,
                },
                delay: false,
            });
        }
    }, []);

    return (
        <ModalTwo
            {...props}
            onClose={handleClose}
            size={step === B2B_ONBOARDING_STEPS.DISCOVER_FEATURES ? 'xlarge' : 'medium'}
            className="b2b-onboarding-modal"
        >
            {step === B2B_ONBOARDING_STEPS.LOADING && <Loader />}
            {step === B2B_ONBOARDING_STEPS.TRIAL && !loadingOrganization && (
                <OnboardingTrialStep onNext={handleNextFromTrial} />
            )}
            {step === B2B_ONBOARDING_STEPS.ORG_SETUP && !loadingOrganization && (
                <OnboardingSetupOrgStep onNextStep={decideDomainChoice} />
            )}
            {step === B2B_ONBOARDING_STEPS.DOMAIN_CHOICE && !loadingOrganization && (
                <OnboardingDomainChoiceStep
                    onClaimSubdomain={() => setStep(B2B_ONBOARDING_STEPS.CREATE_SUBDOMAIN)}
                    onNextStep={() => setStep(B2B_ONBOARDING_STEPS.DISCOVER_FEATURES)}
                    onExit={handleClose}
                />
            )}
            {step === B2B_ONBOARDING_STEPS.CREATE_SUBDOMAIN && !loadingOrganization && (
                <OnboardingCreateSubdomainStep
                    onBack={() => setStep(B2B_ONBOARDING_STEPS.DOMAIN_CHOICE)}
                    onNextStep={() => setStep(B2B_ONBOARDING_STEPS.DISCOVER_FEATURES)}
                />
            )}
            {step === B2B_ONBOARDING_STEPS.DISCOVER_FEATURES && !loadingOrganization && (
                <OnboardingDiscoverFeaturesStep onClose={handleClose} />
            )}
        </ModalTwo>
    );
};

export default B2BOnboardingModal;
