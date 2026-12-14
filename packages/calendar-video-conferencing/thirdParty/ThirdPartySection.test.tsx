import { render, screen } from '@testing-library/react';

import { OAUTH_PROVIDER } from '@proton/activation/src/interface';
import { useOAuthToken } from '@proton/activation/src/logic/oauthToken/hooks';

import { ThirdPartySection } from './ThirdPartySection';

vi.mock('@proton/activation/src/logic/oauthToken/hooks');
// The button's own states (Connected, upsell, connect) are tested with ProviderAction; here it reports what it got
vi.mock('./ThirdPartyComponents', () => ({
    ProviderAction: ({ connected }: { connected?: boolean }) => (
        <div>{connected ? 'Zoom action: connected' : 'Zoom action: not connected'}</div>
    ),
}));

const mockUseOAuthToken = vi.mocked(useOAuthToken);

const setup = ({ providers = [], loading = false }: { providers?: OAUTH_PROVIDER[]; loading?: boolean } = {}) => {
    const tokens = providers.map((Provider) => ({ Provider }));
    mockUseOAuthToken.mockReturnValue([tokens, loading] as unknown as ReturnType<typeof useOAuthToken>);

    render(<ThirdPartySection />);
};

describe('ThirdPartySection', () => {
    afterEach(() => {
        vi.clearAllMocks();
    });

    it('shows the section heading and the Zoom row', () => {
        setup();

        expect(screen.getByText('Third-party apps and services')).toBeInTheDocument();
        expect(screen.getByText('Connect your Proton Account to another service.')).toBeInTheDocument();
        expect(screen.getByText('Zoom')).toBeInTheDocument();
        expect(screen.getByText('Add video conferencing links to Proton Calendar events')).toBeInTheDocument();
    });

    it('shows no action until the connections are loaded, so a connected user never sees Connect', () => {
        setup({ providers: [OAUTH_PROVIDER.ZOOM], loading: true });

        expect(screen.queryByText(/Zoom action/)).not.toBeInTheDocument();
    });

    it('reports Zoom as connected when there is a Zoom connection', () => {
        setup({ providers: [OAUTH_PROVIDER.ZOOM] });

        expect(screen.getByText('Zoom action: connected')).toBeInTheDocument();
    });

    it.each([
        ['there are no connections', []],
        ['only other services are connected', [OAUTH_PROVIDER.GOOGLE]],
    ])('reports Zoom as not connected when %s', (_case, providers) => {
        setup({ providers });

        expect(screen.getByText('Zoom action: not connected')).toBeInTheDocument();
    });
});
