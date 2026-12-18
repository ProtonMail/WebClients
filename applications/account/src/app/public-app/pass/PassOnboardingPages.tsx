import type { FC } from 'react';

import { FlagProvider, useFlagsStatus } from '@unleash/proxy-client-react';
import { c } from 'ttag';

import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import UnauthenticatedApiProvider from '@proton/components/containers/api/UnauthenticatedApiProvider';
import { PassAccountOnboarding } from '@proton/pass/account/onboarding/PassAccountOnboarding';
import { PassExtensionOnboarding } from '@proton/pass/account/onboarding/PassExtensionOnboarding';
import { Layout } from '@proton/pass/components/Onboarding/Layout/Layout';
import { PASS_APP_NAME } from '@proton/shared/lib/constants';

import { useMetaTags } from '../hooks/useMetaTags';
import { Footer } from '../signupCtx/flows/pass/components/Footer';
import { usePublicAppServices } from '../state-machine/PublicAppServices';

export const PassAccountOnboardingPage: FC = () => {
    const services = usePublicAppServices();

    useMetaTags({
        title: c('Title').t`${PASS_APP_NAME}: Welcome`,
        description: c('Title').t`Unlock the power of autofill with ${PASS_APP_NAME} in your browser`,
    });

    return (
        <UnauthenticatedApiProvider unauthenticatedApi={services.unauthenticatedApi}>
            <PassAccountOnboarding footer={<Footer />} />
        </UnauthenticatedApiProvider>
    );
};

const PassExtensionOnboardingWhenFlagsReady: FC = () => {
    const { flagsReady } = useFlagsStatus();

    if (!flagsReady) {
        return (
            <Layout>
                <CircleLoader size="large" className="color-primary" />
            </Layout>
        );
    }

    return <PassExtensionOnboarding />;
};

export const PassExtensionOnboardingPage: FC = () => {
    const services = usePublicAppServices();

    return (
        <UnauthenticatedApiProvider unauthenticatedApi={services.unauthenticatedApi}>
            <FlagProvider unleashClient={services.unleashClient}>
                <PassExtensionOnboardingWhenFlagsReady />
            </FlagProvider>
        </UnauthenticatedApiProvider>
    );
};
