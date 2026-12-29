import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import SettingsLink from '@proton/components/components/link/SettingsLink';
import type { PromptProps } from '@proton/components/components/prompt/Prompt';
import Prompt from '@proton/components/components/prompt/Prompt';
import { useNotifyErrorHandler } from '@proton/components/hooks/useErrorHandler';
import { FeatureCode } from '@proton/features/interface';
import useFeature from '@proton/features/useFeature';
import useLoading from '@proton/hooks/useLoading';

interface Props extends Omit<PromptProps, 'title' | 'buttons' | 'children'> {
    onDismissalCanceled: () => void;
    onDismissalConfirmed: () => void;
}

const RecoverDataConfirmModal = ({ onDismissalCanceled, onDismissalConfirmed, onClose, ...props }: Props) => {
    const [dismissing, withDismissing] = useLoading();
    const { update: setDismissedRecoverDataCard } = useFeature(FeatureCode.DismissedRecoverDataCard);
    const handleError = useNotifyErrorHandler();

    const handleConfirm = async () => {
        try {
            await withDismissing(setDismissedRecoverDataCard(true));
        } catch (error) {
            handleError(error);
            return;
        }

        onDismissalConfirmed();
        onClose?.();
    };

    const handleCancel = () => {
        onDismissalCanceled();
        onClose?.();
    };

    const boldDataLocked = (
        <b key="data-locked-bold-text">{
            // translator: Full sentence is 'The Data locked message will no longer be shown, but you can still unlock your data under Encryption and keys.'
            c('Info').t`Data locked`
        }</b>
    );

    const encryptionAndKeysLink = (
        <SettingsLink path="/encryption-keys" key="link">{
            // translator: Full sentence is 'The Data locked message will no longer be shown, but you can still unlock your data under Encryption and keys.'
            c('Link').t`Encryption and keys`
        }</SettingsLink>
    );

    return (
        <Prompt
            {...props}
            onClose={onClose}
            title={c('Title').t`Don't show again?`}
            buttons={[
                <Button color="danger" onClick={handleConfirm} loading={dismissing}>
                    {c('Action').t`Don't show again`}
                </Button>,
                <Button onClick={handleCancel} disabled={dismissing}>{c('Action').t`Cancel`}</Button>,
            ]}
        >
            <p>
                {
                    // translator: Full sentence is 'The Data locked message will no longer be shown, but you can still unlock your data under Encryption and keys.'
                    c('Info')
                        .jt`The ${boldDataLocked} message will no longer be shown, but you can still unlock your data under ${encryptionAndKeysLink}.`
                }
            </p>
        </Prompt>
    );
};

export default RecoverDataConfirmModal;
