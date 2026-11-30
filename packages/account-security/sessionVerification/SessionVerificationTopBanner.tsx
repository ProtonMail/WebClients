import { useEffect } from 'react';

import { c, msgid } from 'ttag';

import { useDispatch, useSelector } from '@proton/account/store/hooks';
import { InlineLinkButton } from '@proton/atoms/InlineLinkButton/InlineLinkButton';
import useSettingsLink from '@proton/components/components/link/useSettingsLink';
import { useModalStateWithData } from '@proton/components/components/modalTwo/useModalState';
import TopBanner from '@proton/components/containers/topBanners/TopBanner';
import { BRAND_NAME } from '@proton/shared/lib/constants';
import { useFlag } from '@proton/unleash/useFlag';

import SessionVerificationModal from './SessionVerificationModal';
import { approveSessionVerificationRequest, denySessionVerificationRequest } from './actions';
import {
    type SessionVerificationRequest,
    fetchSessionVerificationRequests,
    selectSessionVerificationRequests,
} from './slice';

const InnerSessionVerificationTopBanner = () => {
    const requests = useSelector(selectSessionVerificationRequests);
    const dispatch = useDispatch();
    const goToSettings = useSettingsLink();
    // A copy of the request, as denying drops it from the store while the modal goes on to its next step
    const [{ data: openRequest, ...modalProps }, openModal, renderModal] =
        useModalStateWithData<SessionVerificationRequest>();

    useEffect(() => {
        void dispatch(fetchSessionVerificationRequests());
    }, []);

    const [firstRequest] = requests;
    const requestCount = requests.length;

    return (
        <>
            {firstRequest && (
                <TopBanner className="bg-info">
                    {requestCount > 1
                        ? c('Info').ngettext(
                              msgid`${requestCount} new sign-in to your ${BRAND_NAME} account needs your approval.`,
                              `${requestCount} new sign-ins to your ${BRAND_NAME} account need your approval.`,
                              requestCount
                          )
                        : c('Info').t`A new sign-in to your ${BRAND_NAME} account needs your approval.`}{' '}
                    {/* The waiting device tells the user to click this, so reword both together */}
                    <InlineLinkButton onClick={() => openModal(firstRequest)}>
                        {c('Info').t`View request`}
                    </InlineLinkButton>
                </TopBanner>
            )}
            {renderModal && openRequest && (
                <SessionVerificationModal
                    {...modalProps}
                    request={openRequest}
                    isPending={requests.some(({ SessionUID }) => SessionUID === openRequest.SessionUID)}
                    onApprove={() => dispatch(approveSessionVerificationRequest(openRequest.SessionUID))}
                    onDeny={() => dispatch(denySessionVerificationRequest(openRequest.SessionUID))}
                    onReviewSessions={() => goToSettings('/security#sessions')}
                    onChangePassword={() => goToSettings('/account-password')}
                />
            )}
        </>
    );
};

export const SessionVerificationTopBanner = () => {
    const enabled = useFlag('SessionVerificationViaNotification');
    if (!enabled) {
        return null;
    }
    return <InnerSessionVerificationTopBanner />;
};
