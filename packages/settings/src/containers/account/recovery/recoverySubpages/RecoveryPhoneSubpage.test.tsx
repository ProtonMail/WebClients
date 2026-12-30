import { fireEvent, render, screen } from '@testing-library/react';
import type { Mock } from 'vitest';

import { useHasSentinelRecoveryRules } from '@proton/account-recovery/recovery/sentinelHooks';
import { useUpdateAccountRecovery } from '@proton/account-recovery/recovery/useUpdateAccountRecovery';
import { useUser } from '@proton/account/user/hooks';
import useMyCountry from '@proton/components/hooks/useMyCountry';
import { useTheme } from '@proton/theme/ThemeProvider';
import { useFlag } from '@proton/unleash/useFlag';

import RecoveryPhoneSubpage from './RecoveryPhoneSubpage';

vi.mock('@proton/account-recovery/recovery/sentinelHooks');
vi.mock('@proton/account-recovery/recovery/useUpdateAccountRecovery');
vi.mock('@proton/theme/ThemeProvider');
vi.mock('@proton/components/hooks/useMyCountry');
vi.mock('@proton/account/user/hooks');
vi.mock('@proton/unleash/useFlag');
vi.mock('@proton/account-recovery/recovery/phone/RecoveryPhone', () => ({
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
const mockUseMyCountry = vi.mocked(useMyCountry);

const DESCRIPTION = 'If disabled, Proton will still use your recovery phone to send security notifications.';
const ENCRYPTED_DATA_INFO = /alone doesn’t allow you to recover your encrypted data/;
const SENTINEL_DISABLE_WARNING = 'To ensure the highest possible security of your account, disable Recovery by phone.';

// The warning is split across a <strong> element, so match on the paragraph's full text content.
const matchSentinelDisableWarning = (_content: string, element: Element | null) => {
    return element?.tagName === 'P' && element.textContent === SENTINEL_DISABLE_WARNING;
};

interface SetupOptions {
    hasSentinelRecoveryRules: boolean;
    hasReset: boolean;
    isNonPrivateMember?: boolean;
}

const setup = ({ hasSentinelRecoveryRules, hasReset, isNonPrivateMember = false }: SetupOptions) => {
    const onChange = vi.fn();
    vi.mocked(useUser).mockReturnValue([
        { Private: isNonPrivateMember ? 0 : 1, Flags: {} } as ReturnType<typeof useUser>[0],
        false,
    ] as ReturnType<typeof useUser>);
    vi.mocked(useFlag).mockReturnValue(true);
    mockUseHasSentinelRecoveryRules.mockReturnValue([
        { hasSentinelRecoveryRules } as ReturnType<typeof useHasSentinelRecoveryRules>[0],
        false,
    ]);
    mockUseTheme.mockReturnValue({ information: { dark: false } });
    mockUseMyCountry.mockReturnValue('CH');
    mockUseUpdateAccountRecovery.mockReturnValue({
        el: null,
        data: {
            loading: false,
            phoneRecovery: {
                value: '+41791234567',
                isVerified: true,
                hasReset,
                legacyEnabled: hasReset,
                updateTime: 0,
            },
        },
        recoveryPhone: {
            handleChangePhoneValue: vi.fn(),
            toggleProps: { checked: hasReset, onChange, loading: false },
            props: {},
        },
    });

    render(<RecoveryPhoneSubpage />);

    return { onChange, toggle: document.getElementById('passwordPhoneResetToggle') as HTMLInputElement };
};

describe('RecoveryPhoneSubpage', () => {
    afterEach(() => {
        vi.clearAllMocks();
    });

    it('lets a Sentinel user enable recovery by phone', () => {
        const { toggle } = setup({ hasSentinelRecoveryRules: true, hasReset: false });

        expect(toggle).not.toBeDisabled();
        expect(toggle).not.toBeChecked();
        expect(screen.getByText(DESCRIPTION)).toBeInTheDocument();
        expect(screen.queryByText(/not available while/)).not.toBeInTheDocument();
        expect(screen.queryByText(matchSentinelDisableWarning)).not.toBeInTheDocument();
    });

    it('shows the Sentinel warning when a Sentinel user has recovery by phone enabled', () => {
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

    it('tells a private user the phone alone doesn’t recover their encrypted data', () => {
        setup({ hasSentinelRecoveryRules: false, hasReset: true });

        expect(screen.getByText(ENCRYPTED_DATA_INFO)).toBeInTheDocument();
    });

    it('doesn’t show the encrypted data note to a non-private member', () => {
        setup({ hasSentinelRecoveryRules: false, hasReset: true, isNonPrivateMember: true });

        expect(screen.queryByText(ENCRYPTED_DATA_INFO)).not.toBeInTheDocument();
    });

    it('calls the toggle handler when a Sentinel user enables recovery by phone', () => {
        const { toggle, onChange } = setup({ hasSentinelRecoveryRules: true, hasReset: false });

        fireEvent.click(toggle);

        expect(onChange).toHaveBeenCalledTimes(1);
    });
});
