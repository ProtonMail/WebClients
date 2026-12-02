import { useEffect, useState } from 'react';

import { c } from 'ttag';

import PromotionButton from '@proton/components/components/button/PromotionButton/PromotionButton';
import { TopBarReferralSpotlight } from '@proton/components/containers/referral/components/TopBarReferralSpotlight/TopBarReferralSpotlight';
import { useReferralDiscover } from '@proton/components/containers/referral/hooks/useReferralDiscover';
import { useReferralTelemetry } from '@proton/components/containers/referral/hooks/useReferralTelemetry';
import { IcMoneyBills } from '@proton/icons/icons/IcMoneyBills';

const TopNavReferralButton = () => {
    const { canShowTopBarButton, onTopBarSpotlightDismiss } = useReferralDiscover();
    const { sendTopBarButtonView, sendTopBarButtonClick } = useReferralTelemetry();

    const [showTopBarSpotlight, setShowTopBarSpotlight] = useState(false);

    useEffect(() => {
        if (canShowTopBarButton) {
            sendTopBarButtonView();
        }
    }, [canShowTopBarButton, sendTopBarButtonView]);

    if (!canShowTopBarButton) {
        return null;
    }

    return (
        <TopBarReferralSpotlight
            show={showTopBarSpotlight}
            onClose={() => setShowTopBarSpotlight(false)}
            onDismiss={() => {
                setShowTopBarSpotlight(false);
                onTopBarSpotlightDismiss();
            }}
        >
            <PromotionButton
                style={{ '--upgrade-color-stop-1': '#6243E5', '--upgrade-color-stop-2': '#D783FF' }}
                iconComponent={IcMoneyBills}
                onClick={() => {
                    sendTopBarButtonClick();
                    setShowTopBarSpotlight(!showTopBarSpotlight);
                }}
                responsive
            >
                {c('Referral').t`Refer friends`}
            </PromotionButton>
        </TopBarReferralSpotlight>
    );
};

export default TopNavReferralButton;
