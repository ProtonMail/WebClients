import { screen } from '@testing-library/react';
import type { MockedFunction } from 'vitest';

import { getModelState } from '@proton/account/testing/getModelState';
import { getAppName } from '@proton/shared/lib/apps/helper';
import { APPS } from '@proton/shared/lib/constants';

import useActiveBreakpoint from '../../hooks/useActiveBreakpoint';
import { mockDefaultBreakpoints } from '../../testing/mockUseActiveBreakpoint';
import { renderWithProviders } from '../../testing/renderWithProviders';
import { AppSwitcher } from './AppSwitcher';

vi.mock('../../hooks/useActiveBreakpoint');
const mockUseActiveBreakpoint = useActiveBreakpoint as MockedFunction<typeof useActiveBreakpoint>;

const mockViewport = (small: boolean) =>
    mockUseActiveBreakpoint.mockReturnValue({
        ...mockDefaultBreakpoints,
        viewportWidth: { ...mockDefaultBreakpoints.viewportWidth, '<=small': small },
    });

describe('AppSwitcher', () => {
    it('lists the available apps from the store, in order, on small viewports', () => {
        mockViewport(true);
        const availableApps = [APPS.PROTONMAIL, APPS.PROTONCALENDAR, APPS.PROTONDRIVE];

        renderWithProviders(<AppSwitcher app={APPS.PROTONMAIL} />, {
            preloadedState: { userAvailableApps: getModelState(availableApps) },
        });

        expect(screen.getAllByRole('link').map((link) => link.getAttribute('title'))).toEqual(
            availableApps.map(getAppName)
        );
    });

    it('renders nothing with a single app', () => {
        mockViewport(true);

        const { container } = renderWithProviders(<AppSwitcher app={APPS.PROTONMAIL} />, {
            preloadedState: { userAvailableApps: getModelState([APPS.PROTONMAIL]) },
        });

        expect(container).toBeEmptyDOMElement();
    });

    it('renders nothing on larger viewports', () => {
        mockViewport(false);

        const { container } = renderWithProviders(<AppSwitcher app={APPS.PROTONMAIL} />, {
            preloadedState: { userAvailableApps: getModelState([APPS.PROTONMAIL, APPS.PROTONDRIVE]) },
        });

        expect(container).toBeEmptyDOMElement();
    });
});
