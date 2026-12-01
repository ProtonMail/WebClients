import { render, screen } from '@testing-library/react';
import type { Mock } from 'vitest';

import { useFlag } from '@proton/unleash/useFlag';

import { DebugViewLoader } from './DebugViewLoader';

const { loadDebugView } = vi.hoisted(() => ({ loadDebugView: vi.fn() }));

vi.mock('@proton/unleash/useFlag');
vi.mock('./DebugView', () => {
    loadDebugView();
    return { default: () => <div data-testid="debug-view" /> };
});

describe('DebugViewLoader', () => {
    beforeEach(() => {
        loadDebugView.mockClear();
    });

    it('renders nothing and does not load the debug panel when the flag is off', async () => {
        (useFlag as Mock).mockReturnValue(false);

        const { container } = render(<DebugViewLoader />);

        await Promise.resolve();
        expect(container).toBeEmptyDOMElement();
        expect(loadDebugView).not.toHaveBeenCalled();
        expect(useFlag).toHaveBeenCalledWith('LumoDebugPanel');
    });

    it('loads and renders the debug panel when the flag is on', async () => {
        (useFlag as Mock).mockReturnValue(true);

        render(<DebugViewLoader />);

        expect(await screen.findByTestId('debug-view')).toBeInTheDocument();
        expect(loadDebugView).toHaveBeenCalledTimes(1);
    });
});
