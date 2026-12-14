import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { useUser } from '@proton/account/user/hooks';
import type { UserModel } from '@proton/shared/lib/interfaces/User';

import { useZoomOAuth } from '../zoomIntegration/useZoomOAuth';
import { ProviderAction } from './ThirdPartyComponents';
import { SupportedProviders } from './interface';

vi.mock('@proton/account/user/hooks');
vi.mock('../zoomIntegration/useZoomOAuth');
vi.mock('@proton/components/components/upsell/modals/ZoomUpsellModal', () => ({
    default: () => <div>Zoom upsell</div>,
}));

const mockUseUser = vi.mocked(useUser);
const mockUseZoomOAuth = vi.mocked(useZoomOAuth);

const setup = ({ hasPaidMail, connected }: { hasPaidMail: boolean; connected?: boolean }) => {
    const triggerZoomOAuth = vi.fn();
    mockUseUser.mockReturnValue([{ hasPaidMail } as UserModel, false]);
    mockUseZoomOAuth.mockReturnValue({ triggerZoomOAuth } as unknown as ReturnType<typeof useZoomOAuth>);

    render(<ProviderAction provider={SupportedProviders.zoom} connected={connected} />);

    return { triggerZoomOAuth };
};

describe('ProviderAction for Zoom', () => {
    afterEach(() => {
        vi.clearAllMocks();
    });

    it('shows Connected, and no button, once Zoom is connected', () => {
        setup({ hasPaidMail: false, connected: true });

        expect(screen.getByText('Connected')).toBeInTheDocument();
        expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });

    it('offers the upgrade with the promotion button when the plan does not include Zoom', async () => {
        const { triggerZoomOAuth } = setup({ hasPaidMail: false, connected: false });

        const button = screen.getByRole('button', { name: 'Connect' });
        expect(button).toHaveClass('button-promotion');

        await userEvent.click(button);

        expect(screen.getByText('Zoom upsell')).toBeInTheDocument();
        expect(triggerZoomOAuth).not.toHaveBeenCalled();
    });

    it('connects Zoom directly, with a regular button, for plans that include it', async () => {
        const { triggerZoomOAuth } = setup({ hasPaidMail: true, connected: false });

        const button = screen.getByRole('button', { name: 'Connect' });
        expect(button).not.toHaveClass('button-promotion');

        await userEvent.click(button);

        expect(triggerZoomOAuth).toHaveBeenCalledTimes(1);
        expect(screen.queryByText('Zoom upsell')).not.toBeInTheDocument();
    });
});
