import { useState } from 'react';

import { useWelcomeFlags } from '@proton/account/welcomeFlags';
import useSpotlightShow from '@proton/components/components/spotlight/useSpotlightShow';
import useSpotlightOnFeature from '@proton/components/hooks/useSpotlightOnFeature';
import { FeatureCode } from '@proton/features/interface';
import { SECOND } from '@proton/shared/lib/constants';

interface Props {
    isInView: boolean;
    isBodyReady: boolean;
    isDismissed: boolean;
}

export const useSaveToDriveSpotlight = ({ isInView, isBodyReady, isDismissed }: Props) => {
    const { welcomeFlags } = useWelcomeFlags();
    const [hasDisplayed, setHasDisplayed] = useState(false);

    const {
        show: showSpotlight,
        onDisplayed: onFeatureDisplayed,
        onClose,
    } = useSpotlightOnFeature(
        FeatureCode.MailSaveToDriveSpotlight,
        welcomeFlags.isDone && isBodyReady && (isInView || hasDisplayed) && !isDismissed
    );

    // The one-second claim is cancelled if the body moves the attachment out of view first
    const shouldShowSpotlight = useSpotlightShow(showSpotlight, SECOND);

    const onDisplayed = () => {
        setHasDisplayed(true);
        onFeatureDisplayed();
    };

    return {
        shouldShowSpotlight,
        onDisplayed,
        onClose,
    };
};
