import { act, fireEvent, screen } from '@testing-library/react';

import { renderWithProviders } from '../../../containers/contacts/tests/vitest/render';
import B2BOnboardingModal from './B2BOnboardingModal';

let mockOrganization: [Record<string, unknown> | undefined, boolean] = [undefined, false];
let mockProtonSubdomain = { isAvailable: true, canClaim: true, loading: false };

const organizationWithKey = { RequiresKey: 1, HasKeys: 1, UsedDomains: 0, MaxDomains: 3 };
const organizationWithoutKey = { RequiresKey: 1, HasKeys: 0, UsedDomains: 0, MaxDomains: 3 };

vi.mock('@proton/account/organization/hooks', () => ({ useOrganization: () => mockOrganization }));
vi.mock('@proton/account/welcomeFlags', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useWelcomeFlags: () => ({ welcomeFlags: { isDone: true }, setDone: vi.fn() }),
}));
vi.mock('@proton/app-context/useApi', () => ({ useApi: () => vi.fn() }));
vi.mock('@proton/app-context/useConfig', () => ({ useConfig: () => ({ APP_NAME: 'proton-mail' }) }));
vi.mock('@proton/payments-hooks/ui/hooks/useTrialInfo', () => ({
    useTrialInfo: () => ({ hasAtLeastOneB2BTrial: false }),
}));
vi.mock('@proton/unleash/useFlag', () => ({ useFlag: () => true }));
vi.mock('@proton/shared/lib/helpers/metrics', () => ({ sendTelemetryReport: vi.fn() }));
vi.mock('../../../containers/organization/protonSubdomain/useCanClaimProtonSubdomain', () => ({
    default: () => mockProtonSubdomain,
}));

vi.mock('./steps/OnboardingTrialStep', () => ({ default: () => <div>TRIAL_STEP</div> }));
vi.mock('./steps/OnboardingSetupOrgStep', () => ({
    default: ({ onNextStep }: { onNextStep: () => void }) => (
        <button type="button" onClick={onNextStep}>
            FINISH_ORG_SETUP
        </button>
    ),
}));
vi.mock('./steps/OnboardingDomainChoiceStep', () => ({ default: () => <div>DOMAIN_CHOICE_STEP</div> }));
vi.mock('./steps/OnboardingCreateSubdomainStep', () => ({ default: () => <div>CREATE_SUBDOMAIN_STEP</div> }));
vi.mock('./steps/OnboardingDiscoverFeaturesStep', () => ({ default: () => <div>FEATURES_STEP</div> }));

const render = () => renderWithProviders(<B2BOnboardingModal open source="onboarding" />);

describe('B2BOnboardingModal domain question', () => {
    beforeEach(() => {
        mockOrganization = [organizationWithKey, false];
        mockProtonSubdomain = { isAvailable: true, canClaim: true, loading: false };
    });

    describe('when the organization is already set up', () => {
        it('asks about a domain when the organization can claim a subdomain', async () => {
            render();

            expect(await screen.findByText('DOMAIN_CHOICE_STEP')).toBeInTheDocument();
            expect(screen.queryByText('FEATURES_STEP')).not.toBeInTheDocument();
        });

        it('goes straight to the features when the organization cannot claim a subdomain', async () => {
            mockProtonSubdomain = { ...mockProtonSubdomain, isAvailable: false, canClaim: false };
            render();

            expect(await screen.findByText('FEATURES_STEP')).toBeInTheDocument();
            expect(screen.queryByText('DOMAIN_CHOICE_STEP')).not.toBeInTheDocument();
        });

        it('does not ask about a first domain when the organization already has one', async () => {
            mockOrganization = [{ ...organizationWithKey, UsedDomains: 1 }, false];
            render();

            expect(await screen.findByText('FEATURES_STEP')).toBeInTheDocument();
            expect(screen.queryByText('DOMAIN_CHOICE_STEP')).not.toBeInTheDocument();
        });

        it('waits for the answer instead of treating "still loading" as "not eligible"', async () => {
            mockProtonSubdomain = { ...mockProtonSubdomain, canClaim: false, loading: true };
            const { rerender } = render();

            // Neither step is shown while the eligibility is not known yet.
            await act(async () => {
                await new Promise((resolve) => setTimeout(resolve, 50));
            });
            expect(screen.queryByText('FEATURES_STEP')).not.toBeInTheDocument();
            expect(screen.queryByText('DOMAIN_CHOICE_STEP')).not.toBeInTheDocument();

            mockProtonSubdomain = { ...mockProtonSubdomain, canClaim: true, loading: false };
            rerender(<B2BOnboardingModal open source="onboarding" />);

            expect(await screen.findByText('DOMAIN_CHOICE_STEP')).toBeInTheDocument();
        });
    });

    describe('when the organization still has to be set up', () => {
        beforeEach(() => {
            mockOrganization = [organizationWithoutKey, false];
        });

        it('sets the organization up first and then asks about a domain', async () => {
            render();

            fireEvent.click(await screen.findByText('FINISH_ORG_SETUP'));

            expect(await screen.findByText('DOMAIN_CHOICE_STEP')).toBeInTheDocument();
        });

        it('goes to the features after the setup when the organization cannot claim a subdomain', async () => {
            mockProtonSubdomain = { ...mockProtonSubdomain, isAvailable: false, canClaim: false };
            render();

            fireEvent.click(await screen.findByText('FINISH_ORG_SETUP'));

            expect(await screen.findByText('FEATURES_STEP')).toBeInTheDocument();
        });
    });
});
