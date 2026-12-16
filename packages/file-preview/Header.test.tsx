import { fireEvent, render, screen } from '@testing-library/react';

import Header from './Header';

const renderHeader = (props: Partial<Parameters<typeof Header>[0]> = {}) => {
    return render(<Header name="file.pdf" onDownload={vi.fn()} onClose={vi.fn()} {...props} />);
};

describe('Header', () => {
    describe('additional action', () => {
        it('renders the given action just before Download', () => {
            renderHeader({ additionalAction: <button type="button">Extra action</button> });

            const action = screen.getByRole('button', { name: 'Extra action' });
            const download = screen.getByTestId('file-preview:actions:download');

            expect(action.closest('span')?.nextElementSibling).toBe(download);
        });

        it('wraps the action so it hides below the sm width, as Download does', () => {
            renderHeader({ additionalAction: <button type="button">Extra action</button> });

            const wrapper = screen.getByRole('button', { name: 'Extra action' }).parentElement;

            expect(wrapper).toHaveClass('hidden', 'sm:inline-flex');
        });

        it('renders nothing extra when no action is given', () => {
            renderHeader();

            const download = screen.getByTestId('file-preview:actions:download');

            expect(download.previousElementSibling).toBeNull();
        });

        it('the action stays usable while a Download is running', () => {
            const onAction = vi.fn();
            renderHeader({
                downloadFeedback: true,
                onDownload: () => new Promise<void>(() => {}),
                additionalAction: (
                    <button type="button" onClick={onAction}>
                        Extra action
                    </button>
                ),
            });

            const download = screen.getByTestId('file-preview:actions:download');
            fireEvent.click(download);
            expect(download).toBeDisabled();

            const action = screen.getByRole('button', { name: 'Extra action' });
            fireEvent.click(action);

            expect(onAction).toHaveBeenCalledTimes(1);
        });
    });
});
