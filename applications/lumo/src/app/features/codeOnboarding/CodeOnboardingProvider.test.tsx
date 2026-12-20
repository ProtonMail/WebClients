import type { ReactNode } from 'react';

import { act, fireEvent, render, screen } from '@testing-library/react';
import type { Mock } from 'vitest';

import { useEntitlementChecksForOrgAndUser } from '@proton/account/entitlementCatalog/hooks';
import { isDesktopEnvironment } from '@proton/lumo-api-client/core/desktop-tools';
import { useLumoPlanOptions } from '@proton/lumo-plans/useLumoPlanOptions';
import { EntitlementName } from '@proton/payments/core/entitlements/entitlement-names';
import { LUMO_UPSELL_PATHS } from '@proton/shared/lib/constants';

import { useLumoFlags } from '../../hooks/useLumoFlags';
import { useIsGuest } from '../../providers/IsGuestProvider';
import { useLumoSelector } from '../../redux/hooks';
import { openLumoUpsellModal } from '../../upsells/providers/LumoUpsellModalProvider';
import {
    sendCodeOnboardingEndedEvent,
    sendCodeOnboardingInstallClickedEvent,
    sendCodeOnboardingShownEvent,
    sendCodeOnboardingStepViewedEvent,
} from '../../util/telemetry';
import {
    OnboardingBlockingProvider,
    useIsDesktopOnboardingBlocking,
} from '../desktopOnboarding/DesktopOnboardingProvider';
import { getDesktopOnboardingSurface } from '../desktopOnboarding/desktopOnboardingSurface';
import { CodeOnboardingProvider, LUMO_CODE_PAGE_URL } from './CodeOnboardingProvider';
import { getCodeOnboardingRecord } from './codeOnboardingStorage';

vi.mock('@proton/account/entitlementCatalog/hooks', () => ({
    useEntitlementChecksForOrgAndUser: vi.fn(),
}));
vi.mock('@proton/lumo-api-client/core/desktop-tools', () => ({
    isDesktopEnvironment: vi.fn(),
}));
vi.mock('../../components/Composer/hooks/useNativeComposerVisibilityApi', () => ({
    useNativeComposerVisibilityApi: vi.fn(),
}));
vi.mock('../../hooks/useLumoFlags', () => ({
    useLumoFlags: vi.fn(),
}));
vi.mock('../../providers/IsGuestProvider', () => ({
    useIsGuest: vi.fn(),
}));
vi.mock('../../redux/hooks', () => ({
    useLumoSelector: vi.fn(),
}));
vi.mock('../../redux/selectors', () => ({
    selectMasterKeyState: (state: { masterKey: unknown }) => {
        return state.masterKey;
    },
}));
vi.mock('../../upsells/providers/LumoUpsellModalProvider', () => ({
    openLumoUpsellModal: vi.fn(),
}));
vi.mock('@proton/lumo-plans/useLumoPlanOptions', () => ({
    useLumoPlanOptions: vi.fn(),
}));
vi.mock('../desktopOnboarding/desktopOnboardingSurface', () => ({
    getDesktopOnboardingSurface: vi.fn(),
}));
vi.mock('../../util/telemetry', () => ({
    sendCodeOnboardingShownEvent: vi.fn(),
    sendCodeOnboardingStepViewedEvent: vi.fn(),
    sendCodeOnboardingInstallClickedEvent: vi.fn(),
    sendCodeOnboardingEndedEvent: vi.fn(),
}));

const BlockingProbe = () => {
    const isBlocking = useIsDesktopOnboardingBlocking();
    return <span data-testid="blocking">{String(isBlocking)}</span>;
};

interface SetupOptions {
    flag?: boolean;
    isGuest?: boolean;
    surface?: 'web' | 'mobile-web' | 'ios-app' | 'android-app';
    isDesktopApp?: boolean;
    showPlanCards?: boolean;
    hasLumoCode?: boolean;
    isB2B?: boolean;
    planLoading?: boolean;
    entitlementsLoading?: boolean;
    /** Another onboarding (the desktop introductions) holds the screen in this session. */
    isOtherOnboardingBlocking?: boolean;
}

interface OuterProps {
    isBlocking: boolean;
    children: ReactNode;
}

const Outer = ({ isBlocking, children }: OuterProps) => {
    return <OnboardingBlockingProvider isBlocking={isBlocking}>{children}</OnboardingBlockingProvider>;
};

const setup = ({
    flag = true,
    isGuest = false,
    surface = 'web',
    isDesktopApp = false,
    showPlanCards = true,
    hasLumoCode = false,
    isB2B = false,
    planLoading = false,
    entitlementsLoading = false,
    isOtherOnboardingBlocking = false,
}: SetupOptions = {}) => {
    (useLumoFlags as Mock).mockReturnValue({ codeOnboardingModal: flag });
    (useIsGuest as Mock).mockReturnValue(isGuest);
    (getDesktopOnboardingSurface as Mock).mockReturnValue(surface);
    (isDesktopEnvironment as Mock).mockReturnValue(isDesktopApp);
    (useLumoPlanOptions as Mock).mockReturnValue({ isLoading: planLoading, showPlanCards });
    (useEntitlementChecksForOrgAndUser as Mock).mockReturnValue([
        {
            hasEntitlement: (name: EntitlementName) => {
                return name === EntitlementName.LumoCode && hasLumoCode;
            },
            isB2B,
        },
        entitlementsLoading,
    ]);
    (useLumoSelector as Mock).mockImplementation((selector) => {
        return selector({ masterKey: { status: 'ready' } });
    });
    return render(
        <Outer isBlocking={isOtherOnboardingBlocking}>
            <CodeOnboardingProvider>
                <BlockingProbe />
            </CodeOnboardingProvider>
        </Outer>
    );
};

const advancePastDelay = () => {
    act(() => {
        vi.advanceTimersByTime(500);
    });
};

const heading = () => {
    return screen.queryByRole('heading', { level: 2 });
};

const click = (name: string) => {
    fireEvent.click(screen.getByRole('button', { name }));
};

describe('CodeOnboardingProvider', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.clearAllMocks();
        localStorage.clear();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('opens 500ms after load on the web and holds back other onboarding', () => {
        setup();
        expect(screen.getByTestId('blocking')).toHaveTextContent('true');
        expect(heading()).toBeNull();
        advancePastDelay();
        expect(heading()).toHaveTextContent('Build with Lumo Code');
        expect(screen.getByText('Step 1 of 3')).toBeInTheDocument();
        expect(sendCodeOnboardingShownEvent).toHaveBeenCalledWith({ surface: 'web', stepCount: 3 });
        expect(sendCodeOnboardingStepViewedEvent).toHaveBeenCalledWith({ surface: 'web', step: 'lumo-code' });
        expect(getCodeOnboardingRecord()?.outcome).toBe('shown');
    });

    it('opens in the desktop app and says so in telemetry', () => {
        setup({ isDesktopApp: true });
        advancePastDelay();
        expect(heading()).toHaveTextContent('Build with Lumo Code');
        expect(sendCodeOnboardingShownEvent).toHaveBeenCalledWith({ surface: 'desktop-app', stepCount: 3 });
    });

    it.each([
        ['with the flag off', { flag: false }],
        ['for guests', { isGuest: true }],
        ['on phones and tablets', { surface: 'mobile-web' as const }],
        ['in the iOS app', { surface: 'ios-app' as const }],
        ['in the Android app', { surface: 'android-app' as const }],
    ])('never opens %s', (_, options) => {
        setup(options);
        advancePastDelay();
        expect(heading()).toBeNull();
        expect(screen.getByTestId('blocking')).toHaveTextContent('false');
        expect(useEntitlementChecksForOrgAndUser).not.toHaveBeenCalled();
    });

    it('does not open again on this device once shown', () => {
        const { unmount } = setup();
        advancePastDelay();
        unmount();
        setup();
        advancePastDelay();
        expect(heading()).toBeNull();
    });

    it.each([
        ['the plan', { planLoading: true }],
        ['the entitlements', { entitlementsLoading: true }],
    ])('waits for %s before opening', (_, options) => {
        setup(options);
        advancePastDelay();
        expect(heading()).toBeNull();
    });

    it('waits while a desktop introduction holds the screen', () => {
        setup({ isOtherOnboardingBlocking: true });
        advancePastDelay();
        expect(heading()).toBeNull();
        expect(getCodeOnboardingRecord()).toBeNull();
    });

    it('"Install Lumo Code" opens the Lumo Code page in a new tab and keeps the tour open', () => {
        const open = vi.spyOn(window, 'open').mockImplementation(() => {
            return null;
        });
        setup();
        advancePastDelay();
        click('Install Lumo Code');
        expect(open).toHaveBeenCalledWith(LUMO_CODE_PAGE_URL, '_blank', 'noopener,noreferrer');
        expect(sendCodeOnboardingInstallClickedEvent).toHaveBeenCalledWith({ surface: 'web' });
        expect(heading()).toHaveTextContent('Build with Lumo Code');
        open.mockRestore();
    });

    it('walks Lumo Code → API → Ultra; "See plans" opens the in-app plans', () => {
        setup();
        advancePastDelay();
        click('Next');
        expect(heading()).toHaveTextContent('Connect to the Lumo API');
        expect(sendCodeOnboardingStepViewedEvent).toHaveBeenCalledWith({ surface: 'web', step: 'api' });
        click('Next');
        expect(heading()).toHaveTextContent('Do more with new Lumo plans');
        click('See plans');
        expect(openLumoUpsellModal).toHaveBeenCalledWith(LUMO_UPSELL_PATHS.LUMO_CODE_ONBOARDING);
        expect(sendCodeOnboardingEndedEvent).toHaveBeenCalledWith({
            surface: 'web',
            step: 'ultra',
            method: 'see-plans',
            stepCount: 3,
        });
        expect(getCodeOnboardingRecord()?.outcome).toBe('see-plans');
    });

    it('"Got it" on the Ultra step closes the tour', () => {
        setup();
        advancePastDelay();
        click('Next');
        click('Next');
        click('Got it');
        expect(openLumoUpsellModal).not.toHaveBeenCalled();
        expect(getCodeOnboardingRecord()?.outcome).toBe('got-it');
    });

    it.each([
        ['who already have Lumo Code', { hasLumoCode: true }],
        ['in business organizations', { isB2B: true }],
        ['who cannot buy a plan here', { showPlanCards: false }],
    ])('leaves out the Ultra step for people %s; the API step ends the tour', (_, options) => {
        setup(options);
        advancePastDelay();
        expect(screen.getByText('Step 1 of 2')).toBeInTheDocument();
        click('Next');
        expect(heading()).toHaveTextContent('Connect to the Lumo API');
        expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
        click('Got it');
        expect(sendCodeOnboardingEndedEvent).toHaveBeenCalledWith({
            surface: 'web',
            step: 'api',
            method: 'got-it',
            stepCount: 2,
        });
        expect(getCodeOnboardingRecord()?.outcome).toBe('got-it');
    });

    it('× closes from a middle step, records where, and keeps other onboarding back for the session', () => {
        setup();
        advancePastDelay();
        click('Next');
        click('Close');
        expect(sendCodeOnboardingEndedEvent).toHaveBeenCalledWith({
            surface: 'web',
            step: 'api',
            method: 'close',
            stepCount: 3,
        });
        expect(getCodeOnboardingRecord()?.outcome).toBe('closed');
        expect(screen.getByTestId('blocking')).toHaveTextContent('true');
    });
});
