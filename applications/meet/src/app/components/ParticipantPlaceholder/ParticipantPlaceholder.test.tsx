import { render, screen } from '@testing-library/react';

import { ParticipantPlaceholder } from './ParticipantPlaceholder';

describe('ParticipantPlaceholder', () => {
    const participantName = 'John Doe';
    const backgroundColor = 'meet-background-1';
    const profileColor = 'profile-background-1';

    it('renders participant initials when participant name is available', () => {
        render(
            <ParticipantPlaceholder
                participantName={participantName}
                backgroundColor={backgroundColor}
                profileColor={profileColor}
            />
        );

        expect(screen.getByText('JD')).toBeInTheDocument();
        expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    });

    it('applies correct styling for regular view', () => {
        render(
            <ParticipantPlaceholder
                participantName={participantName}
                backgroundColor={backgroundColor}
                profileColor={profileColor}
            />
        );

        const initialsContainer = screen.getByText('JD').closest('div');
        expect(initialsContainer).toHaveClass('text-3xl');
        expect(initialsContainer?.style.getPropertyValue('--w-custom')).toBe('5rem');
        expect(initialsContainer?.style.getPropertyValue('--h-custom')).toBe('5rem');
    });

    it('applies correct styling for small view', () => {
        render(
            <ParticipantPlaceholder
                participantName={participantName}
                backgroundColor={backgroundColor}
                profileColor={profileColor}
                viewSize="small"
            />
        );

        const initialsContainer = screen.getByText('JD').closest('div');
        expect(initialsContainer).toHaveClass('text-lg');
        expect(initialsContainer?.style.getPropertyValue('--w-custom')).toBe('2.5rem');
        expect(initialsContainer?.style.getPropertyValue('--h-custom')).toBe('2.5rem');
    });

    it('applies correct styling for extra small view', () => {
        render(
            <ParticipantPlaceholder
                participantName={participantName}
                backgroundColor={backgroundColor}
                profileColor={profileColor}
                viewSize="xsmall"
            />
        );

        const initialsContainer = screen.getByText('JD').closest('div');
        expect(initialsContainer).toHaveClass('text-rg');
        expect(initialsContainer?.style.getPropertyValue('--w-custom')).toBe('2.5rem');
        expect(initialsContainer?.style.getPropertyValue('--h-custom')).toBe('2.5rem');
    });

    it('renders with correct placeholder container classes', () => {
        render(
            <ParticipantPlaceholder
                participantName={participantName}
                backgroundColor={backgroundColor}
                profileColor={profileColor}
            />
        );

        const initialsContainer = screen.getByText('JD');

        const container = initialsContainer.closest('.participant-placeholder');

        expect(initialsContainer).toHaveClass('profile-background-1');
        expect(container).toHaveClass('meet-background-1');
    });

    it('shows the status label next to the initials', () => {
        render(<ParticipantPlaceholder participantName={participantName} statusLabel="Reconnecting…" />);

        expect(screen.getByText('JD')).toBeInTheDocument();
        const label = screen.getByText('Reconnecting…');
        expect(label).toBeVisible();
        expect(label).not.toHaveClass('sr-only');
    });

    it.each(['xsmall', 'pictureInPicture'] as const)(
        'keeps the status label for screen readers only in the %s view',
        (viewSize) => {
            render(
                <ParticipantPlaceholder
                    participantName={participantName}
                    statusLabel="Reconnecting…"
                    viewSize={viewSize}
                />
            );

            expect(screen.getByText('Reconnecting…')).toHaveClass('sr-only');
        }
    );

    it('shows no status label when none is given', () => {
        const { container } = render(<ParticipantPlaceholder participantName={participantName} />);

        expect(container.textContent).toBe('JD');
    });
});
