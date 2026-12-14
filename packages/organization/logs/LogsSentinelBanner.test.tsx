import { MemoryRouter } from 'react-router-dom';

import { fireEvent, render, screen } from '@testing-library/react';

import { useSelector } from '@proton/redux-shared-store/sharedProvider';
import { APPS } from '@proton/shared/lib/constants';

import { useSentinelUpgrade } from '../sentinel/useSentinelUpgrade';
import LogsSentinelBanner from './LogsSentinelBanner';

vi.mock('@proton/redux-shared-store/sharedProvider');
vi.mock('../sentinel/useSentinelUpgrade', () => ({ useSentinelUpgrade: vi.fn() }));

const mockUseSelector = vi.mocked(useSelector);
const mockUseSentinelUpgrade = vi.mocked(useSentinelUpgrade);

const bannerText = 'Activate Proton Sentinel to start tracking locations, internet provider, and suspicious activity.';

const setup = ({
    checked = false,
    eligible = false,
    canUpgrade = true,
    sentinelPath,
}: {
    checked?: boolean;
    eligible?: boolean;
    canUpgrade?: boolean;
    sentinelPath?: string;
} = {}) => {
    mockUseSelector.mockReturnValue({ checked, eligible });
    const upgrade = vi.fn();
    mockUseSentinelUpgrade.mockReturnValue({ canUpgrade, upgrade, loading: false });

    render(
        <MemoryRouter>
            <LogsSentinelBanner app={APPS.PROTONACCOUNT} sentinelPath={sentinelPath} />
        </MemoryRouter>
    );

    return { upgrade };
};

describe('LogsSentinelBanner', () => {
    afterEach(() => {
        vi.clearAllMocks();
    });

    it('invites plans without Sentinel to upgrade', () => {
        const { upgrade } = setup({ sentinelPath: '/mail/security/sentinel' });

        expect(screen.getByText(bannerText)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Activate Proton Sentinel' }));
        expect(upgrade).toHaveBeenCalledTimes(1);
    });

    it('keeps the explanation without a button for members who cannot change the plan', () => {
        setup({ canUpgrade: false });

        expect(screen.getByText(bannerText)).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Activate Proton Sentinel' })).not.toBeInTheDocument();
    });

    it('links plans that include Sentinel to its page while it is off', () => {
        const { upgrade } = setup({ eligible: true, sentinelPath: '/mail/security/sentinel' });

        expect(screen.getByRole('link', { name: 'Activate Proton Sentinel' })).toHaveAttribute(
            'href',
            '/mail/security/sentinel'
        );
        expect(upgrade).not.toHaveBeenCalled();
    });

    it('is hidden once Sentinel is on, including when the organization turned it on', () => {
        setup({ checked: true, eligible: true, sentinelPath: '/mail/security/sentinel' });

        expect(screen.queryByText(bannerText)).not.toBeInTheDocument();
    });

    it('is hidden for plans that include Sentinel when there is no Sentinel page to link to', () => {
        setup({ eligible: true });

        expect(screen.queryByText(bannerText)).not.toBeInTheDocument();
    });
});
