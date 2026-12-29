import { useModal } from '@proton/atoms/Modal/useModal';

import UpsellModal from '../UpsellModal';

export const useUpsellStep = () => {
    const [upsellModal, showUpsellModal] = useModal(UpsellModal);

    return { modal: upsellModal, show: showUpsellModal };
};
