import { screen } from '@testing-library/react';

import { getModelState } from '@proton/account/testing/getModelState';
import useAssistantFeatureEnabled from '@proton/components/hooks/assistant/useAssistantFeatureEnabled';
import { renderWithProviders } from '@proton/components/testing/renderWithProviders';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import { AI_ASSISTANT_ACCESS, type UserSettings } from '@proton/shared/lib/interfaces/UserSettings';
import { buildUser } from '@proton/shared/testing/buildUser';
import { MailFeatureFlag } from '@proton/unleash/Flags';
import { useFlag } from '@proton/unleash/useFlag';

import MessagesGeneralSection from './MessagesGeneralSection';

vi.mock('@proton/account-recovery/recovery/useUpdateAccountRecovery', () => ({
    useUpdateAccountRecovery: () => ({ el: null, recoveryEmail: { props: {} } }),
}));
vi.mock('@proton/account-recovery/recovery/email/RecoveryEmail', () => ({ default: () => null }));
vi.mock('@proton/unleash/useFlag');
vi.mock('@proton/components/hooks/assistant/useAssistantFeatureEnabled');
vi.mocked(useAssistantFeatureEnabled).mockReturnValue({ enabled: true, paymentsEnabled: true });

const renderSection = ({ scribeToLumo, user }: { scribeToLumo: boolean; user: UserModel }) => {
    vi.mocked(useFlag).mockImplementation((flag) => flag === MailFeatureFlag.ScribeToLumo && scribeToLumo);
    renderWithProviders(<MessagesGeneralSection />, {
        preloadedState: {
            user: getModelState(user),
            userSettings: getModelState({ AIAssistantFlags: AI_ASSISTANT_ACCESS.SERVER_ONLY } as UserSettings),
        },
    });
};

const queryAssistantLabel = () => screen.queryByText(/writing assistant/i);

describe('MessagesGeneralSection', () => {
    it('hides the writing assistant row from a user without access when ScribeToLumo is on', () => {
        renderSection({ scribeToLumo: true, user: buildUser() });
        expect(queryAssistantLabel()).not.toBeInTheDocument();
    });

    it('shows the writing assistant row to a user with access when ScribeToLumo is on', () => {
        renderSection({ scribeToLumo: true, user: buildUser({ NumLumo: 1 }) });
        expect(queryAssistantLabel()).toBeInTheDocument();
    });

    it('shows the writing assistant row to a user without access when ScribeToLumo is off', () => {
        renderSection({ scribeToLumo: false, user: buildUser() });
        expect(queryAssistantLabel()).toBeInTheDocument();
    });
});
