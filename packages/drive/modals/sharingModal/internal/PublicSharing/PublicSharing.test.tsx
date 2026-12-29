import { MemberRole, ValidationError } from '@protontech/drive-sdk';
import { render } from '@testing-library/react';

import { useUser } from '@proton/account/user/hooks';
import type { UserModel } from '@proton/shared/lib/interfaces/User';

import { useDriveUpsellModal } from './DriveUpsellModal';
import { PublicRoleDropdownMenu } from './PublicRoleDropdownMenu';
import { PublicSharing } from './PublicSharing';

vi.mock('@proton/account/user/hooks', () => ({ useUser: vi.fn() }));
vi.mock('@proton/app-context/useConfig', () => ({ useConfig: () => ({ APP_NAME: 'proton-drive' }) }));
vi.mock('@proton/components/components/link/useSettingsLink', () => ({ default: () => vi.fn() }));
vi.mock('@proton/components/components/upsell/config/useUpsellConfig', () => ({
    default: () => ({ upgradePath: '/drive/upgrade' }),
}));
vi.mock('./DriveUpsellModal', () => ({ useDriveUpsellModal: vi.fn() }));
vi.mock('./PublicLinkSettingsModal', () => ({ usePublickLinkSettingsModal: () => [null, vi.fn()] }));
vi.mock('./PublicRoleDropdownMenu', () => ({ PublicRoleDropdownMenu: vi.fn(() => null) }));

const publicEditLimitMessage = 'Max amount of editable public urls limited to 3 on your plan. Please upgrade.';

const changeRoleToEditor = ({ onUpdate }: { onUpdate: () => Promise<void> }) => {
    const showDriveUpsellModal = vi.fn();
    vi.mocked(useUser).mockReturnValue([{ isFree: true } as UserModel, false]);
    vi.mocked(useDriveUpsellModal).mockReturnValue({ driveUpsellModal: null, showDriveUpsellModal });

    render(
        <PublicSharing
            publicLink={{ role: MemberRole.Viewer, url: 'https://example.com/urls/token', isExpired: false }}
            onUpdate={onUpdate}
            onCreate={vi.fn()}
            onDelete={vi.fn()}
            isLoading={false}
            viewOnly={false}
        />
    );

    const [dropdownProps] = vi.mocked(PublicRoleDropdownMenu).mock.lastCall ?? [];
    if (!dropdownProps) {
        throw new Error('PublicRoleDropdownMenu was not rendered');
    }
    const { onChangeRole } = dropdownProps;
    return { changeRole: () => onChangeRole(MemberRole.Editor), showDriveUpsellModal };
};

describe('PublicSharing', () => {
    it.each([
        {
            source: 'an SDK ValidationError',
            error: new ValidationError(publicEditLimitMessage, 200004),
        },
        {
            source: 'an API error',
            error: { status: 422, data: { Code: 200004, Error: publicEditLimitMessage } },
        },
    ])('opens the Drive Plus upsell when editing is refused with code 200004 as $source', async ({ error }) => {
        const onUpdate = vi.fn().mockRejectedValue(error);
        const { changeRole, showDriveUpsellModal } = changeRoleToEditor({ onUpdate });

        await changeRole();

        expect(onUpdate).toHaveBeenCalledWith({ role: MemberRole.Editor });
        expect(showDriveUpsellModal).toHaveBeenCalledTimes(1);
        expect(showDriveUpsellModal).toHaveBeenCalledWith(
            expect.objectContaining({
                'data-testid': 'public-sharing',
                titleModal: 'Need to share more files with edit access?',
                description: 'Upgrade to Drive Plus 200 GB to keep sharing files with edit access',
            })
        );
    });

    it('passes any other refusal on without opening the upsell', async () => {
        const error = new ValidationError('Invalid expiration date', 2000);
        const { changeRole, showDriveUpsellModal } = changeRoleToEditor({
            onUpdate: vi.fn().mockRejectedValue(error),
        });

        await expect(changeRole()).rejects.toBe(error);
        expect(showDriveUpsellModal).not.toHaveBeenCalled();
    });
});
