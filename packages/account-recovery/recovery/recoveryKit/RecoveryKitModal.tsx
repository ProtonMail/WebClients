import { useEffect, useState } from 'react';

import { c } from 'ttag';

import { selectMnemonicData } from '@proton/account/recovery/mnemonic';
import type { DeferredMnemonicData } from '@proton/account/recovery/recoveryKit/generateDeferredMnemonicData';
import { generateRecoveryKitData } from '@proton/account/recovery/recoveryKit/recoveryPhraseActions';
import { useDispatch, useSelector } from '@proton/account/store/hooks';
import { Button } from '@proton/atoms/Button/Button';
import { Loader } from '@proton/atoms/Loader/Loader';
import type { ModalProps } from '@proton/components/components/modalTwo/Modal';
import Modal from '@proton/components/components/modalTwo/Modal';
import ModalContent from '@proton/components/components/modalTwo/ModalContent';
import ModalHeader from '@proton/components/components/modalTwo/ModalHeader';
import Prompt from '@proton/components/components/prompt/Prompt';
import useErrorHandler from '@proton/components/hooks/useErrorHandler';

import { RecoveryKitContent } from './RecoveryKitContent';
import { useSaveRecoveryKit } from './useSaveRecoveryKit';

interface Props extends Omit<ModalProps<'div'>, 'children' | 'buttons'> {
    onSuccess?: () => void;
}

const DownloadRecoveryKitModal = ({ onSuccess, ...rest }: Props) => {
    const dispatch = useDispatch();
    const handleError = useErrorHandler();

    const [recoveryKitData, setRecoveryKitData] = useState<DeferredMnemonicData | null>(null);
    const { loading, saveRecoveryKit } = useSaveRecoveryKit({
        onSent: (sentRecoveryKitData) => {
            setRecoveryKitData(sentRecoveryKitData);
            onSuccess?.();
        },
    });

    useEffect(() => {
        void (async function initialize() {
            try {
                const data = await dispatch(generateRecoveryKitData());
                setRecoveryKitData(data);
            } catch (e) {
                handleError(e);
                // Close as there's nothing meaningful to do at this point
                rest.onClose?.();
            }
        })();
    }, []);

    return (
        <Modal size="medium" {...rest}>
            <ModalHeader title={c('Title').t`Download your recovery phrase`} />
            <ModalContent className="pb-6">
                {!recoveryKitData ? (
                    <div className="flex justify-center py-12">
                        <Loader />
                    </div>
                ) : (
                    <RecoveryKitContent
                        recoveryKitData={recoveryKitData}
                        loading={loading}
                        onSaveRecoveryKit={saveRecoveryKit}
                        continueButton={() => (
                            <Button
                                color="norm"
                                size="large"
                                fullWidth
                                disabled={!recoveryKitData?.hasSentPayload}
                                onClick={rest.onClose}
                            >
                                {c('Action').t`Done`}
                            </Button>
                        )}
                    />
                )}
            </ModalContent>
        </Modal>
    );
};

const RecoveryKitModal = ({ open, onClose, onExit, onSuccess }: Props) => {
    const createMnemonicData = useSelector(selectMnemonicData);
    const [hasConfirmedRegenerate, setHasConfirmedRegenerate] = useState(!createMnemonicData.mnemonicCanBeRegenerated);

    return (
        <>
            {!hasConfirmedRegenerate && (
                <Prompt
                    open={open}
                    title={c('Title').t`Deactivate current phrase?`}
                    buttons={[
                        <Button
                            color="danger"
                            onClick={() => {
                                setHasConfirmedRegenerate(true);
                            }}
                        >
                            {c('Action').t`Continue`}
                        </Button>,
                        <Button onClick={onClose}>{c('Action').t`Cancel`}</Button>,
                    ]}
                    onClose={onClose}
                    onExit={onExit}
                >
                    <p className="m-0">
                        {c('Info').t`Generating a new recovery phrase will deactivate your current recovery phrase.`}
                    </p>
                </Prompt>
            )}
            {hasConfirmedRegenerate && (
                <DownloadRecoveryKitModal open={open} onClose={onClose} onExit={onExit} onSuccess={onSuccess} />
            )}
        </>
    );
};

export default RecoveryKitModal;
