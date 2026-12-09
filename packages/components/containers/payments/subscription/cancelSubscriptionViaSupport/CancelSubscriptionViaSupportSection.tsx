import { c } from 'ttag';

import { useAllSubscriptions } from '@proton/account/allSubscriptions/hooks';
import { Button } from '@proton/atoms/Button/Button';
import { isCancellableOnlyViaSupport } from '@proton/payments/core/subscription/helpers';

import useModalState from '../../../../components/modalTwo/useModalState';
import SettingsParagraph from '../../../account/SettingsParagraph';
import SettingsSection from '../../../account/SettingsSection';
import CancelSubscriptionViaSupportModal from './CancelSubscriptionViaSupportModal';

const CancelSubscriptionViaSupportSection = () => {
    const [subscriptions, loadingSubscriptions] = useAllSubscriptions();

    const [modalProps, setModalOpen, render] = useModalState();

    if (!subscriptions?.some(isCancellableOnlyViaSupport)) {
        return null;
    }

    return (
        <>
            {render && <CancelSubscriptionViaSupportModal {...modalProps} />}
            <SettingsSection>
                <SettingsParagraph>
                    {c('Info').t`To cancel your subscription, please reach out to us.`}
                </SettingsParagraph>
                <Button onClick={() => setModalOpen(true)} color="norm" shape="outline" disabled={loadingSubscriptions}>
                    {c('Action').t`Contact us`}
                </Button>
            </SettingsSection>
        </>
    );
};

export default CancelSubscriptionViaSupportSection;
