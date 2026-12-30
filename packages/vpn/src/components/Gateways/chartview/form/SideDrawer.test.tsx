import { fireEvent, render, screen } from '@testing-library/react';

import { SideDrawer } from './SideDrawer';

const getBackdrop = (dialog: HTMLElement) => {
    const backdrop = dialog.closest('.side-drawer');
    if (!backdrop) {
        throw new Error('Expected the dialog to have a drawer backdrop');
    }
    return backdrop;
};

describe('SideDrawer', () => {
    it('focuses the named gateway drawer and keeps it open through its exit transition', () => {
        const { rerender } = render(
            <SideDrawer open fullHeight size="large">
                <SideDrawer.Header title="Gateway" />
                <SideDrawer.Content>Gateway settings</SideDrawer.Content>
            </SideDrawer>
        );

        const dialog = screen.getByRole('dialog', { name: 'Gateway' });
        const backdrop = getBackdrop(dialog);
        expect(dialog).toHaveFocus();
        expect(backdrop).toHaveClass('side-drawer--right', 'side-drawer--full-height');
        expect(dialog).toHaveClass('modal-two-dialog--large');

        rerender(
            <SideDrawer open={false} fullHeight size="large">
                <SideDrawer.Header title="Gateway" />
                <SideDrawer.Content>Gateway settings</SideDrawer.Content>
            </SideDrawer>
        );
        expect(backdrop).toHaveClass('modal-two--out');
        expect(dialog).toBeInTheDocument();

        fireEvent.animationEnd(backdrop, { animationName: 'anime-modal-two-out' });
        expect(dialog).not.toBeInTheDocument();
    });

    it.each([true, false])('handles backdrop dismissal when closeOnBackdropClick is %s', (closeOnBackdropClick) => {
        const onClose = vi.fn();
        const onBackdropClick = vi.fn();
        render(
            <SideDrawer
                open
                onClose={onClose}
                onBackdropClick={onBackdropClick}
                closeOnBackdropClick={closeOnBackdropClick}
            >
                <SideDrawer.Header title="Gateway" />
            </SideDrawer>
        );

        const backdrop = getBackdrop(screen.getByRole('dialog', { name: 'Gateway' }));
        fireEvent.mouseDown(backdrop);
        fireEvent.mouseUp(backdrop);

        expect(onBackdropClick).toHaveBeenCalledOnce();
        expect(onClose).toHaveBeenCalledTimes(closeOnBackdropClick ? 1 : 0);
    });
});
