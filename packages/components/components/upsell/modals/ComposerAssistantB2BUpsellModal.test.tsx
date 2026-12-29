import { render, screen } from '@testing-library/react';
import type { Mock } from 'vitest';

import type { ModalStateProps } from '@proton/atoms/Modal/useModalState';
import { MailFeatureFlag } from '@proton/unleash/Flags';
import { useFlag } from '@proton/unleash/useFlag';

import type { AssistantSubscriptionStatus } from '../../../hooks/assistant/useAssistantSubscriptionStatus';
import useAssistantSubscriptionStatus from '../../../hooks/assistant/useAssistantSubscriptionStatus';
import ComposerAssistantB2BUpsellModal from './ComposerAssistantB2BUpsellModal';

vi.mock('../UpsellModal/UpsellModal', () => ({
    __esModule: true,
    default: ({
        title,
        description,
        hideUpgradeButton,
    }: {
        title: string;
        description: React.ReactNode;
        hideUpgradeButton?: boolean;
    }) => (
        <>
            <h1>{title}</h1>
            <div>{description}</div>
            {!hideUpgradeButton && <button type="button">Get Lumo</button>}
        </>
    ),
}));
vi.mock('../UpsellFeatureList', () => ({ __esModule: true, default: () => null }));
vi.mock('../../../hooks/assistant/useAssistantSubscriptionStatus');
vi.mock('@proton/unleash/useFlag');

const mockUseAssistantSubscriptionStatus = useAssistantSubscriptionStatus as Mock;
const mockUseFlag = useFlag as Mock;

const renderModal = ({
    scribeToLumo,
    trialStatus,
    isOrgUser,
}: {
    scribeToLumo: boolean;
    trialStatus: AssistantSubscriptionStatus['trialStatus'];
    isOrgUser?: boolean;
}) => {
    mockUseFlag.mockImplementation((name: string) => name === MailFeatureFlag.ScribeToLumo && scribeToLumo);
    mockUseAssistantSubscriptionStatus.mockReturnValue({
        canUseAssistant: false,
        trialEndDate: null,
        trialStatus,
        start: vi.fn(),
    });
    render(<ComposerAssistantB2BUpsellModal modalProps={{} as ModalStateProps} isOrgUser={isOrgUser} />);
};

const getTitle = () => screen.getByRole('heading').textContent;
const queryUpgradeButton = () => screen.queryByRole('button', { name: 'Get Lumo' });

describe('ComposerAssistantB2BUpsellModal', () => {
    describe('ScribeToLumo on', () => {
        it('tells a user whose trial ended that it ended', () => {
            renderModal({ scribeToLumo: true, trialStatus: 'trial-ended' });
            expect(getTitle()).toBe('Your free trial has ended');
        });

        it('does not mention a trial to a user who never had one', () => {
            renderModal({ scribeToLumo: true, trialStatus: 'no-trial' });
            expect(getTitle()).toBe('Craft better emails with Lumo');
        });

        it('sends an admin with no trial to their subscription', () => {
            renderModal({ scribeToLumo: true, trialStatus: 'no-trial' });
            expect(screen.getByText(/add it to your subscription/)).toBeInTheDocument();
        });

        it.each(['no-trial', 'trial-ended'] as const)(
            'sends an org user (%s) to their admin, with the request in bold',
            (trialStatus) => {
                renderModal({ scribeToLumo: true, trialStatus, isOrgUser: true });
                expect(screen.getByText('request access from your admin').tagName).toBe('B');
            }
        );

        it('shows an org user no upgrade button', () => {
            renderModal({ scribeToLumo: true, trialStatus: 'no-trial', isOrgUser: true });
            expect(queryUpgradeButton()).not.toBeInTheDocument();
        });

        it('shows an admin the upgrade button', () => {
            renderModal({ scribeToLumo: true, trialStatus: 'no-trial' });
            expect(queryUpgradeButton()).toBeInTheDocument();
        });
    });

    describe('ScribeToLumo off', () => {
        it('tells every user their trial ended', () => {
            renderModal({ scribeToLumo: false, trialStatus: 'no-trial' });
            expect(getTitle()).toBe('Your free trial has ended');
        });

        it('shows an org user the upgrade button', () => {
            renderModal({ scribeToLumo: false, trialStatus: 'no-trial', isOrgUser: true });
            expect(queryUpgradeButton()).toBeInTheDocument();
        });
    });
});
