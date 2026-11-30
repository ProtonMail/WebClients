import { render, screen } from '@testing-library/react';

import SessionVerificationDetails from './SessionVerificationDetails';

vi.mock('@proton/components/components/time/Time', () => ({
    __esModule: true,
    default: () => <span>time</span>,
}));

const NO_DETAILS_NOTE = /No device or location details are available for this sign-in/;

const request = {
    SessionUID: 'uid-1',
    LocalizedClientName: 'Proton Mail for web',
    ExpiresAt: 2000,
    Time: 1000,
    Details: [],
};

describe('SessionVerificationDetails', () => {
    it('says so when the sign-in has no details to show', () => {
        render(<SessionVerificationDetails request={request} />);

        expect(screen.getByText(NO_DETAILS_NOTE)).toBeInTheDocument();
    });

    it('shows the details without the note when there are some', () => {
        render(
            <SessionVerificationDetails
                request={{ ...request, Details: [{ Icon: 'ip', Title: 'IP', Value: '1.2.3.4' }] }}
            />
        );

        expect(screen.getByText('1.2.3.4')).toBeInTheDocument();
        expect(screen.queryByText(NO_DETAILS_NOTE)).not.toBeInTheDocument();
    });
});
