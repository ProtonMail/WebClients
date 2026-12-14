import { c } from 'ttag';

import { useUser } from '@proton/account/user/hooks';
import { Button } from '@proton/atoms/Button/Button';
import type { ButtonLikeSize } from '@proton/atoms/Button/ButtonLike';
import { ButtonLikeSizeEnum } from '@proton/atoms/Button/ButtonLike';
import { Badge } from '@proton/components/components/badge/Badge';
import PromotionButton from '@proton/components/components/button/PromotionButton/PromotionButton';
import { useModalStateObject } from '@proton/components/components/modalTwo/useModalState';
import ZoomUpsellModal from '@proton/components/components/upsell/modals/ZoomUpsellModal';
import { IcUpgrade } from '@proton/icons/icons/IcUpgrade';

import { useZoomOAuth } from '../zoomIntegration/useZoomOAuth';
import { SupportedProviders } from './interface';

export const ProviderAction = ({
    provider,
    connected,
    buttonSize = ButtonLikeSizeEnum.Small,
}: {
    provider: SupportedProviders;
    connected?: boolean;
    buttonSize?: ButtonLikeSize;
}) => {
    const [user] = useUser();

    const { triggerZoomOAuth } = useZoomOAuth();
    const zoomUpsellModal = useModalStateObject();

    if (provider === SupportedProviders.zoom) {
        if (connected) {
            return <Badge type="success">{c('Action').t`Connected`}</Badge>;
        }

        if (!user.hasPaidMail && !connected) {
            return (
                <>
                    <PromotionButton
                        iconComponent={IcUpgrade}
                        size={buttonSize}
                        onClick={() => zoomUpsellModal.openModal(true)}
                        className="sm:ml-auto"
                    >
                        {c('Action').t`Connect`}
                    </PromotionButton>
                    {zoomUpsellModal.render && <ZoomUpsellModal modalProps={zoomUpsellModal.modalProps} />}
                </>
            );
        }

        return <Button size={buttonSize} onClick={() => triggerZoomOAuth()}>{c('Action').t`Connect`}</Button>;
    }

    return <span />;
};
