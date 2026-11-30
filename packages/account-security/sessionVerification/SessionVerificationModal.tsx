import { useEffect, useState } from 'react';

import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import { Button } from '@proton/atoms/Button/Button';
import { InlineLinkButton } from '@proton/atoms/InlineLinkButton/InlineLinkButton';
import type { ModalProps } from '@proton/components/components/modalTwo/Modal';
import ModalTwo from '@proton/components/components/modalTwo/Modal';
import ModalTwoContent from '@proton/components/components/modalTwo/ModalContent';
import ModalTwoFooter from '@proton/components/components/modalTwo/ModalFooter';
import ModalTwoHeader from '@proton/components/components/modalTwo/ModalHeader';
import useLoading from '@proton/hooks/useLoading';
import { BRAND_NAME } from '@proton/shared/lib/constants';

import SessionVerificationDetails from './SessionVerificationDetails';
import type { SessionVerificationRequest } from './slice';

interface Props extends Omit<ModalProps, 'children' | 'size' | 'title'> {
    request: SessionVerificationRequest;
    isPending: boolean;
    onApprove: () => Promise<void>;
    onDeny: () => Promise<void>;
    onReviewSessions: () => void;
    onChangePassword: () => void;
}

// ModalTwo rather than Prompt, which binds Enter to a button and could approve a stranger's sign-in
const SessionVerificationModal = ({
    request,
    isPending,
    onApprove,
    onDeny,
    onReviewSessions,
    onChangePassword,
    ...modalProps
}: Props) => {
    const { createNotification } = useNotifications();
    const [loadingApprove, withLoadingApprove] = useLoading();
    const [loadingDeny, withLoadingDeny] = useLoading();
    const [step, setStep] = useState<'decide' | 'blocked'>('decide');
    const [callFailed, setCallFailed] = useState(false);
    const answering = loadingApprove || loadingDeny;

    // Answered elsewhere or expired. Not while answering here: our own answer drops the request too.
    useEffect(() => {
        if (!isPending && step === 'decide' && !answering && modalProps.open) {
            createNotification({ text: c('Info').t`This sign-in request is no longer pending` });
            modalProps.onClose?.();
        }
    }, [isPending, step, answering, modalProps.open]);

    const handleApprove = async () => {
        await onApprove();
        createNotification({ text: c('Info').t`Sign-in approved` });
        modalProps.onClose?.();
    };

    const handleDeny = async () => {
        await onDeny();
        setStep('blocked');
    };

    const reviewSessions = (
        <InlineLinkButton
            key="review-sessions"
            onClick={() => {
                modalProps.onClose?.();
                onReviewSessions();
            }}
        >
            {c('Action').t`review your active sessions`}
        </InlineLinkButton>
    );

    if (step === 'blocked') {
        return (
            <ModalTwo {...modalProps} disableCloseOnEscape>
                <ModalTwoHeader title={c('Title').t`Sign-in blocked`} hasClose={false} />
                <ModalTwoContent>
                    <p className="mt-0 mb-0">
                        {c('Info')
                            .jt`Since someone else may know your password, change it now and ${reviewSessions} to make sure no one else has access.`}
                    </p>
                </ModalTwoContent>
                <ModalTwoFooter>
                    <Button onClick={modalProps.onClose}>{c('Action').t`Not now`}</Button>
                    <Button
                        color="norm"
                        onClick={() => {
                            modalProps.onClose?.();
                            onChangePassword();
                        }}
                    >
                        {c('Action').t`Change password`}
                    </Button>
                </ModalTwoFooter>
            </ModalTwo>
        );
    }

    // Every way out is an answer, until sending one fails
    return (
        <ModalTwo {...modalProps} disableCloseOnEscape={!callFailed}>
            <ModalTwoHeader title={c('Title').t`Are you trying to sign in?`} hasClose={callFailed} />
            <ModalTwoContent>
                <p className="mt-0 mb-4">
                    {c('Info')
                        .t`A sign-in attempt to your ${BRAND_NAME} Account was made using your password. Confirm it was you to continue.`}
                </p>

                <SessionVerificationDetails request={request} />
            </ModalTwoContent>
            <ModalTwoFooter>
                <Button
                    color="danger"
                    shape="outline"
                    loading={loadingDeny}
                    disabled={loadingApprove}
                    onClick={() => withLoadingDeny(handleDeny()).catch(() => setCallFailed(true))}
                >
                    {c('Action').t`No, it wasn't me`}
                </Button>
                <Button
                    color="norm"
                    loading={loadingApprove}
                    disabled={loadingDeny}
                    onClick={() => withLoadingApprove(handleApprove()).catch(() => setCallFailed(true))}
                >
                    {c('Action').t`Yes, it was me`}
                </Button>
            </ModalTwoFooter>
        </ModalTwo>
    );
};

export default SessionVerificationModal;
