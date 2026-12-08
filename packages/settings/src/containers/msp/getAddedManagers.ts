import type { MspDelegatedManager } from '@proton/shared/lib/api/msp';

export const getAddedManagers = (managers: MspDelegatedManager[], adminPublicKeys: Set<string>) =>
    managers.filter((manager) => !adminPublicKeys.has(manager.PublicKey));
