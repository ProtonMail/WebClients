import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';

import { fireEvent, screen } from '@testing-library/dom';
import { type Mock, vi } from 'vitest';

import { EASY_SWITCH_SOURCES, ImportProvider, ImportType } from '../../../../interface';
import { createImporterThunk } from '../../../../logic/draft/oauthDraft/createImporter.action';
import { startOauthDraft } from '../../../../logic/draft/oauthDraft/oauthDraft.actions';
import { useEasySwitchDispatch } from '../../../../logic/store';
import { easySwitchRender } from '../../../../tests/render';
import StepSuccess from './StepSuccess';

vi.mock('react-router-dom', async () => ({ ...(await vi.importActual('react-router-dom')), useLocation: vi.fn() }));

// Mount-time dispatch: the view under test reads the importer data from the store
const WithImporterData = ({ importAddress }: { importAddress?: { Email: string } }) => {
    const dispatch = useEasySwitchDispatch();
    const [ready, setReady] = useState(false);

    useEffect(() => {
        dispatch(
            startOauthDraft({
                provider: ImportProvider.GOOGLE,
                products: [ImportType.DRIVE],
                source: EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS,
            })
        );
        dispatch(
            createImporterThunk.fulfilled(
                {
                    importerId: 'importer-id',
                    importedEmail: 'user@gmail.com',
                    emails: { fields: { importAddress } as any },
                },
                'request-id',
                {} as any
            )
        );
        setReady(true);
    }, []);

    return ready ? <StepSuccess /> : null;
};

const mockedUseLocation = useLocation as Mock;

describe('StepSuccess tests', () => {
    it('Should render simple success step, no settings button while in settings', async () => {
        mockedUseLocation.mockImplementation(() => {
            return { pathname: '/easy-switch' };
        });

        easySwitchRender(<StepSuccess />);
        screen.getByTestId('StepSuccess:Modal');
        expect(screen.queryByTestId('StepSuccess:SettingsLink')).toBeNull();

        const closeButton = screen.getByTestId('StepSuccess:CloseButton');
        fireEvent.click(closeButton);
    });

    it('Should renter the settings link button if not in settings', () => {
        mockedUseLocation.mockImplementation(() => {
            return { pathname: '/mail' };
        });

        easySwitchRender(<StepSuccess />);
        screen.getByTestId('StepSuccess:Modal');
        screen.getByTestId('StepSuccess:SettingsLink');
        screen.getByTestId('StepSuccess:RedirectFooter');
        const submitFooter = screen.getByTestId('StepSuccess:RedirectFooterSubmit');
        fireEvent.click(submitFooter);
    });

    it('does not throw and omits the destination when the import has no address', () => {
        mockedUseLocation.mockImplementation(() => ({ pathname: '/mail' }));

        easySwitchRender(<WithImporterData />);

        screen.getByText('Importing your data from user@gmail.com.');
    });

    it('shows the import address when there is one', () => {
        mockedUseLocation.mockImplementation(() => ({ pathname: '/mail' }));

        easySwitchRender(<WithImporterData importAddress={{ Email: 'me@proton.me' }} />);

        screen.getByText('Importing your data from user@gmail.com to me@proton.me.');
    });
});
