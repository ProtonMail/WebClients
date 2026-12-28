import { render, screen } from '@testing-library/react';

import { PersonalMeetingRowUpsell } from './PersonalMeetingRowUpsell';

vi.mock('@proton/meet/store/hooks', () => ({
    useMeetDispatch: () => vi.fn(),
}));

describe('PersonalMeetingRowUpsell', () => {
    it('names the disabled generate link and copy link buttons', () => {
        render(<PersonalMeetingRowUpsell />);

        expect(screen.getByRole('button', { name: 'Generate a new meeting link' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Copy link' })).toBeDisabled();
    });
});
