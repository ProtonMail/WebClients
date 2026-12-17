import { fireEvent, screen, waitFor } from '@testing-library/dom';
import { HttpResponse, http } from 'msw';
import { setupServer } from 'msw/node';
import { vi } from 'vitest';

import { getModelState } from '@proton/account/testing/getModelState';
import { ADDRESS_FLAGS, ADDRESS_RECEIVE, ADDRESS_STATUS } from '@proton/shared/lib/constants';
import { type Address, AddressByoeProvider } from '@proton/shared/lib/interfaces/Address';

import { headers } from '../../../msw.header';
import { generateMockAddress } from '../../tests/data/addresses';
import { easySwitchRender } from '../../tests/render';
import { SyncsTable } from './SyncsTable';

const server = setupServer();

vi.mock('@proton/mail/store/importerConfig/hooks', () => ({
    useApiEnvironmentConfig: () => [
        {
            'oauth.google.client_id': 'string',
            'oauth.outlook.client_id': 'string',
            'oauth.zoom.client_id': 'string',
        },
        false,
    ],
}));

beforeAll(() => {
    server.listen();
});
afterEach(() => server.resetHandlers());
afterAll(() => {
    server.close();
});

describe('Syncs table testing', () => {
    it('Should not display the forwarding history when no forwarding available', async () => {
        server.use(http.get('importer/v1/sync', () => HttpResponse.json([], { headers })));

        easySwitchRender(<SyncsTable />);

        expect(screen.queryByText('Forwarding history')).not.toBeInTheDocument();
    });

    it('Should display the list of ongoing forwarding', async () => {
        const ongoingForward = {
            Code: 1000,
            Syncs: [
                {
                    ID: 'forward-1',
                    ImporterID: 'forwardImporter-1',
                    Account: 'easyflavien@gmail.com',
                    Product: 'Mail',
                    State: 1,
                    CreateTime: 1677771164,
                    LastRenewTime: 1677771164,
                    LastImportTime: 0,
                },
            ],
        };

        const importersSpy = vi.fn();

        server.use(
            http.get('importer/v1/sync', () => {
                importersSpy();
                return HttpResponse.json(ongoingForward, { headers });
            })
        );

        easySwitchRender(<SyncsTable />);

        await waitFor(() => expect(importersSpy).toHaveBeenCalledTimes(1));
        const reportRows = screen.getAllByTestId('reportsTable:syncRow');
        expect(reportRows).toHaveLength(1);

        const deleteReport = screen.getAllByTestId('ReportsTable:deleteForward');
        fireEvent.click(deleteReport[0]);

        await waitFor(() => screen.getByTestId('ReportsTable:deleteModal'));
    });

    it('Should display BYOE addresses', async () => {
        const byoeAddress = {
            ID: 'address-byoe',
            Email: 'byoe@gmail.com',
            Status: ADDRESS_STATUS.STATUS_ENABLED,
            Receive: ADDRESS_RECEIVE.RECEIVE_YES,
            Flags: ADDRESS_FLAGS.BYOE,
        } as Address;

        server.use(http.get('importer/v1/sync', () => HttpResponse.json({ Code: 1000, Syncs: [] }, { headers })));

        easySwitchRender(<SyncsTable />, { addresses: getModelState([byoeAddress]) });

        const byoeRows = await screen.findAllByTestId('reportsTable:byoeAddressRow');
        expect(byoeRows).toHaveLength(1);
    });

    it('Should show the provider of each BYOE address, including disconnected ones', async () => {
        const gmail: Address = {
            ...generateMockAddress(1, true, undefined, true),
            Email: 'byoe@gmail.com',
            ByoeProvider: AddressByoeProvider.GOOGLE,
        };
        const outlook: Address = {
            ...generateMockAddress(2, true, undefined, true),
            Email: 'byoe@outlook.com',
            ByoeProvider: AddressByoeProvider.OUTLOOK,
        };

        server.use(http.get('importer/v1/sync', () => HttpResponse.json({ Code: 1000, Syncs: [] }, { headers })));

        easySwitchRender(<SyncsTable />, { addresses: getModelState([gmail, outlook]) });

        const [gmailRow, outlookRow] = await screen.findAllByTestId('reportsTable:byoeAddressRow');
        expect(gmailRow).toHaveTextContent('Google Mail');
        expect(outlookRow).toHaveTextContent('Outlook Mail');
    });
});
