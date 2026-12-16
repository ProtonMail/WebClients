import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { getCountryOptions } from '@proton/payments/core/countries';

import type { GatewayLocation, GatewayLogical, GatewayServer } from '../../../types/Gateway';
import { GatewaysChartViewProvider } from './GatewaysChartViewContext';
import { ServerLoadCard } from './ServerLoadCard';
import { readyWith, reporting } from './serverLoadFixtures';
import type { GatewayTimelinesState } from './useGatewayTimelines';

vi.mock('@proton/charts/TrendChart', () => ({
    TrendChart: ({ ariaLabel }: { ariaLabel?: string }) => <canvas aria-label={ariaLabel} />,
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

const renderCard = (
    timelinesState: GatewayTimelinesState,
    { locale, locations = [] }: { locale?: string; locations?: GatewayLocation[] } = {}
) =>
    render(
        <GatewaysChartViewProvider
            value={{
                countryOptions: getCountryOptions(locale ? { Locale: locale } : undefined),
                canViewGateways: true,
                users: [],
                groups: [],
                locations,
                provisioningDuration: '',
                deletedInCountries: {},
                ownedCount: 0,
                usedCount: 0,
                gatewayNames: [],
                createGateway: async () => true,
                editGateway: async () => true,
                deleteGateway: () => {},
            }}
        >
            <ServerLoadCard gatewayName="Office" logical={logical} server={server} timelinesState={timelinesState} />
        </GatewaysChartViewProvider>
    );

describe('ServerLoadCard', () => {
    it('names the place in the language of the user', () => {
        renderCard(readyWith([reporting([30, 45, 60])]), {
            locale: 'it_IT',
            locations: [{ Country: 'CH', City: 'Zurich', TranslatedCity: 'Zurigo' }],
        });

        expect(screen.getByText('Svizzera - Zurigo')).toBeInTheDocument();
    });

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

    describe('load history window', () => {
        const openButtonName = 'Show load history for 185.159.157.1';

        const figure = (dialog: HTMLElement, label: string) =>
            within(dialog).getByText(label).nextElementSibling?.textContent;

        it('opens when the card is clicked, titled with the place and naming the server and its gateway', async () => {
            renderCard(readyWith([reporting([30, 45, 60])]));

            await userEvent.click(screen.getByText('185.159.157.1'));

            const dialog = screen.getByRole('dialog');
            expect(within(dialog).getByText('Switzerland - Zurich')).toBeInTheDocument();
            expect(within(dialog).getByText('185.159.157.1 · Office')).toBeInTheDocument();
            expect(within(dialog).getByLabelText('Load of 185.159.157.1')).toBeInTheDocument();
        });

        it('opens from the keyboard', async () => {
            renderCard(readyWith([reporting([30, 45, 60])]));

            screen.getByRole('button', { name: openButtonName }).focus();
            await userEvent.keyboard('{Enter}');

            expect(screen.getByRole('dialog')).toBeInTheDocument();
        });

        it('starts on 7 days and shows the figures of the range picked', async () => {
            renderCard(readyWith([reporting([...Array(6).fill(90), ...Array(24).fill(20)])], null, 30));

            await userEvent.click(screen.getByRole('button', { name: openButtonName }));
            const dialog = screen.getByRole('dialog');

            expect(within(dialog).getByRole('tab', { name: '7d', selected: true })).toBeInTheDocument();
            expect(figure(dialog, 'Peak load')).toBe('90%');

            await userEvent.click(within(dialog).getByRole('tab', { name: '24h' }));

            expect(figure(dialog, 'Peak load')).toBe('20%');
        });

        it('says load history is still being collected when the range picked has no readings', async () => {
            renderCard(readyWith([reporting([30, 45, 60])], null, 30));

            await userEvent.click(screen.getByRole('button', { name: openButtonName }));
            const dialog = screen.getByRole('dialog');
            await userEvent.click(within(dialog).getByRole('tab', { name: '24h' }));

            expect(within(dialog).getByText('Load history is still being collected.')).toBeInTheDocument();
            expect(figure(dialog, 'Peak load')).toBe('–');
        });
    });
});
