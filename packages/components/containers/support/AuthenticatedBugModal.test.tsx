import { render } from '@testing-library/react';

import { useAddresses } from '@proton/account/addresses/hooks';
import { useUser } from '@proton/account/user/hooks';
import { useUserSettings } from '@proton/account/userSettings/hooks';

import AuthenticatedBugModal from './AuthenticatedBugModal';
import BugModal from './BugModal';

vi.mock('@proton/account/addresses/hooks');
vi.mock('@proton/account/user/hooks');
vi.mock('@proton/account/userSettings/hooks');
vi.mock('./BugModal', () => ({ default: vi.fn(() => null) }));

describe('AuthenticatedBugModal', () => {
    it.each([false, true])('passes isPaid %s from the user to BugModal', (isPaid) => {
        vi.mocked(useUser).mockReturnValue([{ Name: 'user', Email: 'user@example.com', isPaid }] as any);
        vi.mocked(useUserSettings).mockReturnValue([undefined] as any);
        vi.mocked(useAddresses).mockReturnValue([[]] as any);

        render(<AuthenticatedBugModal open onClose={vi.fn()} onExit={vi.fn()} />);

        expect(vi.mocked(BugModal).mock.lastCall?.[0]).toHaveProperty('isPaidUser', isPaid);
    });
});
