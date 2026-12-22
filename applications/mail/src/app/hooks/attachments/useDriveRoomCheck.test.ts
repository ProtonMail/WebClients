import { renderHook } from '@testing-library/react';

import { mockUseUser } from '@proton/account/testing/mockUseUser';
import { useCanUpdateBilling } from '@proton/account/userPermissions/hooks';
import { mockUseNotifications } from '@proton/app-context/testing/mockUseNotifications';

import { useDriveRoomCheck } from './useDriveRoomCheck';

vi.mock('@proton/account/userPermissions/hooks', async () => ({
    ...(await vi.importActual('@proton/account/userPermissions/hooks')),
    useCanUpdateBilling: vi.fn(),
}));

const freeUpSpaceText = 'Not enough Drive storage to save this attachment. Free up space in Drive and try again.';
const contactAdministratorText =
    'Not enough Drive storage to save this attachment. Free up space in Drive or contact your administrator to get more storage.';

describe('useDriveRoomCheck', () => {
    const createNotification = vi.fn();
    const driveSpaceLeft = 4;

    const setup = (canUpdateBilling: [boolean, boolean] = [true, false]) => {
        mockUseUser([{ MaxDriveSpace: 10, UsedDriveSpace: 10 - driveSpaceLeft }]);
        mockUseNotifications({ createNotification });
        vi.mocked(useCanUpdateBilling).mockReturnValue(canUpdateBilling);
        return renderHook(() => useDriveRoomCheck());
    };

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('says the file fits, with no message, when it takes all the space left', () => {
        const { result } = setup();

        expect(result.current.hasDriveRoom(driveSpaceLeft)).toBe(true);
        expect(createNotification).not.toHaveBeenCalled();
    });

    it("says the file doesn't fit, with no message, when it's bigger than the space left", () => {
        const { result } = setup();

        expect(result.current.hasDriveRoom(driveSpaceLeft + 1)).toBe(false);
        expect(createNotification).not.toHaveBeenCalled();
    });

    it('tells someone who can manage billing to free up space', () => {
        const { result } = setup([true, false]);

        result.current.showDriveFullError();

        expect(createNotification).toHaveBeenCalledTimes(1);
        expect(createNotification).toHaveBeenCalledWith({ text: freeUpSpaceText, type: 'error' });
    });

    it("tells someone who can't manage billing to contact their administrator", () => {
        const { result } = setup([false, false]);

        result.current.showDriveFullError();

        expect(createNotification).toHaveBeenCalledWith({ text: contactAdministratorText, type: 'error' });
    });

    it.each([
        [
            'someone who can manage billing',
            [true, false] as [boolean, boolean],
            'Not enough Drive storage to save these attachments. Free up space in Drive and try again.',
        ],
        [
            "someone who can't manage billing",
            [false, false] as [boolean, boolean],
            'Not enough Drive storage to save these attachments. Free up space in Drive or contact your administrator to get more storage.',
        ],
    ])('says these attachments for several files, to %s', (_, canUpdateBilling, text) => {
        const { result } = setup(canUpdateBilling);

        result.current.showDriveFullError({ hasMultipleAttachments: true });

        expect(createNotification).toHaveBeenCalledWith({ text, type: 'error' });
    });

    it('uses the free-up-space wording while billing permissions are still loading', () => {
        const { result } = setup([false, true]);

        result.current.showDriveFullError();

        expect(createNotification).toHaveBeenCalledWith({ text: freeUpSpaceText, type: 'error' });
    });
});
