import { render, screen } from '@testing-library/react';

import { getCountryOptions } from '@proton/payments/core/countries';

import type { GatewayLogical, GatewayServer } from '../../../types/Gateway';
import { GatewaysChartViewProvider } from './GatewaysChartViewContext';
import { ServerLoadCard } from './ServerLoadCard';
import { readyWith, reporting } from './serverLoadFixtures';
import type { GatewayTimelinesState } from './useGatewayTimelines';

vi.mock('react-chartjs-2', () => ({
    Line: (props: { 'aria-label'?: string }) => <canvas aria-label={props['aria-label']} />,
    Bar: () => null,
    Doughnut: () => null,
}));

const server: GatewayServer = {
    ID: 's1',
    Domain: 'node-ch-01.protonvpn.net',
    Label: '1',
    Enabled: true,
    EntryIPv4: '185.159.157.0',
    EntryIPv6: null,
    ExitIPv4: '185.159.157.1',
    ExitIPv6: null,
    Load: 0,
};

const logical: GatewayLogical = {
    ID: 'l1',
    Name: 'CH#1',
    EntryCountry: 'CH',
    ExitCountry: 'CH',
    HostCountry: null,
    Region: null,
    City: 'Zurich',
    Features: 0,
    Location: { Lat: 0, Long: 0 },
    Users: [],
    Servers: [server],
    Visible: true,
    Groups: [],
};

const renderCard = (timelinesState: GatewayTimelinesState) =>
    render(
        <GatewaysChartViewProvider
            value={{
                countryOptions: getCountryOptions(),
                canViewGateways: true,
                users: [],
                groups: [],
                provisioningDuration: '',
            }}
        >
            <ServerLoadCard logical={logical} server={server} timelinesState={timelinesState} />
        </GatewaysChartViewProvider>
    );

describe('ServerLoadCard', () => {
    it('shows the current load as unknown while the readings load, without a meter reading 0', () => {
        renderCard({ status: 'loading' });

        expect(screen.getByText('Current load')).toBeInTheDocument();
        expect(screen.getByText('–')).toBeInTheDocument();
        expect(screen.queryByRole('meter')).not.toBeInTheDocument();
    });

    it('shows the last reading as the current load', () => {
        renderCard(readyWith([reporting([30, 45, null])]));

        expect(screen.getByRole('meter', { name: 'Current load' })).toHaveAttribute('aria-valuenow', '45');
        expect(screen.getByText('45%')).toBeInTheDocument();
    });

    it('says load history is still being collected in place of the chart', () => {
        renderCard(readyWith([reporting([], null)]));

        expect(screen.getByText('Load history is still being collected.')).toBeInTheDocument();
        expect(screen.queryByLabelText('Load of 185.159.157.1')).not.toBeInTheDocument();
        expect(screen.queryByText('Current load')).not.toBeInTheDocument();
    });

    it('draws the chart with the current load unknown when every recorded slot was missed', () => {
        renderCard(readyWith([reporting([null, null, null])]));

        expect(screen.getByLabelText('Load of 185.159.157.1')).toBeInTheDocument();
        expect(screen.queryByText('Load history is still being collected.')).not.toBeInTheDocument();
        expect(screen.getByText('–')).toBeInTheDocument();
        expect(screen.queryByRole('meter')).not.toBeInTheDocument();
    });
});
