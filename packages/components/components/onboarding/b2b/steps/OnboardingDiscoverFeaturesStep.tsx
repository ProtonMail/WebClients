import { useState } from 'react';

import { c } from 'ttag';

import { useEntitlementChecksForOrgAndUser } from '@proton/account/entitlementCatalog/hooks';
import { useApi } from '@proton/app-context/useApi';
import { useConfig } from '@proton/app-context/useConfig';
import { Button } from '@proton/atoms/Button/Button';
import { ModalContent as ModalTwoContent } from '@proton/atoms/Modal/ModalContent';
import { ModalHeader as ModalTwoHeader } from '@proton/atoms/Modal/ModalHeader';
import { IcArrowDown } from '@proton/icons/icons/IcArrowDown';
import { TelemetryB2BOnboardingEvents, TelemetryMeasurementGroups } from '@proton/shared/lib/api/telemetry';
import { getAppFromPathnameSafe } from '@proton/shared/lib/apps/slugHelper';
import { BRAND_NAME } from '@proton/shared/lib/constants';
import { sendTelemetryReport } from '@proton/shared/lib/helpers/metrics';

import useCanClaimProtonSubdomain from '../../../../containers/organization/protonSubdomain/useCanClaimProtonSubdomain';
import B2BOnboardingFeatureItem from '../B2BOnboardingFeatureItem';
import { getFeatures, getSections } from '../helpers';
import type { B2BFeaturesID } from '../interface';

interface Props {
    onClose?: () => void;
}

const OnboardingDiscoverFeaturesStep = ({ onClose }: Props) => {
    const [entitlements] = useEntitlementChecksForOrgAndUser();
    const { isAvailable: hasProtonSubdomainOption } = useCanClaimProtonSubdomain();
    const { APP_NAME } = useConfig();
    const api = useApi();

    const [expanded, setExpanded] = useState(false);

    const handleOnClickFeatureCTA = async (item: B2BFeaturesID) => {
        await sendTelemetryReport({
            api,
            measurementGroup: TelemetryMeasurementGroups.b2bOnboarding,
            event: TelemetryB2BOnboardingEvents.click_modal_item,
            dimensions: {
                app: APP_NAME,
                item,
            },
            delay: false,
        });

        onClose?.();
    };

    // In case we are in account, we need to display the feature list in a different order
    const parentApp = getAppFromPathnameSafe(window.location.pathname);

    const allFeatures = getFeatures(entitlements, handleOnClickFeatureCTA, hasProtonSubdomainOption).filter(
        (feature) => feature.canShowFeature
    );

    // Remove sections having no features
    const allSections = getSections(APP_NAME, parentApp).filter((section) => section.featuresList.length != 0);
    // If not expanded, show only the first 2 items of the first section. Otherwise, show them all.
    const firstSection = allSections[0];
    const filteredSections = expanded
        ? allSections
        : [
              {
                  ...firstSection,
                  featuresList: firstSection.featuresList.slice(0, Math.min(2, firstSection.featuresList.length - 1)),
              },
          ];

    return (
        <>
            <ModalTwoHeader
                title={c('Title').t`Set up your organization`}
                titleClassName="b2b-onboarding-modal-title text-center mt-4 mb-2"
                subline={c('Description')
                    .t`Use this guide to get your organization promptly benefiting from ${BRAND_NAME}'s industry-leading encryption and privacy ecosystem.`}
                sublineClassName="b2b-onboarding-modal-subline text-center text-xl my-3 text-wrap-balance"
            />
            <ModalTwoContent>
                {filteredSections.length > 0 &&
                    filteredSections.map((section) => {
                        return (
                            <div className="b2b-onboarding-modal-list mx-auto pt-4" key={section.title}>
                                <h2 className="text-sm color-hint text-semibold sm:px-4">{section.title}</h2>
                                <ul className="unstyled mt-0">
                                    {section.featuresList.map((featureID) => {
                                        const feature = allFeatures.find((feature) => feature.id === featureID)!;
                                        if (feature) {
                                            return (
                                                <li key={featureID}>
                                                    <B2BOnboardingFeatureItem feature={feature} />
                                                </li>
                                            );
                                        }
                                        return null;
                                    })}
                                </ul>
                            </div>
                        );
                    })}
                {!expanded && (
                    <div className="flex pb-4">
                        <Button
                            className="mx-auto inline-flex flex-nowrap items-center flex-row gap-2"
                            shape="outline"
                            onClick={() => setExpanded(true)}
                        >
                            {c('Action').t`Show more`}
                            <IcArrowDown />
                        </Button>
                    </div>
                )}
            </ModalTwoContent>
        </>
    );
};

export default OnboardingDiscoverFeaturesStep;
