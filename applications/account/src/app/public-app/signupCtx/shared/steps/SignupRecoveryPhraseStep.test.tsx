import type { ReactNode } from 'react';

import { fireEvent, render, screen } from '@testing-library/react';

import { APPS, BRAND_NAME, DRIVE_APP_NAME } from '@proton/shared/lib/constants';

import { SignupRecoveryPhraseStep } from './SignupRecoveryPhraseStep';

vi.mock('../../containers/recovery/RecoveryStepContent', () => ({
    default: ({ onContinue }: { onContinue: () => void }) => <button onClick={onContinue}>recovery content</button>,
}));

const TestLayout = ({ children }: { children: ReactNode }) => <div data-testid="flow-layout">{children}</div>;

describe('SignupRecoveryPhraseStep', () => {
    it('renders the recovery content inside the layout of the flow', () => {
        render(<SignupRecoveryPhraseStep layout={TestLayout} minHeight="calc(100vh - 9rem)" onContinue={vi.fn()} />);

        expect(screen.getByTestId('flow-layout')).toContainElement(screen.getByText('recovery content'));
    });

    it('calls onContinue from the recovery content', () => {
        const onContinue = vi.fn();
        render(<SignupRecoveryPhraseStep layout={TestLayout} minHeight="calc(100vh - 9rem)" onContinue={onContinue} />);

        fireEvent.click(screen.getByText('recovery content'));

        expect(onContinue).toHaveBeenCalledTimes(1);
    });

    it('gives the content the minimum height of the flow', () => {
        render(<SignupRecoveryPhraseStep layout={TestLayout} minHeight="calc(100vh - 8rem)" onContinue={vi.fn()} />);

        const centred = screen.getByText('recovery content').closest('.min-h-custom') as HTMLElement;
        expect(centred.style.getPropertyValue('--min-h-custom')).toBe('calc(100vh - 8rem)');
    });

    it('shows the logo of the product, or the Proton logo without one', () => {
        const { rerender } = render(
            <SignupRecoveryPhraseStep
                layout={TestLayout}
                app={APPS.PROTONDRIVE}
                minHeight="1rem"
                onContinue={vi.fn()}
            />
        );
        expect(screen.getByRole('img', { name: DRIVE_APP_NAME })).toBeInTheDocument();

        rerender(<SignupRecoveryPhraseStep layout={TestLayout} minHeight="1rem" onContinue={vi.fn()} />);
        expect(screen.getByRole('img', { name: BRAND_NAME })).toBeInTheDocument();
        expect(screen.queryByRole('img', { name: DRIVE_APP_NAME })).not.toBeInTheDocument();
    });
});
