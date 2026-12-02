// @vitest-environment happy-dom
import { renderHook } from '@testing-library/react';

import type { Organization } from '@proton/shared/lib/interfaces/Organization';
import { getOrganizationKeyInfo } from '@proton/shared/lib/organization/helper';

import { useAddresses } from '../addresses/hooks';
import { useOrganization } from '../organization/hooks';
import { useOrganizationKeyInfo } from './hooks';

const mockUseOrganizationKey = vi.fn();
const mockBaseUseSelector = vi.fn();

vi.mock('../organization/hooks', () => ({ useOrganization: vi.fn() }));
vi.mock('../addresses/hooks', () => ({ useAddresses: vi.fn() }));
vi.mock('@proton/redux-utilities/hooks', () => ({
    createHooks: () => ({ useValue: () => mockUseOrganizationKey(), useGet: vi.fn() }),
}));
vi.mock('@proton/react-redux-store/ProtonStoreContext', () => ({
    baseUseSelector: (selector: unknown) => mockBaseUseSelector(selector),
}));

describe('useOrganizationKeyInfo', () => {
    const mockLoading = ({ organization = false, organizationKey = false, addresses = false }) => {
        vi.mocked(useOrganization).mockReturnValue([undefined, organization]);
        mockUseOrganizationKey.mockReturnValue([undefined, organizationKey]);
        vi.mocked(useAddresses).mockReturnValue([undefined, addresses]);
    };

    beforeEach(() => {
        // An organization without keys, which validateOrganizationKey reports
        mockBaseUseSelector.mockReturnValue(getOrganizationKeyInfo({ HasKeys: 0 } as Organization, undefined, []));
    });

    it.each(['organization', 'organizationKey', 'addresses'])('has no error while the %s loads', (loading) => {
        mockLoading({ [loading]: true });
        const { organizationKeyError, loading: isLoading } = renderHook(useOrganizationKeyInfo).result.current;
        expect(organizationKeyError).toBeUndefined();
        expect(isLoading).toBe(true);
    });

    it('gives the error once everything has loaded', () => {
        mockLoading({});
        expect(renderHook(useOrganizationKeyInfo).result.current.organizationKeyError).toBe(
            'Organization key does not exist.'
        );
    });
});
