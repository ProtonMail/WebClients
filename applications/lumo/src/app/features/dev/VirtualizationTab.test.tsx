import { act, render, screen, within } from '@testing-library/react';

import { VirtualizationTab } from './VirtualizationTab';

/** Give the diagnostics real row elements with deterministic viewport geometry. */
function renderTranscript() {
    const transcript = document.createElement('div');
    transcript.className = 'lumo-message-chain';
    transcript.dataset.renderingMode = 'virtual';
    Object.defineProperty(transcript, 'clientHeight', { value: 100 });

    const column = document.createElement('div');
    column.className = 'lumo-message-chain__virtual-list';
    Object.defineProperty(column, 'clientWidth', { value: 700, configurable: true });
    transcript.append(column);

    for (const [index, top] of [20, 400, 650, 950].entries()) {
        const row = document.createElement('div');
        if (index < 2) row.dataset.index = String(index);
        else row.className = 'lumo-message-chain__gap';
        if (index < 3) row.dataset.measuredAtWidth = '700';
        vi.spyOn(row, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, top, 700, 40));
        column.append(row);
    }

    document.body.append(transcript);
    return { transcript, column };
}

describe('VirtualizationTab', () => {
    let transcript: HTMLElement | undefined;

    beforeEach(() => vi.useFakeTimers());

    afterEach(() => {
        transcript?.remove();
        transcript = undefined;
        vi.useRealTimers();
    });

    it('labels each distance band and shows mounted and cached totals once', () => {
        ({ transcript } = renderTranscript());
        render(<VirtualizationTab />);

        const map = screen.getByRole('list', { name: 'Message rows' });
        expect(within(map).getByLabelText('Row 1 · Visible · Cached height · Mounted')).toHaveTextContent('M');
        expect(within(map).getByLabelText('Row 2 · Nearby · Cached height · Mounted')).toHaveTextContent('M');
        expect(within(map).getByLabelText('Row 3 · Peripheral · Cached height')).toBeEmptyDOMElement();
        expect(within(map).getByLabelText('Row 4 · Outermost')).toBeEmptyDOMElement();
        expect(screen.getByText('Mounted: 2 · Layout cached: 3')).toBeInTheDocument();
    });

    it('drops cached-height markers and totals when the transcript width changes', () => {
        const fixture = renderTranscript();
        transcript = fixture.transcript;
        render(<VirtualizationTab />);
        expect(screen.getByText('Mounted: 2 · Layout cached: 3')).toBeInTheDocument();

        Object.defineProperty(fixture.column, 'clientWidth', { value: 650 });
        act(() => vi.advanceTimersByTime(250));

        expect(screen.getByText('Mounted: 2 · Layout cached: 0')).toBeInTheDocument();
        expect(screen.getByLabelText('Row 1 · Visible · Mounted')).toHaveTextContent('M');
    });

    it('shows a scroll skeleton without marking its message as mounted', () => {
        const fixture = renderTranscript();
        transcript = fixture.transcript;
        const row = fixture.column.querySelector<HTMLElement>('[data-index="1"]')!;
        row.setAttribute('data-scroll-placeholder', '');
        render(<VirtualizationTab />);

        expect(screen.getByText('Skeletons: 1')).toBeInTheDocument();
        expect(screen.getByText('Mounted: 1 · Layout cached: 3')).toBeInTheDocument();
        expect(screen.getByLabelText('Row 2 · Nearby · Cached height')).toBeEmptyDOMElement();
    });

    it('uses the actual column width when larger text makes it wider than 720 pixels', () => {
        const fixture = renderTranscript();
        transcript = fixture.transcript;
        Object.defineProperty(fixture.column, 'clientWidth', { value: 810 });
        for (const row of fixture.column.querySelectorAll<HTMLElement>('[data-measured-at-width]')) {
            row.dataset.measuredAtWidth = '810';
        }
        render(<VirtualizationTab />);

        expect(screen.getByText('Mounted: 2 · Layout cached: 3')).toBeInTheDocument();
    });
});
