import type { PrivateKeyReference } from '@protontech/crypto';

import type { CachedOrganizationKey } from '@proton/shared/lib/interfaces/OrganizationKey';
import { OrganizationKeyState } from '@proton/shared/lib/organization/helper';

import { selectOrganizationKeyInfo } from './selectors';

const getState = ({
    hasKeys = true,
    organizationKey,
}: {
    hasKeys?: boolean;
    organizationKey?: CachedOrganizationKey;
}) =>
    ({
        organization: { value: { HasKeys: hasKeys ? 1 : 0 } },
        organizationKey: { value: organizationKey },
        addresses: { value: [] },
    }) as unknown as Parameters<typeof selectOrganizationKeyInfo>[0];

// A legacy organization key the admin holds, decrypted or not (e.g. after a password reset)
const heldKey = (decrypted: boolean) =>
    ({
        Key: { PrivateKey: 'armored' },
        privateKey: decrypted ? ({} as PrivateKeyReference) : undefined,
    }) as unknown as CachedOrganizationKey;

describe('selectOrganizationKeyInfo', () => {
    it('is active when the admin can use the key', () => {
        expect(selectOrganizationKeyInfo(getState({ organizationKey: heldKey(true) })).state).toBe(
            OrganizationKeyState.Active
        );
    });

    it('needs activating when the admin does not have the key yet', () => {
        const state = getState({ organizationKey: { Key: {} } as unknown as CachedOrganizationKey });
        expect(selectOrganizationKeyInfo(state).state).toBe(OrganizationKeyState.Activate);
    });

    it('is inactive when the admin cannot decrypt the key', () => {
        expect(selectOrganizationKeyInfo(getState({ organizationKey: heldKey(false) })).state).toBe(
            OrganizationKeyState.Inactive
        );
    });

    it('needs setting up when the organization has no keys', () => {
        expect(selectOrganizationKeyInfo(getState({ hasKeys: false })).state).toBe(OrganizationKeyState.Setup);
    });
});
