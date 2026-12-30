import { fireEvent, render, screen } from '@testing-library/react';
import type { Mock } from 'vitest';

import { useHasSentinelRecoveryRules } from '@proton/account-recovery/recovery/sentinelHooks';
import { useUpdateAccountRecovery } from '@proton/account-recovery/recovery/useUpdateAccountRecovery';
import { useUser } from '@proton/account/user/hooks';
import { useTheme } from '@proton/theme/ThemeProvider';
import { useFlag } from '@proton/unleash/useFlag';

import RecoveryEmailSubpage from './RecoveryEmailSubpage';

vi.mock('@proton/account-recovery/recovery/sentinelHooks');
vi.mock('@proton/account-recovery/recovery/useUpdateAccountRecovery');
vi.mock('@proton/theme/ThemeProvider');
vi.mock('@proton/account/user/hooks');
vi.mock('@proton/unleash/useFlag');
vi.mock('@proton/account-recovery/recovery/email/RecoveryEmail', () => ({
    __esModule: true,
    default: () => {
        return null;
    },
}));
vi.mock('@proton/account-recovery/recovery/LastChanged', () => ({
    LastChanged: () => {
        return null;
    },
}));

const mockUseHasSentinelRecoveryRules = vi.mocked(useHasSentinelRecoveryRules);
const mockUseUpdateAccountRecovery = useUpdateAccountRecovery as Mock;
const mockUseTheme = useTheme as Mock;

const DESCRIPTION = 'If disabled, Proton will still use your recovery email to send security notifications.';
const SENTINEL_DISABLE_WARNING = 'To ensure the highest possible security of your account, disable Recovery by email.';

// The warning is split across a <strong> element, so match on the paragraph's full text content.
const matchSentinelDisableWarning = (_content: string, element: Element | null) => {
    return element?.tagName === 'P' && element.textContent === SENTINEL_DISABLE_WARNING;
};

interface SetupOptions {
    hasSentinelRecoveryRules: boolean;
    hasReset: boolean;
    isManagedByOrganization?: boolean;
}

const MANAGED_INFO = 'Your organization manages your recovery email. Contact your administrator to change it.';
const ENCRYPTED_DATA_INFO = /alone doesn't allow you to recover your encrypted data/;

const setup = ({ hasSentinelRecoveryRules, hasReset, isManagedByOrganization }: SetupOptions) => {
    const onChange = vi.fn();
    mockUseHasSentinelRecoveryRules.mockReturnValue([
        { hasSentinelRecoveryRules } as ReturnType<typeof useHasSentinelRecoveryRules>[0],
        false,
    ]);
    mockUseTheme.mockReturnValue({ information: { dark: false } });
    mockUseUpdateAccountRecovery.mockReturnValue({
        el: null,
        data: {
            loading: false,
            emailRecovery: {
                value: 'recovery@example.com',
                isVerified: true,
                hasReset,
                legacyEnabled: hasReset,
                updateTime: 0,
            },
        },
        recoveryEmail: {
            handleChangeEmailValue: vi.fn(),
            toggleProps: { checked: hasReset, onChange, loading: false },
            props: {},
        },
    });

    vi.mocked(useUser).mockReturnValue([
        { Private: isManagedByOrganization ? 0 : 1, Flags: {} } as ReturnType<typeof useUser>[0],
        false,
    ] as ReturnType<typeof useUser>);
    vi.mocked(useFlag).mockReturnValue(true);
    render(<RecoveryEmailSubpage />);

    return { onChange, toggle: document.getElementById('passwordEmailResetToggle') as HTMLInputElement };
};

describe('RecoveryEmailSubpage', () => {
    afterEach(() => {
        vi.clearAllMocks();
    });

    it('doesn’t let a member turn off recovery by email that the organization manages', () => {
        const { toggle } = setup({ hasSentinelRecoveryRules: false, hasReset: true, isManagedByOrganization: true });

        expect(toggle).toBeDisabled();
        expect(screen.getByText(MANAGED_INFO)).toBeInTheDocument();
        expect(screen.queryByText(ENCRYPTED_DATA_INFO)).not.toBeInTheDocument();
    });

    it('lets a member turn on recovery by email that the organization manages', () => {
        const { toggle } = setup({ hasSentinelRecoveryRules: false, hasReset: false, isManagedByOrganization: true });

        expect(toggle).not.toBeDisabled();
    });

    it('says nothing about the organization when the email isn’t managed', () => {
        setup({ hasSentinelRecoveryRules: false, hasReset: true });

        expect(screen.queryByText(MANAGED_INFO)).not.toBeInTheDocument();
        expect(screen.getByText(ENCRYPTED_DATA_INFO)).toBeInTheDocument();
    });

    it('lets a Sentinel user enable recovery by email', () => {
        const { toggle } = setup({ hasSentinelRecoveryRules: true, hasReset: false });

        expect(toggle).not.toBeDisabled();
        expect(toggle).not.toBeChecked();
        expect(screen.getByText(DESCRIPTION)).toBeInTheDocument();
        expect(screen.queryByText(/not available while/)).not.toBeInTheDocument();
        expect(screen.queryByText(matchSentinelDisableWarning)).not.toBeInTheDocument();
    });

    it('shows the Sentinel warning when a Sentinel user has recovery by email enabled', () => {
        const { toggle } = setup({ hasSentinelRecoveryRules: true, hasReset: true });

        expect(toggle).toBeChecked();
        expect(toggle).not.toBeDisabled();
        expect(screen.getByText(DESCRIPTION)).toBeInTheDocument();
        expect(screen.getByText(matchSentinelDisableWarning)).toBeInTheDocument();
    });

    it('shows the same description and no warning for a non-Sentinel user', () => {
        const { toggle } = setup({ hasSentinelRecoveryRules: false, hasReset: false });

        expect(toggle).not.toBeDisabled();
        expect(screen.getByText(DESCRIPTION)).toBeInTheDocument();
        expect(screen.queryByText(matchSentinelDisableWarning)).not.toBeInTheDocument();
    });

    it('calls the toggle handler when a Sentinel user enables recovery by email', () => {
        const { toggle, onChange } = setup({ hasSentinelRecoveryRules: true, hasReset: false });

        fireEvent.click(toggle);

        expect(onChange).toHaveBeenCalledTimes(1);
    });
});
