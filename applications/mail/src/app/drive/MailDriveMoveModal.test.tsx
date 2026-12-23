import type * as ReactModule from 'react';

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { MockInstance } from 'vitest';

import { getModelState } from '@proton/account/testing/getModelState';
import type { ProtonDriveClient } from '@proton/drive/sdk';
import { APPS } from '@proton/shared/lib/constants';
import { SentryMailInitiatives, traceInitiativeError } from '@proton/shared/lib/helpers/sentry';
import { MailFeatureFlag } from '@proton/unleash/Flags';
import { mockUseFlag } from '@proton/unleash/testing/mockUseFlag';

import { getStoreWrapper } from '../helpers/tests/render';
import type { ShowDriveMoveModal } from './MailDriveProvider';
import { MailDriveProvider, useMailDrive, useShowDriveFilePicker, useShowDriveMoveModal } from './MailDriveProvider';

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

// Counts loads of the Move dialog's host, which a static import would load with this file
const moveModalModuleLoads = vi.hoisted(() => {
    return { count: 0 };
});
vi.mock('./MailDriveMoveModal', async (importOriginal) => {
    moveModalModuleLoads.count += 1;
    return importOriginal();
});

const showDrivePickerModal = vi.fn();

vi.mock('@proton/drive/public/drivePickerModal', () => ({
    useDrivePickerModal: vi.fn(() => {
        return { drivePickerModal: null, showDrivePickerModal };
    }),
}));

const openedMoveModals = vi.fn();
let mockMoveModalLoadError: Error | undefined;

// Drive's opener is a new function on every render, so the mock hands out a new one each call.
// Throwing here stands in for the Move dialog's chunk failing to load, as the lazy component then throws while rendering.
vi.mock('@proton/drive/public/moveItemsModal', () => ({
    useMoveItemsModal: vi.fn(() => {
        if (mockMoveModalLoadError) {
            throw mockMoveModalLoadError;
        }
        return {
            moveItemsModal: <div>Drive Move dialog</div>,
            showMoveItemsModal: (options: unknown) => openedMoveModals(options),
        };
    }),
}));

const offeredMoveFunctions = new Set<ShowDriveMoveModal>();
let standInRenders = 0;

const AttachmentStandIn = () => {
    const { isDriveAvailable } = useMailDrive();
    const showDriveFilePicker = useShowDriveFilePicker();
    const showDriveMoveModal = useShowDriveMoveModal();
    standInRenders += 1;
    if (showDriveMoveModal) {
        offeredMoveFunctions.add(showDriveMoveModal);
    }
    return (
        <div>
            <span>{isDriveAvailable ? 'Drive started' : 'Drive not started'}</span>
            {showDriveFilePicker && <span>File picker ready</span>}
            {showDriveMoveModal && (
                <button
                    onClick={() => {
                        showDriveMoveModal('volume~file');
                    }}
                >
                    Move to folder
                </button>
            )}
        </div>
    );
};

const renderAttachment = async () => {
    const { Wrapper } = getStoreWrapper({
        preloadedState: { userAvailableApps: getModelState([APPS.PROTONMAIL, APPS.PROTONDRIVE]) },
    });
    await act(async () => {
        render(
            <Wrapper>
                <MailDriveProvider>
                    <AttachmentStandIn />
                </MailDriveProvider>
            </Wrapper>
        );
    });
};

const findMoveButton = () => {
    return screen.findByRole('button', { name: 'Move to folder' });
};

const turnOnFlags = (flags: string[]) => {
    mockUseFlag().mockImplementation((flag) => flags.includes(flag));
};

describe('MailDriveMoveModal', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockMoveModalLoadError = undefined;
        offeredMoveFunctions.clear();
        standInRenders = 0;
        turnOnFlags([MailFeatureFlag.MailSaveToDrive, 'DriveWebMoveCopyModal']);
    });

    // These two must stay the first tests: the Move dialog's module is only loaded once per test file
    it("downloads none of the Move dialog and offers no Move with Drive's Move dialog flag off", async () => {
        turnOnFlags([MailFeatureFlag.MailSaveToDrive]);

        await renderAttachment();

        await waitFor(() => expect(screen.getByText('Drive started')).toBeInTheDocument());
        expect(moveModalModuleLoads.count).toBe(0);
        expect(screen.queryByRole('button', { name: 'Move to folder' })).not.toBeInTheDocument();
    });

    it('downloads none of the Move dialog and offers no Move with Save to Drive off', async () => {
        turnOnFlags([MailFeatureFlag.MailSendFromDrive, 'DriveWebMoveCopyModal']);

        await renderAttachment();

        await waitFor(() => expect(screen.getByText('Drive started')).toBeInTheDocument());
        expect(moveModalModuleLoads.count).toBe(0);
        expect(screen.queryByRole('button', { name: 'Move to folder' })).not.toBeInTheDocument();
    });

    it('loads the Move dialog once Drive has started and offers Move', async () => {
        await renderAttachment();

        expect(await findMoveButton()).toBeInTheDocument();
        expect(moveModalModuleLoads.count).toBe(1);
        expect(screen.getByText('Drive Move dialog')).toBeInTheDocument();
        expect(openedMoveModals).not.toHaveBeenCalled();
    });

    it("Move opens Drive's Move dialog with Mail's Drive client and only that file", async () => {
        await renderAttachment();

        fireEvent.click(await findMoveButton());

        expect(openedMoveModals).toHaveBeenCalledTimes(1);
        expect(openedMoveModals).toHaveBeenCalledWith({ drive, nodeUids: ['volume~file'] });
    });

    it("keeps offering the same function while Drive's opener changes on every render", async () => {
        await renderAttachment();
        await findMoveButton();

        expect(offeredMoveFunctions.size).toBe(1);
        expect(standInRenders).toBeLessThan(10);
    });

    describe('when the Move dialog fails to load', () => {
        let consoleError: MockInstance;

        beforeEach(() => {
            mockMoveModalLoadError = new Error('Loading chunk mail-drive-move-modal failed');
            turnOnFlags([MailFeatureFlag.MailSaveToDrive, MailFeatureFlag.MailSendFromDrive, 'DriveWebMoveCopyModal']);
            // React and the error boundary both log the expected failure, so keep it out of the test output.
            consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        });

        afterEach(() => {
            consoleError.mockRestore();
        });

        it('reports it under Save to Drive, keeps Drive and the file picker working and offers no Move', async () => {
            await renderAttachment();

            await waitFor(() =>
                expect(traceInitiativeError).toHaveBeenCalledWith(
                    SentryMailInitiatives.SAVE_TO_DRIVE,
                    mockMoveModalLoadError
                )
            );
            expect(screen.getByText('Drive started')).toBeInTheDocument();
            expect(await screen.findByText('File picker ready')).toBeInTheDocument();
            expect(screen.queryByRole('button', { name: 'Move to folder' })).not.toBeInTheDocument();
        });
    });
});
