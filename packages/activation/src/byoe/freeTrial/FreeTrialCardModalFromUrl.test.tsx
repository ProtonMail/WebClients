import { MemoryRouter, Route } from 'react-router-dom';

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { type MockedFunction, vi } from 'vitest';

import { APPS } from '@proton/shared/lib/constants';

import { FreeTrialCardModalFromUrl } from './FreeTrialCardModalFromUrl';
import { useBYOEFreeTrial } from './useBYOEFreeTrial';

vi.mock('./useBYOEFreeTrial');
const mockUseBYOEFreeTrial = useBYOEFreeTrial as MockedFunction<any>;

vi.mock('./FreeTrialCardModal', () => ({
    FreeTrialCardModal: ({ onClose }: any) => (
        <div data-testid="FreeTrialCardModal">
            <button onClick={onClose}>close</button>
        </div>
    ),
}));

const renderFromUrl = (url: string) => {
    let search = '';
    render(
        <MemoryRouter initialEntries={[url]}>
            <FreeTrialCardModalFromUrl app={APPS.PROTONACCOUNT} />
            <Route
                path="*"
                render={({ location }) => {
                    search = location.search;
                    return null;
                }}
            />
        </MemoryRouter>
    );
    return { getSearch: () => search };
};

describe('FreeTrialCardModalFromUrl', () => {
    beforeEach(() => {
        mockUseBYOEFreeTrial.mockReturnValue({ isFreeTrialAvailable: true });
    });

    it('should open the flow when the byoe-free-trial parameter is in the URL', () => {
        renderFromUrl('/mail?byoe-free-trial=1');

        screen.getByTestId('FreeTrialCardModal');
    });

    it('should not open without the parameter', () => {
        renderFromUrl('/mail');

        expect(screen.queryByTestId('FreeTrialCardModal')).toBeNull();
    });

    it('should not open when the free trial is not available', () => {
        mockUseBYOEFreeTrial.mockReturnValue({ isFreeTrialAvailable: false });
        renderFromUrl('/mail?byoe-free-trial=1');

        expect(screen.queryByTestId('FreeTrialCardModal')).toBeNull();
    });

    it('should remove only its parameter from the URL when closed', async () => {
        const { getSearch } = renderFromUrl('/mail?byoe-free-trial=1&other=2');

        fireEvent.click(screen.getByText('close'));

        await waitFor(() => expect(getSearch()).toBe('?other=2'));
    });
});
