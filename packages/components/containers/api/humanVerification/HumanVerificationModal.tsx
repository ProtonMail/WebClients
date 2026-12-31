import { useState } from 'react';

import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import type { ModalProps } from '@proton/atoms/Modal/Modal';
import { Modal } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';
import useLoading from '@proton/hooks/useLoading';
import { getApiError } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import {
    type HumanVerificationMethodType,
    type HumanVerificationResult,
    HumanVerificationSteps,
    type VerificationModel,
} from '@proton/shared/lib/interfaces/HumanVerification';
import { useTheme } from '@proton/theme/ThemeProvider';
import noop from '@proton/utils/noop';

import HumanVerificationForm, { type RenderSessionNotification } from './HumanVerificationForm';
import { isVerifyAddressOwnership } from './helper';

export interface HumanVerificationModalProps<
    T extends { humanVerificationResult?: HumanVerificationResult },
> extends ModalProps {
    api: Api;
    title?: string;
    token: string;
    renderSessionNotification?: RenderSessionNotification;
    methods: HumanVerificationMethodType[];
    onSuccess: (data: T, verificationModel?: VerificationModel) => void;
    onVerify: (token: string, tokenType: HumanVerificationMethodType) => Promise<T>;
    onError: (error: any) => void;
}

const HumanVerificationModal = <T extends { humanVerificationResult?: HumanVerificationResult }>({
    api,
    title: maybeTitle,
    token,
    renderSessionNotification,
    methods = [],
    onSuccess,
    onVerify,
    onError,
    onClose = noop,
    ...rest
}: HumanVerificationModalProps<T>) => {
    const theme = useTheme();
    const title = maybeTitle || c('Title').t`Human verification`;
    const { createNotification } = useNotifications();
    const [loading, withLoading] = useLoading();
    const [step, setStep] = useState(HumanVerificationSteps.ENTER_DESTINATION);

    const [isMandatory, setIsMandatory] = useState<boolean>(true);

    const handleSubmit = async (
        token: string,
        tokenType: HumanVerificationMethodType,
        verificationModel?: VerificationModel
    ) => {
        if (loading) {
            return;
        }
        try {
            const result = await onVerify(token, tokenType);
            createNotification({ text: c('Success').t`Verification successful` });
            if (result) {
                result.humanVerificationResult = {
                    token,
                    tokenType,
                    verificationModel,
                };
            }
            onSuccess(result);
            onClose();
        } catch (error: any) {
            const { code } = getApiError(error);

            // No code was entered, and polling has already stopped, so there is nothing to retry.
            if (tokenType === 'session-notification') {
                onError(error);
                onClose();
                return;
            }

            // Code methods report a wrong or expired code themselves; a CAPTCHA closes the modal, so it needs the notification
            if (tokenType === 'captcha' && code === API_CUSTOM_ERROR_CODES.TOKEN_INVALID) {
                createNotification({ text: c('Error').t`Invalid verification code`, type: 'error' });
            }

            // Captcha is just given one attempt, and if the resubmitted request did not give invalid token,
            // it probably means the verification succeeded, but the original request failed. So then we error out.
            if (tokenType === 'captcha' || code !== API_CUSTOM_ERROR_CODES.TOKEN_INVALID) {
                onError(error);
                onClose();
                return;
            }

            throw error;
        }
    };

    return (
        <Modal
            className="human-verification-modal"
            size="small"
            onClose={onClose}
            data-testid="verification"
            disableCloseOnEscape={isMandatory}
            {...rest}
        >
            <ModalHeader title={title} hasClose={!isMandatory} />
            <ModalContent>
                <HumanVerificationForm
                    api={api}
                    theme={theme.information.dark ? 'dark' : undefined}
                    step={step}
                    onChangeStep={setStep}
                    onSubmit={(token, tokenType, verificationModel) =>
                        withLoading(handleSubmit(token, tokenType, verificationModel))
                    }
                    onClose={onClose}
                    methods={methods}
                    token={token}
                    renderSessionNotification={renderSessionNotification}
                    onLoaded={(ownershipCache) => {
                        setIsMandatory(isVerifyAddressOwnership(ownershipCache['ownership-email'].result));
                    }}
                />
            </ModalContent>
        </Modal>
    );
};

export default HumanVerificationModal;
