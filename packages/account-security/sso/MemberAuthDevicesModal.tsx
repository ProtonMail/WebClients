import { useState } from 'react';

import type { Action, ThunkDispatch } from '@reduxjs/toolkit';
import { c } from 'ttag';

import { getMemberAddresses } from '@proton/account/members';
import { useNotifications } from '@proton/app-context/useNotifications';
import { Button } from '@proton/atoms/Button/Button';
import { Card } from '@proton/atoms/Card/Card';
import type { ModalProps } from '@proton/components/components/modalTwo/Modal';
import ModalTwo from '@proton/components/components/modalTwo/Modal';
import ModalTwoContent from '@proton/components/components/modalTwo/ModalContent';
import ModalTwoFooter from '@proton/components/components/modalTwo/ModalFooter';
import ModalTwoHeader from '@proton/components/components/modalTwo/ModalHeader';
import Time from '@proton/components/components/time/Time';
import useErrorHandler from '@proton/components/hooks/useErrorHandler';
import useEffectOnce from '@proton/hooks/useEffectOnce';
import useLoading from '@proton/hooks/useLoading';
import { IcInfoCircle } from '@proton/icons/icons/IcInfoCircle';
import { IcUser } from '@proton/icons/icons/IcUser';
import { baseUseDispatch } from '@proton/react-redux-store/ProtonStoreContext';
import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';
import { BRAND_NAME } from '@proton/shared/lib/constants';
import { getValidActivation } from '@proton/shared/lib/keys/device';
import noop from '@proton/utils/noop';

import AuthDeviceConfirmCodeInput from './AuthDeviceConfirmCodeInput';
import { IconItem, getAuthDevicePlatformIcon, getAuthDevicePlatformIconComponent } from './AuthDeviceItem';
import ConfirmDenyMemberAuthDevice from './ConfirmDenyMemberAuthDevice';
import { confirmPendingMemberAuthDevice, rejectMemberAuthDevice } from './memberAuthDeviceActions';
import type { MemberAuthDevicesState, PendingAdminActivation } from './memberAuthDevices';

interface Props extends Omit<ModalProps<'div'>, 'children' | 'buttons'> {
    pendingMemberAuthDevice: PendingAdminActivation;
}

const MemberAuthDevicesModal = ({ pendingMemberAuthDevice, ...rest }: Props) => {
    const [loading, withLoading] = useLoading();
    const dispatch = baseUseDispatch<ThunkDispatch<MemberAuthDevicesState, ProtonThunkArguments, Action>>();
    const { createNotification } = useNotifications();
    const [confirmationCode, setConfirmationCode] = useState('');
    const errorHandler = useErrorHandler();
    const [rejectModalOpen, setRejectModalOpen] = useState(false);
    const { member, memberAuthDevice } = pendingMemberAuthDevice;
    const isPasswordReset = memberAuthDevice.IsRecovery;

    useEffectOnce(() => {
        dispatch(getMemberAddresses({ member: pendingMemberAuthDevice.member, retry: true })).catch(noop);
    }, []);

    const handleAccept = (confirmationCode: string) => {
        if (loading) {
            return;
        }
        withLoading(
            dispatch(
                confirmPendingMemberAuthDevice({
                    pendingMemberAuthDevice,
                    confirmationCode,
                })
            )
        )
            .then(() => {
                createNotification({
                    text: isPasswordReset
                        ? c('member_password_reset').t`Password reset request approved`
                        : c('sso').t`Access granted`,
                });
                rest.onClose?.();
            })
            .catch(errorHandler);
    };

    const handleReject = () => {
        dispatch(
            rejectMemberAuthDevice({
                memberID: pendingMemberAuthDevice.member.ID,
                memberAuthDevice: pendingMemberAuthDevice.memberAuthDevice,
                type: 'reject',
            })
        ).catch(noop);
        createNotification({
            text: isPasswordReset
                ? c('member_password_reset').t`Password reset request denied`
                : c('sso').t`Access denied`,
        });
        rest.onClose?.();
    };

    const activation = getValidActivation({ addresses: member.Addresses || [], pendingAuthDevice: memberAuthDevice });
    const memberAddress = activation?.address.Email || '';
    const boldedMemberAddress = (
        <span key="member-address" className="text-bold text-break">
            {memberAddress}
        </span>
    );

    return (
        <>
            <ConfirmDenyMemberAuthDevice
                open={rejectModalOpen}
                pendingMemberAuthDevice={pendingMemberAuthDevice}
                onConfirm={async () => {
                    setRejectModalOpen(false);
                    handleReject();
                }}
                onClose={() => {
                    setRejectModalOpen(false);
                }}
            />
            <ModalTwo {...rest} size="small">
                <ModalTwoHeader
                    title={
                        isPasswordReset
                            ? c('member_password_reset').t`Approve password reset?`
                            : c('sso').t`Grant access to user?`
                    }
                />
                <ModalTwoContent>
                    <div className="mb-4">
                        {isPasswordReset
                            ? c('member_password_reset')
                                  .jt`${boldedMemberAddress} requested a password reset for their ${BRAND_NAME} Account.`
                            : c('sso')
                                  .jt`${boldedMemberAddress} is requesting your help to sign in to their ${BRAND_NAME} Account with single sign-on.`}
                    </div>
                    <div className="text-bold mb-2">
                        {isPasswordReset
                            ? c('member_password_reset').t`Enter the confirmation code shown on the user's screen.`
                            : c('sso').t`Enter the confirmation code we sent to this user.`}
                    </div>
                    <div className="my-6">
                        <AuthDeviceConfirmCodeInput
                            value={confirmationCode}
                            onValue={setConfirmationCode}
                            onSubmit={(value) => {
                                handleAccept(value);
                            }}
                        />
                    </div>
                    <div className="mb-4">
                        {c('sso').t`User details:`}
                        <div className="border border-weak rounded mb-4">
                            <IconItem
                                padding={true}
                                icon={getAuthDevicePlatformIconComponent(IcUser)}
                                title={member.Name}
                                info={
                                    <>
                                        {isPasswordReset
                                            ? c('member_password_reset').t`Requested at`
                                            : c('sso').t`Tried to sign in at`}{' '}
                                        <Time>{memberAuthDevice.LastActivityTime}</Time>
                                    </>
                                }
                            />
                            <hr className="border-weak border-bottom m-0" />
                            <IconItem
                                padding={true}
                                icon={getAuthDevicePlatformIconComponent(getAuthDevicePlatformIcon(memberAuthDevice))}
                                title={memberAuthDevice.Name}
                                info={memberAuthDevice.LocalizedClientName}
                            />
                        </div>
                    </div>
                    <Card rounded>
                        <IcInfoCircle className="align-text-top" />{' '}
                        {isPasswordReset
                            ? c('member_password_reset')
                                  .t`Approve only if you've confirmed this request with the user. This will sign them out of all their devices, and they'll then set a new password.`
                            : c('sso')
                                  .t`This will sign the user out of their other devices and they will have to create a new backup password.`}
                    </Card>
                </ModalTwoContent>
                <ModalTwoFooter>
                    <Button
                        onClick={() => {
                            setRejectModalOpen(true);
                        }}
                    >
                        {isPasswordReset ? c('member_password_reset').t`Deny` : c('sso').t`Deny access`}
                    </Button>
                    <Button
                        color="norm"
                        loading={loading}
                        disabled={confirmationCode.length !== 4}
                        onClick={() => {
                            handleAccept(confirmationCode);
                        }}
                    >
                        {isPasswordReset ? c('member_password_reset').t`Approve` : c('sso').t`Grant access`}
                    </Button>
                </ModalTwoFooter>
            </ModalTwo>
        </>
    );
};

export default MemberAuthDevicesModal;
