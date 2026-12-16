import { fireEvent, render, screen } from '@testing-library/react';

import { InstructionsStage } from './InstructionsStage';

describe('AI Paper Trail export instructions', () => {
    it('keeps the shared email instructions when showing the Claude manifest notice', () => {
        render(<InstructionsStage onBack={vi.fn()} onContinue={vi.fn()} />);
        const sharedNote = /You’ll receive your data export as a download link to your email/;
        const manifestNote = /If Claude gives you a manifest JSON file/;

        expect(screen.getByText(sharedNote)).toBeVisible();
        expect(screen.queryByText(manifestNote)).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Claude Anthropic' }));

        expect(screen.getByText(sharedNote)).toBeVisible();
        expect(screen.getByText(manifestNote)).toBeVisible();
        expect(screen.getAllByRole('listitem')).toHaveLength(5);
    });
});
