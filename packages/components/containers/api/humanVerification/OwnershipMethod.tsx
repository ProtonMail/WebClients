import type { MutableRefObject, ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';

import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import { Button } from '@proton/atoms/Button/Button';
import { Loader } from '@proton/atoms/Loader/Loader';
import useLoading from '@proton/hooks/useLoading';
import { getApiError, getApiErrorMessage } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import {
    getVerificationDataRoute,
    sendVerificationCode,
    verifyVerificationCode,
} from '@proton/shared/lib/api/verification';
import { API_CUSTOM_ERROR_CODES, HTTP_ERROR_CODES } from '@proton/shared/lib/errors';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import type {
    HumanVerificationMethodType,
    OwnershipCache,
    OwnershipVerificationModel,
    VerificationDataResult,
    VerificationModel,
    VerificationTokenResult,
} from '@proton/shared/lib/interfaces/HumanVerification';
import { HumanVerificationSteps } from '@proton/shared/lib/interfaces/HumanVerification';

import SettingsLink from '../../../components/link/SettingsLink';
import RequestNewCodeModal from './RequestNewCodeModal';
import Text from './Text';
import VerifyCodeForm from './VerifyCodeForm';
import accountVerified from './account-verified.svg';
import { isVerifyAddressOwnership } from './helper';

const formatMessage = (text: string, embolden: string): ReactNode => {
    const index = embolden ? text.indexOf(embolden) : -1;
    if (index === -1) {
        return text;
    }
    return (
        <>
            {text.slice(0, index)}
            <strong>{embolden}</strong>
            {formatMessage(text.slice(index + embolden.length), embolden)}
        </>
    );
};

// The API retires the last sent code at its 3rd wrong guess (VerifyCodeService::MAX_VALID_CODES)
const MAX_WRONG_CODES = 3;

const getOwnershipData = async ({
    token,
    method,
    cacheRef,
    api,
    createNotification,
}: {
    token: string;
    method: 'ownership-email' | 'ownership-sms';
    cacheRef: MutableRefObject<OwnershipCache>;
    api: Api;
    createNotification: ReturnType<typeof useNotifications>['createNotification'];
}) => {
    const cache = cacheRef.current[method];
    if (cache.promise === undefined) {
        cache.promise = (async () => {
            const [dataOutcome, sendOutcome] = await Promise.allSettled([
                api<VerificationDataResult>(getVerificationDataRoute(token, method)),
                // Automatically send the code the first time
                api<null>({ ...sendVerificationCode(token, method), silence: true }),
            ]);

            if (dataOutcome.status === 'rejected') {
                throw dataOutcome.reason;
            } else if (sendOutcome.status === 'rejected') {
                const errorMessage = getApiErrorMessage(sendOutcome.reason);
                createNotification({
                    type: 'error',
                    text: errorMessage || c('Error').t`We couldn’t send a verification code using this method.`,
                });
            }
            return dataOutcome.value;
        })();
    }
    const verificationData = await cache.promise;
    const result: OwnershipVerificationModel = {
        method,
        value: verificationData.ChallengeDestination,
        type: verificationData.ChallengeType,
        description: verificationData.ChallengeText,
    };
    cache.result = result;
    return result;
};

interface Props {
    method: 'ownership-sms' | 'ownership-email';
    onSubmit: (token: string, tokenType: HumanVerificationMethodType) => void;
    onClose: () => void;
    onError: (e: unknown) => void;
    token: string;
    api: Api;
    step: HumanVerificationSteps;
    onChangeStep: (step: HumanVerificationSteps) => void;
    ownershipCacheRef: MutableRefObject<OwnershipCache>;
    onLoaded: () => void;
    verifyApp?: boolean;
    isEmbedded?: boolean;
}

const OwnershipMethod = ({
    api,
    token,
    method,
    step,
    onLoaded,
    onChangeStep,
    ownershipCacheRef,
    onSubmit,
    onClose,
    onError,
    verifyApp,
    isEmbedded,
}: Props) => {
    const [loading, withLoading] = useLoading();
    const { createNotification } = useNotifications();
    const [newCodeModal, setNewCodeModal] = useState(false);
    const [, forceRender] = useState<any>();

    const verificationModel = ownershipCacheRef.current[method]?.result;

    useEffect(() => {
        let isActive = true;
        getOwnershipData({ method, token, api, cacheRef: ownershipCacheRef, createNotification })
            .then(() => {
                if (!isActive) {
                    return;
                }
                flushSync(() => {
                    // Force render to get the new cache
                    forceRender({});
                    // Trigger the loaded callback after render
                    onLoaded();
                });
            })
            .catch(onError);
        return () => {
            isActive = false;
        };
    }, [method]);

    const handleCode = async (code: string, verificationModel: VerificationModel) => {
        if (verificationModel.method !== 'ownership-email' && verificationModel.method !== 'ownership-sms') {
            throw new Error('Invalid verification model');
        }
        try {
            const { Token } = await api<VerificationTokenResult>({
                ...verifyVerificationCode(token, method, code),
                // A wrong code gets the invalid code screen below, not also a notification with the same text
                silence: [API_CUSTOM_ERROR_CODES.TOKEN_INVALID],
            });
            await onSubmit(Token, verificationModel.method);
            // Only a separate browser window needs to send the user back; an embedding app closes the page itself.
            if (verifyApp && !isEmbedded) {
                onChangeStep(HumanVerificationSteps.SUCCESSFUL_CODE);
            }
        } catch (error: any) {
            const { code, status } = getApiError(error);

            if (code !== API_CUSTOM_ERROR_CODES.TOKEN_INVALID) {
                return;
            }

            // The same code with another status means the verification itself expired, which no code can fix
            if (status !== HTTP_ERROR_CODES.UNPROCESSABLE_ENTITY) {
                createNotification({ type: 'error', text: getApiErrorMessage(error) || c('Error').t`Unknown error` });
                return;
            }

            const cache = ownershipCacheRef.current[method];
            cache.wrongCodes = (cache.wrongCodes ?? 0) + 1;
            onChangeStep(HumanVerificationSteps.INVALID_CODE);
        }
    };

    const handleSendCode = async (verificationModel: OwnershipVerificationModel) => {
        await api(sendVerificationCode(token, method));
        ownershipCacheRef.current[method].wrongCodes = 0;
        const methodTo = verificationModel.value;
        createNotification({ text: c('Success').t`Code sent to ${methodTo}` });
        onChangeStep(HumanVerificationSteps.ENTER_DESTINATION);
    };

    if (!verificationModel) {
        return <Loader />;
    }

    if (step === HumanVerificationSteps.INVALID_CODE) {
        return (
            <>
                <h1 className="h6 text-bold">{c('Title').t`Invalid verification code`}</h1>
                <p>{c('Info').t`Would you like to receive a new verification code?`}</p>
                <Button
                    fullWidth
                    size="large"
                    color="norm"
                    type="button"
                    loading={loading}
                    onClick={async () => {
                        await withLoading(handleSendCode(verificationModel));
                    }}
                >
                    {c('Action').t`Request new code`}
                </Button>
                {/* Until the sent code is retired, a typo needs no new code */}
                {(ownershipCacheRef.current[method].wrongCodes ?? 0) < MAX_WRONG_CODES && (
                    <Button
                        fullWidth
                        className="mt-2"
                        size="large"
                        color="weak"
                        type="button"
                        disabled={loading}
                        onClick={() => onChangeStep(HumanVerificationSteps.ENTER_DESTINATION)}
                    >
                        {c('Action').t`Try again`}
                    </Button>
                )}
            </>
        );
    }

    if (step === HumanVerificationSteps.SUCCESSFUL_CODE) {
        return (
            <>
                <div className="text-center">
                    <img src={accountVerified} alt="verification successful" />
                    <p>{c('Info').t`You can now return to the application to continue`}</p>
                </div>
            </>
        );
    }

    return (
        <>
            <RequestNewCodeModal
                open={newCodeModal}
                onEdit={onClose}
                onClose={() => setNewCodeModal(false)}
                onResend={() => handleSendCode(verificationModel)}
                verificationModel={verificationModel}
            />
            <VerifyCodeForm
                description={
                    <Text className="text-pre-wrap">
                        {formatMessage(verificationModel.description, verificationModel.value)}
                    </Text>
                }
                footer={
                    isVerifyAddressOwnership(verificationModel) && !verifyApp ? (
                        <div className="mt-2">
                            <hr />
                            <div className="text-center mt-5 mb-5">
                                <SettingsLink path="/account-password?action=edit-email" reloadDocument={true}>
                                    {c('Info').t`Edit email address`}
                                </SettingsLink>
                            </div>
                        </div>
                    ) : null
                }
                verification={verificationModel}
                onSubmit={handleCode}
                onNoReceive={() => {
                    setNewCodeModal(true);
                }}
            />
        </>
    );
};

export default OwnershipMethod;
