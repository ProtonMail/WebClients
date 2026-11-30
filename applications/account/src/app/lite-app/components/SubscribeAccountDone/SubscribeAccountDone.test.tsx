import { fireEvent, render, screen } from '@testing-library/react';

import { SubscribeType } from '../../types/SubscribeType';
import SubscribeAccountDone from './SubscribeAccountDone';

const mockReplaceUrl = vi.fn();
vi.mock('@proton/shared/lib/helpers/browser', () => ({ replaceUrl: (url: string) => mockReplaceUrl(url) }));

describe('SubscribeAccountDone', () => {
    it('continues to the sign-in that waits for the upgrade', () => {
        render(<SubscribeAccountDone type={SubscribeType.Subscribed} continueUrl="/?u=3" />);

        fireEvent.click(screen.getByRole('button', { name: 'Continue signing in' }));
        expect(mockReplaceUrl).toHaveBeenCalledWith('/?u=3');
    });

    it.each([
        { name: 'nothing to continue to', type: SubscribeType.Subscribed, continueUrl: undefined },
        { name: 'a closed upgrade', type: SubscribeType.Closed, continueUrl: '/?u=3' },
    ])('asks to close the window for $name', ({ type, continueUrl }) => {
        render(<SubscribeAccountDone type={type} continueUrl={continueUrl} />);

        expect(screen.queryByRole('button')).toBeNull();
        expect(screen.getByText('You can now close this window.')).toBeInTheDocument();
    });
});
