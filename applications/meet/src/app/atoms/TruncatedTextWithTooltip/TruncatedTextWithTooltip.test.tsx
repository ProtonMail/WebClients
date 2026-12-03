import { act, render, screen } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import userEvent from '@testing-library/user-event';

import { TruncatedTextWithTooltip } from './TruncatedTextWithTooltip';

const LABEL = 'Quarterly planning with the whole product team';
const BOX_WIDTH = 100;

const setTextWidth = (width: number) => {
    vi.spyOn(Range.prototype, 'getClientRects').mockReturnValue([
        DOMRect.fromRect({ width }),
    ] as unknown as DOMRectList);
};

describe('TruncatedTextWithTooltip', () => {
    let user: UserEvent;
    let resize: () => void;

    beforeEach(() => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
        vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
            DOMRect.fromRect({ width: BOX_WIDTH })
        );
        vi.stubGlobal(
            'ResizeObserver',
            class {
                constructor(callback: () => void) {
                    resize = callback;
                }
                observe() {}
                disconnect() {}
            }
        );
    });

    afterEach(() => {
        vi.runOnlyPendingTimers();
        vi.useRealTimers();
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    const hoverLabel = async () => {
        await user.hover(screen.getByText(LABEL));
        act(() => {
            vi.advanceTimersByTime(200);
        });
    };

    it('shows the full label in a tooltip on hover when the label is cut off', async () => {
        setTextWidth(BOX_WIDTH + 50);
        render(<TruncatedTextWithTooltip label={LABEL} />);

        await hoverLabel();

        expect(screen.getByRole('tooltip', { name: LABEL })).toBeInTheDocument();
    });

    it('shows no tooltip on hover when the label fits exactly', async () => {
        setTextWidth(BOX_WIDTH);
        render(<TruncatedTextWithTooltip label={LABEL} />);

        await hoverLabel();

        expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    });

    it('shows the tooltip once a resize cuts the label off', async () => {
        setTextWidth(BOX_WIDTH - 50);
        render(<TruncatedTextWithTooltip label={LABEL} />);

        setTextWidth(BOX_WIDTH + 50);
        act(() => resize());
        await hoverLabel();

        expect(screen.getByRole('tooltip', { name: LABEL })).toBeInTheDocument();
    });

    it('shows the tooltip once the label changes to one that is cut off', async () => {
        setTextWidth(BOX_WIDTH - 50);
        const { rerender } = render(<TruncatedTextWithTooltip label="Planning" />);

        setTextWidth(BOX_WIDTH + 50);
        rerender(<TruncatedTextWithTooltip label={LABEL} />);
        await hoverLabel();

        expect(screen.getByRole('tooltip', { name: LABEL })).toBeInTheDocument();
    });
});
