import { lazy } from 'react';

import useModalState from '@proton/components/components/modalTwo/useModalState';
import type { SessionNotificationMethodProps } from '@proton/components/containers/api/humanVerification/HumanVerificationForm';

import { TroubleshootWithLumoModal } from './TroubleshootWithLumo';

// Loaded with the verification modal it shows in, not with the sign-in page
const SessionNotificationMethod = lazy(
    () => import('@proton/account-security/sessionVerification/SessionNotificationMethod')
);

const SessionNotificationMethodWithLumo = (props: SessionNotificationMethodProps) => {
    const [lumoModalProps, setLumoModalOpen, renderLumoModal] = useModalState();

    return (
        <>
            <SessionNotificationMethod {...props} onGetHelpFromLumo={() => setLumoModalOpen(true)} />
            {renderLumoModal && <TroubleshootWithLumoModal {...lumoModalProps} />}
        </>
    );
};

export default SessionNotificationMethodWithLumo;
