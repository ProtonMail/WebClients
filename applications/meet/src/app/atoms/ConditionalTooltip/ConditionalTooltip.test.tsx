import { act, render, screen } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import userEvent from '@testing-library/user-event';

import { ConditionalTooltip } from './ConditionalTooltip';

describe('ConditionalTooltip', () => {
    let user: UserEvent;

    beforeEach(() => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
    });

    afterEach(() => {
        vi.runOnlyPendingTimers();
        vi.useRealTimers();
    });

    it('renders only its child, without a tooltip on hover, when it has no title', async () => {
        render(
            <ConditionalTooltip>
                <button type="button">Mute</button>
            </ConditionalTooltip>
        );

        await user.hover(screen.getByRole('button', { name: 'Mute' }));
        act(() => {
            vi.advanceTimersByTime(1000);
        });

        expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    });

    it('shows its title in a tooltip once its open delay passes after the child is hovered', async () => {
        render(
            <ConditionalTooltip title="Turn off microphone">
                <button type="button">Mute</button>
            </ConditionalTooltip>
        );

        await user.hover(screen.getByRole('button', { name: 'Mute' }));

        expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();

        act(() => {
            vi.advanceTimersByTime(200);
        });

        expect(screen.getByRole('tooltip', { name: 'Turn off microphone' })).toBeInTheDocument();
    });

    it('shows its title in a tooltip when a disabled child is hovered', async () => {
        render(
            <ConditionalTooltip title="Only the host can mute">
                <button type="button" disabled>
                    Mute
                </button>
            </ConditionalTooltip>
        );

        await user.hover(screen.getByRole('button', { name: 'Mute' }));
        act(() => {
            vi.advanceTimersByTime(200);
        });

        expect(screen.getByRole('tooltip', { name: 'Only the host can mute' })).toBeInTheDocument();
    });
});
