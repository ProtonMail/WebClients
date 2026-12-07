import { fireEvent, screen } from '@testing-library/dom';
import { vi } from 'vitest';

import { sendTelemetryReport } from '@proton/shared/lib/helpers/metrics';

import { EASY_SWITCH_SOURCES } from '../../../../interface';
import type * as DriveContext from '../../../../logic/driveContext';
import { easySwitchRender } from '../../../../tests/render';
import DriveConnectEntry from './DriveConnectEntry';

vi.mock('@proton/shared/lib/helpers/metrics', () => ({ sendTelemetryReport: vi.fn() }));
vi.mock('../../../../logic/driveContext', async (importOriginal) => {
    const actual = await importOriginal<typeof DriveContext>();
    return { ...actual, useDriveSdk: () => ({}) };
});

describe('DriveConnectEntry', () => {
    it.each([
        ['Dropbox', 'easySwitchDropboxSettingsClicked'],
        ['OneDrive', 'easySwitchOneDriveSettingsClicked'],
    ])('counts the %s knowledge base click as %s', (name, action) => {
        easySwitchRender(<DriveConnectEntry source={EASY_SWITCH_SOURCES.DRIVE_WEB_SIDEBAR} />);

        fireEvent.click(screen.getByRole('button', { name }));

        expect(sendTelemetryReport).toHaveBeenCalledTimes(1);
        expect(sendTelemetryReport).toHaveBeenCalledWith(expect.objectContaining({ dimensions: { name: action } }));
    });
});
