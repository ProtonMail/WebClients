import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router-dom';

import { render as renderComponent } from '@testing-library/react';

import type { SettingsAreaConfig } from '@proton/components/containers/layout/interface';
import { SettingsLayoutVariant } from '@proton/components/containers/layout/interface';
import { useFlag } from '@proton/unleash/useFlag';

import { SettingsMaintenanceLayoutWrapper } from './SettingsMaintenanceLayoutWrapper';

const config: SettingsAreaConfig = {
    text: 'text',
    subsections: [
        {
            text: 'text',
            id: 'id',
        },
    ],
};

const mockUseFlag = vi.mocked(useFlag);

vi.mock('@proton/components/hooks/useAppTitle');

const render = (element: ReactElement) => renderComponent(element, { wrapper: MemoryRouter });

describe('SettingsMaintenanceLayoutWrapper', () => {
    it('should handle is in Maintenance', () => {
        mockUseFlag.mockReturnValue(true);

        const { getByText, queryByText } = render(
            <SettingsMaintenanceLayoutWrapper config={config} maintenanceFlag="MaintenanceImporter">
                <div>children</div>
            </SettingsMaintenanceLayoutWrapper>
        );

        expect(queryByText(config.text)).toBeTruthy();
        expect(getByText('This feature is temporarily unavailable')).toBeInTheDocument();
    });
    it('should handle is not in maintenance', () => {
        mockUseFlag.mockReturnValue(false);

        const { getByText, queryByText } = render(
            <SettingsMaintenanceLayoutWrapper config={config} maintenanceFlag="MaintenanceImporter">
                <div>children</div>
            </SettingsMaintenanceLayoutWrapper>
        );

        expect(queryByText(config.text)).toBeNull();
        expect(getByText('children')).toBeInTheDocument();
    });

    it('should handle is in maintenance and is subsection', () => {
        mockUseFlag.mockReturnValue(true);

        const { getByText, queryByText } = render(
            <SettingsMaintenanceLayoutWrapper config={config} maintenanceFlag="MaintenanceImporter" isSubsection>
                <div>children</div>
            </SettingsMaintenanceLayoutWrapper>
        );

        expect(queryByText(config.text)).toBeNull();
        expect(getByText('This feature is temporarily unavailable')).toBeInTheDocument();
    });

    it('should show the maintenance message in a card on a page with the card layout', () => {
        mockUseFlag.mockReturnValue(true);

        const { getByText, container } = render(
            <SettingsMaintenanceLayoutWrapper
                config={config}
                maintenanceFlag="MaintenanceImporter"
                variant={SettingsLayoutVariant.Card}
            >
                <div>children</div>
            </SettingsMaintenanceLayoutWrapper>
        );

        expect(container.querySelector('main')).toHaveClass('settings-cards');
        expect(getByText('This feature is temporarily unavailable').closest('.DashboardCard')).toBeInTheDocument();
    });

    it('should handle is not in maintenance and is subsection', () => {
        mockUseFlag.mockReturnValue(false);

        const { getByText, queryByText } = render(
            <SettingsMaintenanceLayoutWrapper config={config} maintenanceFlag="MaintenanceImporter" isSubsection>
                <div>children</div>
            </SettingsMaintenanceLayoutWrapper>
        );

        expect(queryByText(config.text)).toBeNull();
        expect(getByText('children')).toBeInTheDocument();
    });
});
