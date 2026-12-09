import type { ModalProps } from '@proton/components/components/modalTwo/Modal';
import ModalTwo from '@proton/components/components/modalTwo/Modal';
import AuthModal from '@proton/components/containers/password/AuthModal';
import { unlockPasswordChanges } from '@proton/shared/lib/api/user';
import noop from '@proton/utils/noop';

import {
    ConfirmStep,
    ErrorStep,
    KeepRecoveryPhraseStep,
    ProgressStep,
    RecoveryKitStep,
    SuccessStep,
} from './PostQuantumOptInSteps';
import type { PostQuantumResumeStage } from './postQuantumOptInState';
import { usePostQuantumOptIn } from './usePostQuantumOptIn';

interface Props extends ModalProps {
    /** open modal at this stage if key setup got interrupted after the opt-in was completed */
    resumeStages?: PostQuantumResumeStage[];
}

const PostQuantumOptInModal = ({ resumeStages, ...rest }: Props) => {
    const optIn = usePostQuantumOptIn({ resumeStages });
    const { state, handle } = optIn;

    // One modal stays mounted across the steps: a new ModalTwo per step would replay its enter animation on every change.
    // The progress step can't be closed, since the key generation and the phrase update would keep running unseen.
    // Neither can the recovery kit: its new phrase is only saved when downloaded or copied, and the old one no longer works.
    return (
        <>
            <ModalTwo
                size="medium"
                {...rest}
                disableCloseOnEscape={state.step === 'progress' || state.step === 'recoveryKit'}
            >
                {state.step === 'confirmation' && (
                    <ConfirmStep
                        {...optIn.confirmation}
                        onConfirm={() => handle({ type: 'confirmed' })}
                        onClose={rest.onClose}
                    />
                )}
                {state.step === 'keepRecoveryPhrase' && (
                    <KeepRecoveryPhraseStep
                        onKeep={(mnemonic) => handle({ type: 'keepRecoveryPhrase', mnemonic })}
                        onSkip={() => handle({ type: 'skipRecoveryPhrase' })}
                    />
                )}
                {state.step === 'progress' && (
                    <ProgressStep
                        stage={state.stage}
                        withRecoveryPhrase={optIn.withRecoveryPhrase}
                        isResume={!!resumeStages}
                    />
                )}
                {state.step === 'recoveryKit' && (
                    <RecoveryKitStep
                        recoveryKitData={state.recoveryKitData}
                        onDone={() => handle({ type: 'recoveryKitDone' })}
                    />
                )}
                {state.step === 'success' && (
                    <SuccessStep recoveryPhraseFailed={state.recoveryPhraseFailed} onClose={rest.onClose} />
                )}
                {state.step === 'error' && <ErrorStep failedStage={state.failedStage} onClose={rest.onClose} />}
            </ModalTwo>
            {optIn.authModal.render && (
                <AuthModal
                    {...optIn.authModal.props}
                    scope="password"
                    config={unlockPasswordChanges()}
                    // Cancelling only closes the prompt, back to the confirmation
                    onCancel={noop}
                    onSuccess={() => handle({ type: 'authenticated' })}
                />
            )}
        </>
    );
};

export default PostQuantumOptInModal;
