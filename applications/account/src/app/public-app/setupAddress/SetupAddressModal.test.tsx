import { screen } from '@testing-library/react';

import { getModelState } from '@proton/account/testing/getModelState';
import { renderWithProviders } from '@proton/components/testing/renderWithProviders';
import { APPS } from '@proton/shared/lib/constants';
import { UserType } from '@proton/shared/lib/interfaces/User';
import { buildUser } from '@proton/shared/testing/buildUser';

import SetupAddressModal from './SetupAddressModal';

describe('SetupAddressModal', () => {
    it.each([
        ['a non-private', 0],
        // Would be shown a form whose submission the API refuses
        ['a private', 1],
    ])('tells %s managed external account to ask its administrator for an address', async (_, Private) => {
        const user = buildUser({
            Type: UserType.MANAGED,
            Private,
            Flags: { ...buildUser().Flags, 'no-proton-address': true },
        });

        renderWithProviders(<SetupAddressModal open app={APPS.PROTONMAIL} onClose={vi.fn()} onSuccess={vi.fn()} />, {
            preloadedState: { user: getModelState(user) },
        });

        expect(
            await screen.findByText(/An administrator of your organization can create one for you/)
        ).toBeInTheDocument();
        expect(screen.queryByTestId('text:generate-internal-address')).not.toBeInTheDocument();
    });
});
