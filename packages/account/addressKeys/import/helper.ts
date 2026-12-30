import type { ActiveKey, InactiveKey } from '@proton/shared/lib/interfaces/Key';

import type { KeyReactivationData } from '../../keys/reactivation/interface';
import type { ImportKeyData } from './interface';

export const getFilteredImportRecords = (
    keyImportRecords: ImportKeyData[],
    activeKeys: ActiveKey[],
    inactiveKeys: InactiveKey[]
) => {
    return keyImportRecords.reduce<[KeyReactivationData[], ImportKeyData[], ImportKeyData[]]>(
        (acc, keyImportRecord) => {
            const { privateKey: uploadedPrivateKey } = keyImportRecord;
            const fingerprint = uploadedPrivateKey.getFingerprint();
            const maybeInactiveKey = inactiveKeys.find(({ fingerprint: otherFingerprint }) => {
                return otherFingerprint === fingerprint;
            });
            const maybeActiveKey = activeKeys.find(({ fingerprint: otherFingerprint }) => {
                return otherFingerprint === fingerprint;
            });
            if (maybeActiveKey) {
                acc[2].push(keyImportRecord);
            } else if (maybeInactiveKey) {
                acc[0].push({
                    id: keyImportRecord.id,
                    Key: maybeInactiveKey.Key,
                    privateKey: uploadedPrivateKey,
                });
            } else {
                acc[1].push(keyImportRecord);
            }
            return acc;
        },
        [[], [], []]
    );
};
