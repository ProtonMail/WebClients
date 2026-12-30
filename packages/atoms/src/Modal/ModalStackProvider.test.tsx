import { useState } from 'react';

import { fireEvent, render, screen, within } from '@testing-library/react';

import { Button } from '../Button/Button';
import { Modal } from './Modal';
import { ModalBackdrop } from './ModalBackdrop';
import { ModalStackProvider } from './ModalStackProvider';
import { ModalPositionsProvider } from './modalPositions';

const Stack = () => {
    const [firstOpen, setFirstOpen] = useState(false);
    const [secondOpen, setSecondOpen] = useState(false);

    return (
        <ModalStackProvider>
            <Button onClick={() => setFirstOpen(true)}>Open first dialog</Button>
            <Modal open={firstOpen} rootClassName="first-modal" onClose={() => setFirstOpen(false)}>
                <Button onClick={() => setSecondOpen(true)}>Open second dialog</Button>
            </Modal>
            <Modal
                open={secondOpen}
                rootClassName="second-modal"
                onClose={() => setSecondOpen(false)}
                enableCloseWhenClickOutside
            >
                <p>Second dialog content</p>
            </Modal>
        </ModalStackProvider>
    );
};

const getBackdrop = () => document.body.querySelector('.modal-two-backdrop')!;
const finishExit = (rootClassName: string) => {
    const modal = document.body.querySelector(`.${rootClassName}.modal-two--out`)!;
    fireEvent.animationEnd(modal, { animationName: 'anime-modal-two-out' });
};

it('keeps one backdrop until the last dialog finishes exiting and restores focus to each trigger', () => {
    render(<Stack />);

    const backdrop = getBackdrop();
    expect(backdrop).toHaveClass('hidden');

    const firstTrigger = screen.getByRole('button', { name: 'Open first dialog' });
    firstTrigger.focus();
    fireEvent.click(firstTrigger);
    expect(backdrop).toHaveClass('modal-two-backdrop--in');
    fireEvent.animationStart(backdrop, { animationName: 'anime-modal-two-backdrop-in' });
    const firstDialog = screen.getByRole('dialog');
    expect(firstDialog).toHaveFocus();

    const secondTrigger = within(firstDialog).getByRole('button', { name: 'Open second dialog' });
    secondTrigger.focus();
    fireEvent.click(secondTrigger);

    const secondDialog = screen.getByText('Second dialog content').closest('[role="dialog"], dialog')!;
    expect(secondDialog).toHaveFocus();
    expect(firstDialog.parentElement).toHaveClass('modal-two--is-behind-backdrop');
    expect(document.body.querySelectorAll('.modal-two-backdrop')).toHaveLength(1);
    expect(getBackdrop()).toBe(backdrop);

    fireEvent.keyDown(secondDialog, { key: 'Escape' });
    expect(firstDialog.parentElement).toHaveClass('modal-two--is-behind-backdrop');
    finishExit('second-modal');
    expect(firstDialog.parentElement).not.toHaveClass('modal-two--is-behind-backdrop');
    expect(secondTrigger).toHaveFocus();
    expect(backdrop).toHaveClass('modal-two-backdrop--in');

    fireEvent.keyDown(secondTrigger, { key: 'Escape' });
    expect(backdrop).toHaveClass('modal-two-backdrop--in');
    finishExit('first-modal');
    expect(firstTrigger).toHaveFocus();
    expect(backdrop).toHaveClass('modal-two-backdrop--out');
    expect(backdrop).not.toHaveClass('hidden');
    fireEvent.animationEnd(backdrop, { animationName: 'anime-modal-two-backdrop-out' });
    expect(backdrop).toHaveClass('hidden');
});

it('reuses the host stack and backdrop when nested', () => {
    render(
        <ModalPositionsProvider>
            <ModalBackdrop />
            <Modal open rootClassName="host-modal" />
            <Stack />
        </ModalPositionsProvider>
    );

    const hostDialog = screen.getByRole('dialog');
    const hostBackdrop = getBackdrop();
    expect(hostDialog.parentElement).not.toHaveClass('modal-two--is-behind-backdrop');

    fireEvent.click(screen.getByRole('button', { name: 'Open first dialog' }));

    expect(hostDialog.parentElement).toHaveClass('modal-two--is-behind-backdrop');
    const nestedTrigger = screen.getByRole('button', { name: 'Open second dialog' });
    expect(nestedTrigger.closest('.first-modal')).not.toHaveClass('modal-two--is-behind-backdrop');
    expect(document.body.querySelectorAll('.modal-two-backdrop')).toHaveLength(1);
    expect(getBackdrop()).toBe(hostBackdrop);

    fireEvent.keyDown(nestedTrigger, { key: 'Escape' });
    finishExit('first-modal');

    expect(hostDialog.parentElement).not.toHaveClass('modal-two--is-behind-backdrop');
    expect(hostBackdrop).toHaveClass('modal-two-backdrop--in');
});

it('lets the top dialog handle an outside click without closing the previous dialog', () => {
    render(<Stack />);

    fireEvent.click(screen.getByRole('button', { name: 'Open first dialog' }));
    fireEvent.click(screen.getByRole('button', { name: 'Open second dialog' }));

    const content = screen.getByText('Second dialog content');
    fireEvent.click(content);
    expect(content.closest('.second-modal')).not.toHaveClass('modal-two--out');

    fireEvent.click(content.closest('.second-modal')!);
    finishExit('second-modal');
    expect(screen.queryByText('Second dialog content')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open second dialog' })).toBeVisible();
    expect(getBackdrop()).toHaveClass('modal-two-backdrop--in');
});
