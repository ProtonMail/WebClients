import type * as ReactModule from 'react';

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { MockInstance } from 'vitest';

import { availableAppsActions } from '@proton/account/availableApps';
import { getModelState } from '@proton/account/testing/getModelState';
import type { ProtonDriveClient } from '@proton/drive/sdk';
import type { APP_NAMES } from '@proton/shared/lib/constants';
import { APPS } from '@proton/shared/lib/constants';
import { SentryMailInitiatives, traceInitiativeError } from '@proton/shared/lib/helpers/sentry';
import { MailFeatureFlag } from '@proton/unleash/Flags';
import { mockUseFlag } from '@proton/unleash/testing/mockUseFlag';

import { getStoreWrapper } from '../helpers/tests/render';
import { MailDriveProvider, useMailDrive } from './MailDriveProvider';
import { useMailDriveFilePicker } from './useMailDriveFilePicker';

vi.mock('@proton/shared/lib/helpers/sentry', async () => ({
    ...(await vi.importActual('@proton/shared/lib/helpers/sentry')),
    traceInitiativeError: vi.fn(),
}));

const drive = {} as ProtonDriveClient;

vi.mock('./DriveStarter', async () => {
    const { useEffect } = await vi.importActual<typeof ReactModule>('react');
    const MockDriveStarter = ({ onReady }: { onReady: (drive: ProtonDriveClient) => void }) => {
        useEffect(() => {
            onReady(drive);
        }, [onReady]);
        return null;
    };
    return { __esModule: true, default: MockDriveStarter };
});

// Counts loads of the picker module, which a static import would load with this file
const pickerModuleLoads = vi.hoisted(() => {
    return { count: 0 };
});
vi.mock('./MailDriveFilePicker', async (importOriginal) => {
    pickerModuleLoads.count += 1;
    return importOriginal();
});

const showDrivePickerModal = vi.fn();
let mockPickerLoadError: Error | undefined;

// Throwing here stands in for the picker's chunk failing to load, as the lazy component then throws while rendering.
vi.mock('@proton/drive/public/drivePickerModal', () => ({
    useDrivePickerModal: vi.fn(() => {
        if (mockPickerLoadError) {
            throw mockPickerLoadError;
        }
        return { drivePickerModal: <div>Drive picker</div>, showDrivePickerModal };
    }),
}));

const ComposerStandIn = () => {
    const { isDriveAvailable } = useMailDrive();
    const { openDriveFilePicker } = useMailDriveFilePicker();
    return (
        <div>
            <span>{isDriveAvailable ? 'Drive started' : 'Drive not started'}</span>
            {openDriveFilePicker && <button onClick={openDriveFilePicker}>Attach from Drive</button>}
        </div>
    );
};

const renderComposer = async (availableApps: APP_NAMES[] = [APPS.PROTONMAIL, APPS.PROTONDRIVE]) => {
    const { Wrapper, store } = getStoreWrapper({ preloadedState: { userAvailableApps: getModelState(availableApps) } });
    await act(async () => {
        render(
            <Wrapper>
                <MailDriveProvider>
                    <ComposerStandIn />
                </MailDriveProvider>
            </Wrapper>
        );
    });
    return store;
};

const findDriveButton = () => {
    return screen.findByRole('button', { name: 'Attach from Drive' });
};

describe('useMailDriveFilePicker', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockPickerLoadError = undefined;
        mockUseFlag().mockImplementation(
            (flag) => flag === MailFeatureFlag.MailSendFromDrive || flag === MailFeatureFlag.MailSaveToDrive
        );
    });

    // These two must stay the first tests: the picker module is only loaded once per test file
    it('downloads none of the picker and offers no button with only Save to Drive on', async () => {
        mockUseFlag().mockImplementation((flag) => flag === MailFeatureFlag.MailSaveToDrive);

        await renderComposer();

        await waitFor(() => expect(screen.getByText('Drive started')).toBeInTheDocument());
        expect(pickerModuleLoads.count).toBe(0);
        expect(screen.queryByRole('button', { name: 'Attach from Drive' })).not.toBeInTheDocument();
    });

    it('downloads none of the picker and offers no button without Drive in the app list', async () => {
        await renderComposer([APPS.PROTONMAIL]);

        expect(pickerModuleLoads.count).toBe(0);
        expect(screen.queryByRole('button', { name: 'Attach from Drive' })).not.toBeInTheDocument();
    });

    it('loads the picker once Drive has started, before any click, and then offers the button', async () => {
        await renderComposer();

        expect(await findDriveButton()).toBeInTheDocument();
        expect(pickerModuleLoads.count).toBe(1);
        expect(screen.getByText('Drive picker')).toBeInTheDocument();
        expect(showDrivePickerModal).not.toHaveBeenCalled();
    });

    it("opens Drive's picker with several files allowed", async () => {
        await renderComposer();

        fireEvent.click(await findDriveButton());

        expect(showDrivePickerModal).toHaveBeenCalledTimes(1);
        expect(showDrivePickerModal.mock.calls[0][0].drive).toBe(drive);
        expect(showDrivePickerModal.mock.calls[0][0].mode).toBe('file');
        expect(showDrivePickerModal.mock.calls[0][0].multiple).not.toBe(false);
    });

    it('opens the picker again on each click', async () => {
        await renderComposer();
        const button = await findDriveButton();

        fireEvent.click(button);
        fireEvent.click(button);

        expect(showDrivePickerModal).toHaveBeenCalledTimes(2);
    });

    it('takes the button away once Drive leaves the app list', async () => {
        const store = await renderComposer();
        await findDriveButton();

        await act(async () => {
            store.dispatch(availableAppsActions.set([APPS.PROTONMAIL]));
        });

        expect(screen.queryByRole('button', { name: 'Attach from Drive' })).not.toBeInTheDocument();
    });

    describe('when the picker fails to load', () => {
        let consoleError: MockInstance;

        beforeEach(() => {
            mockPickerLoadError = new Error('Loading chunk mail-drive-file-picker failed');
            // React and the error boundary both log the expected failure, so keep it out of the test output.
            consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        });

        afterEach(() => {
            consoleError.mockRestore();
        });

        it('reports it, keeps Mail and Drive working and offers no button', async () => {
            await renderComposer();

            await waitFor(() =>
                expect(traceInitiativeError).toHaveBeenCalledWith(
                    SentryMailInitiatives.SEND_FROM_DRIVE,
                    mockPickerLoadError
                )
            );
            expect(screen.getByText('Drive started')).toBeInTheDocument();
            expect(screen.queryByRole('button', { name: 'Attach from Drive' })).not.toBeInTheDocument();
        });
    });
});
