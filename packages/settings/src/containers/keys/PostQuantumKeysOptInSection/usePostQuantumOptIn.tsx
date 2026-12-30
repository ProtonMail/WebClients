import { useState } from 'react';

import {
    generateRecoveryKitData,
    keepRecoveryPhrase,
} from '@proton/account-recovery/recovery/recoveryKit/recoveryPhraseActions';
import { generatePqcAddressKeys, generatePqcUserKey, optInToPqc } from '@proton/account/addressKeys/pqcActions';
import { selectMnemonicData } from '@proton/account/recovery/mnemonic';
import { selectRecoveryFileData } from '@proton/account/recovery/recoveryFileActions';
import { useModalState } from '@proton/atoms/Modal/useModalState';
import useErrorHandler from '@proton/components/hooks/useErrorHandler';
import useEffectOnce from '@proton/hooks/useEffectOnce';
import { useActiveOutgoingE2EEForwardings } from '@proton/mail/store/forwarding/hooks';
import { useDispatch, useSelector } from '@proton/redux-shared-store/sharedProvider';

import {
    type PostQuantumOptInState,
    type PostQuantumResumeStage,
    type PqcOptInStage,
    getStateAfterFailure,
} from './postQuantumOptInState';

type PostQuantumOptInUserEvent =
    | { type: 'confirmed' }
    | { type: 'authenticated' }
    | { type: 'resumed' }
    | { type: 'keepRecoveryPhrase'; mnemonic: string }
    | { type: 'skipRecoveryPhrase' }
    | { type: 'recoveryKitDone' };

/** A stage of the opt-in, run with the event that started it */
interface Stage<E = unknown> {
    name: PqcOptInStage;
    run: (event: E) => Promise<unknown>;
}

export const usePostQuantumOptIn = ({ resumeStages }: { resumeStages?: PostQuantumResumeStage[] }) => {
    const dispatch = useDispatch();
    const handleError = useErrorHandler();
    const { isMnemonicSet, hasOutdatedMnemonic, loading: loadingMnemonic } = useSelector(selectMnemonicData);
    const { hasCurrentRecoveryFile, loading: loadingRecoveryFile } = useSelector(selectRecoveryFileData);
    const [activeOutgoingE2EEForwardings, loadingOutgoingAddressForwardings] = useActiveOutgoingE2EEForwardings();
    // Fixed once the keys start: they change the phrase status while the stages run
    const [withRecoveryPhrase, setWithRecoveryPhrase] = useState(false);
    const [authModalProps, setAuthModalOpen, renderAuthModal] = useModalState();
    const [state, setState] = useState<PostQuantumOptInState>(
        resumeStages ? { step: 'progress' } : { step: 'confirmation' }
    );

    const stages = {
        optIn: { name: 'optIn', run: () => dispatch(optInToPqc()) },
        accountKey: {
            name: 'accountKey',
            // Saving the recovery phrase afterwards needs the password scope that creating the key would consume
            run: () => dispatch(generatePqcUserKey({ persistPasswordScope: withRecoveryPhrase })),
        },
        addressKeys: { name: 'addressKeys', run: () => dispatch(generatePqcAddressKeys()) },
        keepRecoveryPhrase: {
            name: 'recoveryPhrase',
            run: (event: { mnemonic: string }) => dispatch(keepRecoveryPhrase(event.mnemonic)),
        },
        newRecoveryPhrase: {
            name: 'recoveryPhrase',
            // A new phrase is only sent once the user saves it
            run: async () =>
                setState({ step: 'recoveryKit', recoveryKitData: await dispatch(generateRecoveryKitData()) }),
        },
    } satisfies Record<string, Stage<never>>;
    const keyStages = resumeStages
        ? resumeStages.map((name) => stages[name])
        : [stages.optIn, stages.accountKey, stages.addressKeys];

    // Runs the stages in order, stopping at the first failure
    const runStages = async <E,>(stages: Stage<E>[], event: E) => {
        for (const stage of stages) {
            setState({ step: 'progress', stage: stage.name });
            try {
                await stage.run(event);
            } catch (error) {
                // eslint-disable-next-line no-console
                console.error(error);
                handleError(error);
                setState(getStateAfterFailure(stage.name));
                return;
            }
        }
        // A new phrase already moved on to its recovery kit
        setState((state) => (state.step === 'progress' ? { step: 'success' } : state));
    };

    // Never rejects: a failure moves on to its failure step
    const start = <E,>(stages: Stage<E>[], event: E) => {
        void runStages(stages, event);
    };

    // Events the steps send
    const handle = (event: PostQuantumOptInUserEvent) => {
        switch (event.type) {
            case 'confirmed':
                // Asked over the confirmation before anything runs: asking on the account key creation would
                // interrupt the key generation if the user cancels
                return setAuthModalOpen(true);
            case 'authenticated':
            case 'resumed':
                // Users whose recovery phrase the new keys make outdated choose to keep or replace it before the keys
                // are generated: a current phrase when a new account key is coming (address keys don't affect it), or
                // an outdated one, which is what an interrupted opt-in leaves when it's resumed.
                // shortcut: the password scope expires after 10 minutes, so a user who takes longer to find their
                // phrase is asked for the password again by the account key; cancelling that ends on the error step
                if (hasOutdatedMnemonic || (isMnemonicSet && keyStages.some(({ name }) => name === 'accountKey'))) {
                    setWithRecoveryPhrase(true);
                    return setState({ step: 'keepRecoveryPhrase' });
                }
                return start(keyStages, event);
            case 'keepRecoveryPhrase':
                return start([...keyStages, stages.keepRecoveryPhrase], event);
            case 'skipRecoveryPhrase':
                return start([...keyStages, stages.newRecoveryPhrase], event);
            case 'recoveryKitDone':
                return setState({ step: 'success' });
        }
    };

    useEffectOnce(() => {
        if (resumeStages) {
            handle({ type: 'resumed' });
        }
    });

    return {
        state,
        withRecoveryPhrase,
        authModal: { props: authModalProps, render: renderAuthModal },
        confirmation: {
            // What the new keys invalidate; an outdated phrase already is
            showRecoveryWarning: isMnemonicSet || hasCurrentRecoveryFile,
            showForwardingWarning: activeOutgoingE2EEForwardings.length > 0,
            loading: loadingOutgoingAddressForwardings || loadingMnemonic || loadingRecoveryFile,
        },
        handle,
    };
};
