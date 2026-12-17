import { screen } from '@testing-library/react';
import { useFlag as useUnleashFlag } from '@unleash/proxy-client-react';

import { getModelState } from '@proton/account/testing/getModelState';
import useAssistantFeatureEnabled from '@proton/components/hooks/assistant/useAssistantFeatureEnabled';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import { buildUser } from '@proton/shared/testing/buildUser';
import { MailFeatureFlag } from '@proton/unleash/Flags';

import { clearAll } from '../../helpers/tests/helper';
import { mailTestRender } from '../../helpers/tests/render';
import MailQuickSettings from './MailQuickSettings';

vi.mock('@proton/components/hooks/assistant/useAssistantFeatureEnabled');
vi.mocked(useAssistantFeatureEnabled).mockReturnValue({ enabled: true, paymentsEnabled: true });

const renderQuickSettings = async ({ scribeToLumo, user }: { scribeToLumo: boolean; user: UserModel }) => {
    vi.mocked(useUnleashFlag).mockImplementation((name) => {
        return name === MailFeatureFlag.ScribeToLumo && scribeToLumo;
    });
    await mailTestRender(<MailQuickSettings />, { preloadedState: { user: getModelState(user) } });
};

const queryAssistantSectionLabel = () => {
    return screen.queryByText(/writing assistant$/i);
};

describe('MailQuickSettings writing assistant section', () => {
    beforeEach(() => {
        clearAll();
    });

    afterEach(() => {
        vi.mocked(useUnleashFlag).mockReset();
    });

    it('is hidden from a user without access when ScribeToLumo is on', async () => {
        await renderQuickSettings({ scribeToLumo: true, user: buildUser() });
        expect(queryAssistantSectionLabel()).not.toBeInTheDocument();
    });

    it('is shown to a user with access when ScribeToLumo is on', async () => {
        await renderQuickSettings({ scribeToLumo: true, user: buildUser({ NumLumo: 1 }) });
        expect(queryAssistantSectionLabel()).toBeInTheDocument();
    });

    it('is shown to a user without access when ScribeToLumo is off', async () => {
        await renderQuickSettings({ scribeToLumo: false, user: buildUser() });
        expect(queryAssistantSectionLabel()).toBeInTheDocument();
    });
});
