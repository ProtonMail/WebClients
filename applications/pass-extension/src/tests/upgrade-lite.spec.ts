import { renderHook } from '@testing-library/react';

import { UpsellRef } from '@proton/pass/constants';
import { useNavigateToUpgrade } from '@proton/pass/hooks/useNavigateToUpgrade';

const core = vi.hoisted(() => ({
    config: { SSO_URL: 'https://account.proton.me' },
    endpoint: 'popup',
    getLiteForkSelector: vi.fn(),
    onLink: vi.fn(),
}));

vi.mock('@proton/pass/components/Core/PassCoreProvider', () => ({ usePassCore: () => core }));
vi.mock('@proton/pass/components/Core/AuthStoreProvider', () => ({ useAuthStore: () => ({ getLocalID: () => 1 }) }));

const upgrade = async () => {
    const { result } = renderHook(() => useNavigateToUpgrade({ upsellRef: UpsellRef.LIMIT_ALIAS }));
    result.current();
    await vi.waitFor(() => expect(core.onLink).toHaveBeenCalledTimes(1));
    return new URL(core.onLink.mock.calls[0][0]);
};

describe('Upgrade from the extension', () => {
    beforeEach(() => vi.clearAllMocks());

    test('opens the lite checkout with the upsell ref, which its page views report', async () => {
        core.getLiteForkSelector.mockResolvedValue('lite-selector');
        const url = await upgrade();

        expect(url.pathname).toEqual('/lite');
        expect(url.searchParams.get('action')).toEqual('subscribe-account');
        expect(url.searchParams.get('ref')).toEqual('pass_extension_alias_limit');
        expect(url.hash).toEqual('#selector=lite-selector');
    });

    test('falls back to the upgrade page, keeping the upsell ref, when the fork fails', async () => {
        core.getLiteForkSelector.mockResolvedValue(null);
        const url = await upgrade();

        expect(url.pathname).not.toEqual('/lite');
        expect(url.searchParams.get('ref')).toEqual('pass_extension_alias_limit');
        expect(url.hash).toEqual('');
    });
});
