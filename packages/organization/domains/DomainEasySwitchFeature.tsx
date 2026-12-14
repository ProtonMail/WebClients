import { c } from 'ttag';

import { OLES_PROVIDERS, type SupportedProvider, getProviderRouteSlug } from '@proton/activation/src/oles/providers';
import { useApi } from '@proton/app-context/useApi';
import { useConfig } from '@proton/app-context/useConfig';
import { ButtonLike } from '@proton/atoms/Button/ButtonLike';
import SettingsLink from '@proton/components/components/link/SettingsLink';
import B2BOnboardingFeatureItem from '@proton/components/components/onboarding/b2b/B2BOnboardingFeatureItem';
import { getEasySwitchFeatureContent } from '@proton/components/components/onboarding/b2b/helpers';
import { IcChevronRight } from '@proton/icons/icons/IcChevronRight';
import { TelemetryB2BOnboardingEvents, TelemetryMeasurementGroups } from '@proton/shared/lib/api/telemetry';
import { APPS, BRAND_NAME } from '@proton/shared/lib/constants';
import { sendTelemetryReport } from '@proton/shared/lib/helpers/metrics';
import { getKnowledgeBaseUrl } from '@proton/shared/lib/helpers/url';

interface Props {
    provider: SupportedProvider;
}

const DomainEasySwitchFeature = ({ provider }: Props) => {
    const api = useApi();
    const { APP_NAME } = useConfig();
    const { kbTitle, ctaAlt, ...content } = getEasySwitchFeatureContent();
    const { displayName } = OLES_PROVIDERS[provider];

    const sendTelemetry = () => {
        void sendTelemetryReport({
            api,
            measurementGroup: TelemetryMeasurementGroups.b2bOnboarding,
            event: TelemetryB2BOnboardingEvents.click_modal_item,
            dimensions: {
                app: APP_NAME,
                item: content.id,
                source: 'domain-modal',
            },
            delay: false,
        });
    };

    return (
        <B2BOnboardingFeatureItem
            feature={{
                ...content,
                title: c('Title').t`Moving from ${displayName}?`,
                description: c('Description')
                    .t`Bring your team's email, calendars and contacts to ${BRAND_NAME} in a few steps with the migration assistant.`,
                kb: {
                    title: kbTitle,
                    link: getKnowledgeBaseUrl(OLES_PROVIDERS[provider].knowledgeBaseSlug),
                },
                cta: (
                    <ButtonLike
                        className="expand-click-area"
                        shape="ghost"
                        icon
                        as={SettingsLink}
                        path={`/easy-switch/migration-assistant?provider=${getProviderRouteSlug(provider)}`}
                        app={APPS.PROTONMAIL}
                        onClick={sendTelemetry}
                        target="_self"
                    >
                        <IcChevronRight alt={ctaAlt} />
                    </ButtonLike>
                ),
                canShowFeature: true,
                highlighted: true,
            }}
        />
    );
};

export default DomainEasySwitchFeature;
