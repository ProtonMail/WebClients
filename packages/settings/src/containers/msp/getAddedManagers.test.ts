import type { MspDelegatedManager } from '@proton/shared/lib/api/msp';

import { getAddedManagers } from './getAddedManagers';

const buildManager = (publicKey: string): MspDelegatedManager => ({
    ID: `manager-${publicKey}`,
    Name: publicKey,
    PublicKey: publicKey,
});

describe('getAddedManagers', () => {
    it('keeps the managers who are not admins', () => {
        const managers = [buildManager('first-manager'), buildManager('second-manager')];

        expect(getAddedManagers(managers, new Set())).toEqual(managers);
    });

    it('skips an admin who is also an added manager', () => {
        const managers = [buildManager('admin'), buildManager('manager')];

        expect(getAddedManagers(managers, new Set(['admin']))).toEqual([buildManager('manager')]);
    });
});
