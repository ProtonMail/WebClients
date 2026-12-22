import { getBusDriver } from '@proton/drive/modules/busDriver';

import { resetDriveEventsOnSessionRemoval } from './resetDriveEventsOnSessionRemoval';

describe('resetDriveEventsOnSessionRemoval', () => {
    const resetEvents = vi.spyOn(getBusDriver(), 'resetEvents').mockImplementation(() => {});

    beforeEach(() => {
        resetEvents.mockClear();
    });

    it('stops the Drive events when the current session is removed', async () => {
        await resetDriveEventsOnSessionRemoval(() => 'current-uid')({ UID: 'current-uid' });

        expect(resetEvents).toHaveBeenCalled();
    });

    it('keeps the Drive events when another session is removed', async () => {
        await resetDriveEventsOnSessionRemoval(() => 'current-uid')({ UID: 'other-account-uid' });

        expect(resetEvents).not.toHaveBeenCalled();
    });
});
