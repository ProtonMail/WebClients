import { waitFor } from '@testing-library/react';

import { decodeFiltersFromSearch, getInitialFilters } from '@proton/pass/components/Navigation/routing';
import type { PopupInitialState } from '@proton/pass/types/worker/state';
import { render } from '@proton/pass/utils/tests/render';

import { PopupProvider } from '../app/popup/PopupProvider';

const { popupInit } = vi.hoisted(() => ({ popupInit: { current: null as unknown as PopupInitialState } }));

vi.mock('../lib/components/Extension/ExtensionSetup', () => ({ useExtensionContext: () => ({ tabId: 1 }) }));
vi.mock('../lib/message/send-message', () => ({
    popupMessage: (message: unknown) => message,
    sendMessage: {
        onSuccess: (_: unknown, onSuccess: (data: PopupInitialState) => void) => onSuccess(popupInit.current),
    },
}));

describe('PopupProvider', () => {
    beforeEach(() => {
        popupInit.current = {
            filters: { ...getInitialFilters(), selectedShareId: 'share-id' },
            search: 'bank',
            selectedItem: null,
        };
    });

    test('restores the selected vault route when the popup opens on the root route', async () => {
        const { history } = render(<PopupProvider ready />);

        await waitFor(() => expect(history.location.pathname).toBe('/u/0/share/share-id'));
        expect(decodeFiltersFromSearch(history.location.search)).toMatchObject({
            selectedShareId: 'share-id',
            search: 'bank',
        });
    });

    test('keeps the target route when the popup is expanded on Pass Monitor', async () => {
        const { history } = render(<PopupProvider ready />, { route: '/u/0/monitor' });

        await waitFor(() => expect(decodeFiltersFromSearch(history.location.search).search).toBe('bank'));
        expect(history.location.pathname).toBe('/u/0/monitor');
    });
});
