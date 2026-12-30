import type { DeferredMnemonicData } from '@proton/account-recovery/recovery/recoveryKit/generateDeferredMnemonicData';
import type { DecryptedAddressKey, DecryptedKey } from '@proton/shared/lib/interfaces/Key';

export type PqcOptInStage = 'optIn' | 'accountKey' | 'addressKeys' | 'recoveryPhrase';

export type PostQuantumResumeStage = 'accountKey' | 'addressKeys';

/**
 * The key stages left to run when the opt-in went through but some post-quantum keys are missing.
 * A new account key needs new address keys too.
 * No need to check the key algorithm, since v6 keys can only be imported after the opt-in.
 */
export const getPostQuantumResumeStages = ({
    supportsV6Keys,
    userKeys,
    addresses,
}: {
    supportsV6Keys: boolean;
    userKeys: DecryptedKey[];
    addresses: { keys: DecryptedAddressKey[] }[];
}): PostQuantumResumeStage[] | undefined => {
    if (!supportsV6Keys) {
        return;
    }
    if (userKeys[0] && !userKeys[0].privateKey.isPrivateKeyV6()) {
        return ['accountKey', 'addressKeys'];
    }
    if (addresses.some(({ keys }) => keys.every(({ privateKey }) => !privateKey.isPrivateKeyV6()))) {
        return ['addressKeys'];
    }
};

export type PostQuantumOptInState =
    | { step: 'confirmation' }
    | { step: 'progress'; stage?: PqcOptInStage }
    | { step: 'keepRecoveryPhrase' }
    | { step: 'recoveryKit'; recoveryKitData: DeferredMnemonicData }
    | { step: 'success'; recoveryPhraseFailed?: boolean }
    | { step: 'error'; failedStage: PqcOptInStage };

/** Where a failed stage leaves the opt-in */
export const getStateAfterFailure = (stage: PqcOptInStage): PostQuantumOptInState =>
    // After a recovery phrase failure the keys are ready, only the phrase is left to set up again
    stage === 'recoveryPhrase'
        ? { step: 'success', recoveryPhraseFailed: true }
        : { step: 'error', failedStage: stage };
