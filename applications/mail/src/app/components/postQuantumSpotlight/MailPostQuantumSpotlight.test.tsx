import { act, fireEvent, screen } from '@testing-library/react';

import { getModelState } from '@proton/account/testing/getModelState';
import useSettingsLink from '@proton/components/components/link/useSettingsLink';
import { FeatureCode } from '@proton/features/interface';
import { getFeatureFlagsState } from '@proton/features/testing/features';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import { mockUseFlag } from '@proton/unleash/testing/mockUseFlag';

import { addApiMock, clearApiMocks } from '../../helpers/tests/api';
import { mailTestRender } from '../../helpers/tests/render';
import type { MailState } from '../../store/rootReducer';
import MailPostQuantumSpotlight from './MailPostQuantumSpotlight';

// Leaves the app
vi.mock('@proton/components/components/link/useSettingsLink', () => ({ __esModule: true, default: vi.fn() }));
// Keeps the tests from sending telemetry
vi.mock('../../telemetry/postQuantumSpotlightEvents', () => ({
    trackPostQuantumSpotlightShown: vi.fn(),
    trackPostQuantumSpotlightEnableClicked: vi.fn(),
    trackPostQuantumSpotlightDismissed: vi.fn(),
}));

const markAsSeen = vi.fn();
const querySessions = vi.fn();
const goToSettings = vi.fn();

const render = async (preloadedState: Partial<MailState> = {}) => {
    const result = await mailTestRender(<MailPostQuantumSpotlight />, {
        preloadedState: {
            user: getModelState({ isSelf: true, isPrivate: true, Flags: {} } as UserModel),
            features: getFeatureFlagsState([[FeatureCode.PostQuantumOptInSpotlight, true]]),
            ...preloadedState,
        } as Partial<MailState>,
    });
    // The spotlight waits for the mailbox to settle before it appears
    await act(async () => {
        await vi.advanceTimersByTimeAsync(3000);
    });
    return result;
};

const getSpotlight = () => {
    return screen.queryByRole('complementary', { name: 'Encryption built for tomorrow' });
};

describe('MailPostQuantumSpotlight', () => {
    beforeEach(() => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        mockUseFlag(true);
        vi.mocked(useSettingsLink).mockReturnValue(goToSettings);
        querySessions.mockReturnValue({ Sessions: [{ PgpV6Capable: true }] });
        markAsSeen.mockReturnValue({ Feature: { Code: FeatureCode.PostQuantumOptInSpotlight, Value: false } });
        addApiMock('auth/v4/sessions', querySessions, 'get');
        addApiMock(`core/v4/features/${FeatureCode.PostQuantumOptInSpotlight}/value`, markAsSeen, 'put');
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.clearAllMocks();
        clearApiMocks();
    });

    it('shows to a user who can opt in', async () => {
        await render();

        expect(getSpotlight()).toBeInTheDocument();
    });

    it.each([
        [
            'the welcome flow is not done',
            { welcomeFlags: { hasGenericWelcomeStep: false, isWelcomeFlow: true, isDone: false, isReplay: false } },
        ],
        [
            'the spotlight was already dismissed',
            { features: getFeatureFlagsState([[FeatureCode.PostQuantumOptInSpotlight, false]]) },
        ],
    ])('does not show, nor check whether the user can opt in, when %s', async (_, preloadedState) => {
        await render(preloadedState as Partial<MailState>);

        expect(getSpotlight()).not.toBeInTheDocument();
        expect(querySessions).not.toHaveBeenCalled();
    });

    it('does not show while a session cannot use post-quantum keys', async () => {
        querySessions.mockReturnValue({ Sessions: [{ PgpV6Capable: true }, { PgpV6Capable: false }] });
        await render();

        expect(getSpotlight()).not.toBeInTheDocument();
    });

    it('does not show while a new message is open', async () => {
        await render({ composers: { composers: { composerID: {} as any }, hasFocusedComposer: false } });

        expect(getSpotlight()).not.toBeInTheDocument();
    });

    it('is marked as seen when closed', async () => {
        await render();

        fireEvent.click(screen.getByRole('button', { name: 'Close' }));

        expect(getSpotlight()).not.toBeInTheDocument();
        expect(markAsSeen).toHaveBeenCalled();
        expect(goToSettings).not.toHaveBeenCalled();
    });

    it('is marked as seen and opens the opt-in in Settings on Enable', async () => {
        await render();

        fireEvent.click(screen.getByRole('button', { name: 'Enable' }));

        expect(getSpotlight()).not.toBeInTheDocument();
        expect(markAsSeen).toHaveBeenCalled();
        expect(goToSettings).toHaveBeenCalled();
    });
});
