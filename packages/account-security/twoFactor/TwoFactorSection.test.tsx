import { cleanup, render, screen, within } from '@testing-library/react';

import { useUserSettings } from '@proton/account/userSettings/hooks';
import { mockUseConfig } from '@proton/app-context/testing/mockUseConfig';
import { useDispatch, useSelector } from '@proton/redux-shared-store/sharedProvider';
import { APPS } from '@proton/shared/lib/constants';
import { SETTINGS_2FA_ENABLED, type UserSettings } from '@proton/shared/lib/interfaces/UserSettings';
import { Fido2CredentialFlags, type RegisteredKey } from '@proton/shared/lib/webauthn/interface';

import { maxReliableSecurityKeyLength } from '../fido/constants';
import TwoFactorSection from './TwoFactorSection';

vi.mock('@proton/account/userSettings/hooks');
vi.mock('@proton/redux-shared-store/sharedProvider');
vi.mock('@proton/app-context/useNotifications', () => ({
    useNotifications: () => ({ createNotification: vi.fn() }),
}));
vi.mock('@proton/components/hooks/useErrorHandler', () => ({ default: () => vi.fn() }));
// Security keys need browser and app support; these tests are about layout, so assume both
vi.mock('@proton/shared/lib/webauthn/helper', () => ({ getHasWebAuthnSupport: () => true }));
vi.mock('@proton/shared/lib/authentication/twoFactor', async () => ({
    ...(await vi.importActual('@proton/shared/lib/authentication/twoFactor')),
    getHasFIDO2Support: () => true,
}));
vi.mock('../authenticatorPromotion/AuthenticatorPromotionBanner', () => ({
    __esModule: true,
    default: () => null,
}));

const mockUseUserSettings = vi.mocked(useUserSettings);
const mockUseSelector = vi.mocked(useSelector);
const mockUseDispatch = vi.mocked(useDispatch);

const buildKeys = (count: number, compromisedKeys: number[] = []) =>
    Array.from({ length: count }, (_, index) => ({
        Name: `Key ${index + 1}`,
        CredentialID: [index + 1],
        Flags: compromisedKeys.includes(index) ? Fido2CredentialFlags.Compromised : 0,
    })) as unknown as RegisteredKey[];

interface SetupOptions {
    headingLevel?: 2 | 3;
    totp?: boolean;
    securityKey?: boolean;
    keyCount?: number;
    compromisedKeys?: number[];
    maxKeys?: number;
    hasRecoveryMethod?: boolean;
}

const setup = ({
    headingLevel,
    totp = false,
    securityKey = false,
    keyCount = 0,
    compromisedKeys = [],
    maxKeys = 6,
    hasRecoveryMethod = false,
}: SetupOptions = {}) => {
    const enabled = (totp ? SETTINGS_2FA_ENABLED.OTP : 0) | (securityKey ? SETTINGS_2FA_ENABLED.FIDO2 : 0);
    const userSettings = {
        '2FA': { Enabled: enabled, RegisteredKeys: buildKeys(keyCount, compromisedKeys), MaxRegisteredKeys: maxKeys },
        Flags: { Fido2CredentialsPinOptIn: 0 },
    } as unknown as UserSettings;
    mockUseUserSettings.mockReturnValue([userSettings, false, undefined]);
    mockUseSelector.mockReturnValue({ availableRecoveryMethods: [], hasRecoveryMethod });
    mockUseDispatch.mockReturnValue(vi.fn());
    mockUseConfig({ APP_NAME: APPS.PROTONACCOUNT });

    render(<TwoFactorSection headingLevel={headingLevel} />);
};

describe('TwoFactorSection', () => {
    afterEach(() => {
        vi.clearAllMocks();
    });

    it('has no title of its own: the page or section around it gives one', () => {
        setup();

        expect(screen.queryByRole('heading', { name: 'Two-factor authentication' })).not.toBeInTheDocument();
        expect(screen.getByText(/Add another layer of security to your account/)).toBeInTheDocument();
    });

    it.each([
        ['a section of a page, by default', undefined, 3],
        ['its own page', 2, 2],
    ] as const)('titles each method with a heading at the right level in %s', (_case, headingLevel, expected) => {
        setup({ headingLevel });

        expect(screen.getByRole('heading', { name: 'Authenticator app', level: expected })).toBeInTheDocument();
        expect(screen.getByRole('heading', { name: 'Security keys', level: expected })).toBeInTheDocument();
    });

    it('groups the methods under their own headings', () => {
        setup();

        expect(screen.getByRole('heading', { name: 'Authenticator app' })).toBeInTheDocument();
        expect(screen.getByRole('heading', { name: 'Security keys' })).toBeInTheDocument();
        expect(screen.getByText('Enter a time-based one-time password from an app')).toBeInTheDocument();
        expect(screen.getByText('Use a physical U2F or FIDO2 key')).toBeInTheDocument();
    });

    it('shows each toggle on or off to match its method', () => {
        setup({ totp: true, securityKey: false });

        expect(screen.getByRole('checkbox', { name: /Authenticator app/ })).toBeChecked();
        expect(screen.getByRole('checkbox', { name: /^Security key/ })).not.toBeChecked();
    });

    // Some older keys need the PIN requirement set before they are added, so it is offered without any key
    it('offers the PIN requirement before any security key is added', () => {
        setup({ securityKey: false });
        expect(screen.getByText('Require PIN for security key')).toBeInTheDocument();
    });

    it('offers the PIN requirement when a security key is on', () => {
        setup({ securityKey: true, keyCount: 1 });
        expect(screen.getByText('Require PIN for security key')).toBeInTheDocument();
    });

    it('offers recovery when a method is on and the account has a recovery method', () => {
        setup({ totp: true, hasRecoveryMethod: true });
        expect(screen.getByRole('button', { name: 'Lost access to your 2FA device?' })).toBeInTheDocument();
    });

    it.each([
        ['no method is on', { hasRecoveryMethod: true }],
        ['the account has no recovery method', { totp: true, hasRecoveryMethod: false }],
    ])('offers no recovery when %s', (_case, options) => {
        setup(options);
        expect(screen.queryByRole('button', { name: 'Lost access to your 2FA device?' })).not.toBeInTheDocument();
    });

    it('marks a compromised key, and only that one', () => {
        setup({ securityKey: true, keyCount: 2, compromisedKeys: [1] });

        const [firstKey, secondKey] = screen.getAllByTestId('fido2:security-key');
        expect(within(firstKey).queryAllByText('Compromised')).toHaveLength(0);
        expect(within(secondKey).getAllByText('Compromised').length).toBeGreaterThan(0);
    });

    it('explains the limit, and offers no new key, once the maximum is reached', () => {
        setup({ securityKey: true, keyCount: 6, maxKeys: 6 });

        expect(screen.getByText(`You've reached the maximum of 6 security keys.`)).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'New security key' })).not.toBeInTheDocument();
        expect(screen.getAllByTestId('fido2:security-key')).toHaveLength(6);
    });

    it('takes the limit from the user settings, and falls back to 4 without one', () => {
        setup({ securityKey: true, keyCount: 1, maxKeys: 6 });
        expect(screen.getByText('(1/6)')).toBeInTheDocument();

        cleanup();
        setup({ securityKey: true, keyCount: 1, maxKeys: 0 });
        expect(screen.getByText('(1/4)')).toBeInTheDocument();
    });

    it('warns that sign-in can fail on older Apple systems only above the reliable number of keys', () => {
        const warning = /signing in can fail on older versions of macOS and iOS/;

        setup({ securityKey: true, keyCount: maxReliableSecurityKeyLength });
        expect(screen.queryByText(warning)).not.toBeInTheDocument();

        cleanup();
        setup({ securityKey: true, keyCount: maxReliableSecurityKeyLength + 1 });
        expect(screen.getByText(warning)).toBeInTheDocument();
    });

    it('keeps the count and the New security key button outside the table, as a stacked table hides its header row', () => {
        setup({ securityKey: true, keyCount: 1, maxKeys: 6 });

        const table = screen.getByRole('table', { name: 'Security keys' });
        expect(within(table).queryByText('(1/6)')).not.toBeInTheDocument();
        expect(within(table).queryByRole('button', { name: 'New security key' })).not.toBeInTheDocument();
        expect(screen.getByText('(1/6)')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'New security key' })).toBeInTheDocument();
    });

    it('lets users add a key below the maximum', () => {
        setup({ securityKey: true, keyCount: 1 });

        expect(screen.getByRole('button', { name: 'New security key' })).toBeInTheDocument();
        expect(screen.queryByText(/Remove to change/)).not.toBeInTheDocument();
    });
});
