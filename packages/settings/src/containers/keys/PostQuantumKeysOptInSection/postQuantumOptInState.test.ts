import type { DecryptedAddressKey } from '@proton/shared/lib/interfaces/Key';

import { getPostQuantumResumeStages, getStateAfterFailure } from './postQuantumOptInState';

describe('getStateAfterFailure', () => {
    it('shows the failed key stage', () => {
        expect(getStateAfterFailure('addressKeys')).toEqual({ step: 'error', failedStage: 'addressKeys' });
    });

    it('ends on success with a reminder when only the recovery phrase failed, since the keys are ready', () => {
        expect(getStateAfterFailure('recoveryPhrase')).toEqual({ step: 'success', recoveryPhraseFailed: true });
    });
});

describe('getPostQuantumResumeStages', () => {
    // Only the key version is read
    const key = (isV6: boolean) => ({ privateKey: { isPrivateKeyV6: () => isV6 } }) as unknown as DecryptedAddressKey;
    const v6Key = key(true);
    const v4Key = key(false);

    it('does not resume before the opt-in', () => {
        expect(
            getPostQuantumResumeStages({ supportsV6Keys: false, userKeys: [v4Key], addresses: [{ keys: [v4Key] }] })
        ).toBeUndefined();
    });

    it('resumes from the account key when the primary account key is not v6', () => {
        expect(
            getPostQuantumResumeStages({
                supportsV6Keys: true,
                userKeys: [v4Key, v6Key],
                addresses: [{ keys: [v6Key] }],
            })
        ).toEqual(['accountKey', 'addressKeys']);
    });

    it('resumes from the address keys when an address has no v6 key', () => {
        expect(
            getPostQuantumResumeStages({
                supportsV6Keys: true,
                userKeys: [v6Key],
                addresses: [{ keys: [v6Key, v4Key] }, { keys: [v4Key] }],
            })
        ).toEqual(['addressKeys']);
    });

    it('does not resume when every key is in place', () => {
        expect(
            getPostQuantumResumeStages({
                supportsV6Keys: true,
                userKeys: [v6Key],
                addresses: [{ keys: [v6Key, v4Key] }],
            })
        ).toBeUndefined();
    });
});
