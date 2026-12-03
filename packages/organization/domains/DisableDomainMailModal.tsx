import { useState } from 'react';

import { c } from 'ttag';

import { disableDomainMail } from '@proton/account/domains/actions';
import { useNotifications } from '@proton/app-context/useNotifications';
import { Button } from '@proton/atoms/Button/Button';
import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import { Progress } from '@proton/atoms/Progress/Progress';
import type { ModalProps } from '@proton/components/components/modalTwo/Modal';
import ModalTwo from '@proton/components/components/modalTwo/Modal';
import ModalTwoContent from '@proton/components/components/modalTwo/ModalContent';
import ModalTwoFooter from '@proton/components/components/modalTwo/ModalFooter';
import ModalTwoHeader from '@proton/components/components/modalTwo/ModalHeader';
import useBeforeUnload from '@proton/components/hooks/useBeforeUnload';
import useErrorHandler from '@proton/components/hooks/useErrorHandler';
import useLoading from '@proton/hooks/useLoading';
import { useDispatch } from '@proton/redux-shared-store/sharedProvider';
import type { Domain } from '@proton/shared/lib/interfaces/Domain';
import noop from '@proton/utils/noop';

interface Props extends ModalProps {
    domain: Domain;
}

const DisableDomainMailModal = ({ domain, onClose, ...rest }: Props) => {
    const { createNotification } = useNotifications();
    const dispatch = useDispatch();
    const [loading, withLoading] = useLoading();
    const handleError = useErrorHandler();
    const [progress, setProgress] = useState<{ converted: number; total: number }>();

    useBeforeUnload(loading);

    const handleConfirm = async () => {
        await dispatch(disableDomainMail({ domain, onProgress: setProgress }));
        onClose?.();
        createNotification({ text: c('Success message').t`Domain is now used for SSO only` });
    };

    const domainName = (
        <strong key="domain" className="text-break">
            {domain.DomainName}
        </strong>
    );

    return (
        <ModalTwo size="medium" disableCloseOnEscape={loading} {...rest} onClose={loading ? noop : onClose}>
            {loading ? (
                <>
                    <ModalTwoHeader title={c('Disable domain mail').t`Converting addresses`} hasClose={false} />
                    <ModalTwoContent>
                        <div className="flex flex-nowrap items-center gap-3">
                            <CircleLoader className="color-primary shrink-0" />
                            <span>
                                {c('Disable domain mail')
                                    .jt`Converting the addresses on ${domainName} to external addresses.`}
                            </span>
                        </div>
                        {progress && progress.total > 0 && (
                            <>
                                <Progress
                                    className="progress-bar--norm mt-4"
                                    value={progress.converted}
                                    max={progress.total}
                                />
                                <span className="mt-2">
                                    {progress.converted} / {progress.total}
                                </span>
                            </>
                        )}
                        <p className="mt-4 mb-0 color-weak">
                            {c('Info')
                                .t`This could take some time. Please do not close this page or disconnect from the internet.`}
                        </p>
                    </ModalTwoContent>
                </>
            ) : (
                <>
                    <ModalTwoHeader title={c('Disable domain mail').t`Use domain for SSO only?`} />
                    <ModalTwoContent>
                        <p className="mt-0">
                            {c('Disable domain mail')
                                .jt`All addresses on ${domainName} will become external addresses. They will no longer send or receive email, and end-to-end encryption will be turned off for them. Users can still sign in with SSO.`}
                        </p>
                        <p className="mb-0">
                            {c('Disable domain mail')
                                .t`Addresses of private users can't be converted. Disable them before you continue.`}
                        </p>
                    </ModalTwoContent>
                    <ModalTwoFooter>
                        <Button onClick={onClose}>{c('Action').t`Cancel`}</Button>
                        <Button
                            color="danger"
                            onClick={() => {
                                withLoading(handleConfirm()).catch(handleError);
                            }}
                        >
                            {c('Disable domain mail').t`Use for SSO only`}
                        </Button>
                    </ModalTwoFooter>
                </>
            )}
        </ModalTwo>
    );
};

export default DisableDomainMailModal;
