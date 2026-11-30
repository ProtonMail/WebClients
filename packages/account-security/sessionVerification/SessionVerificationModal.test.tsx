import { type ReactNode, useState } from 'react';

import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import SessionVerificationModal from './SessionVerificationModal';

const createNotification = vi.fn();

vi.mock('@proton/app-context/useNotifications', () => ({ useNotifications: () => ({ createNotification }) }));
vi.mock('@proton/components/components/modalTwo/Modal', () => ({
    __esModule: true,
    default: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock('@proton/components/components/modalTwo/ModalHeader', () => ({
    __esModule: true,
    default: ({ title }: { title: string }) => <h1>{title}</h1>,
}));
vi.mock('@proton/components/components/modalTwo/ModalContent', () => ({
    __esModule: true,
    default: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock('@proton/components/components/modalTwo/ModalFooter', () => ({
    __esModule: true,
    default: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock('./SessionVerificationDetails', () => ({ __esModule: true, default: () => null }));
vi.mock('@proton/atoms/Button/Button', () => ({
    Button: ({ children, onClick, disabled }: { children: ReactNode; onClick?: () => void; disabled?: boolean }) => (
        <button type="button" onClick={onClick} disabled={disabled}>
            {children}
        </button>
    ),
}));
vi.mock('@proton/atoms/InlineLinkButton/InlineLinkButton', () => ({
    InlineLinkButton: ({ children, onClick }: { children: ReactNode; onClick?: () => void }) => (
        <button type="button" onClick={onClick}>
            {children}
        </button>
    ),
}));

const request = {
    SessionUID: 'uid-1',
    LocalizedClientName: 'Proton Mail for web',
    ExpiresAt: 2000,
    Time: 1000,
    Details: [],
};

const deferred = () => {
    let resolve: () => void = () => {};
    const promise = new Promise<void>((done) => {
        resolve = done;
    });
    return { promise, resolve };
};

const answer = vi.fn<() => Promise<void>>();

// Holds `open` like useModalState does, so closing really closes
const Harness = ({ isPending, onClose }: { isPending: boolean; onClose: () => void }) => {
    const [open, setOpen] = useState(true);
    return (
        <SessionVerificationModal
            request={request}
            isPending={isPending}
            onApprove={answer}
            onDeny={answer}
            onReviewSessions={vi.fn()}
            onChangePassword={vi.fn()}
            open={open}
            onClose={() => {
                onClose();
                setOpen(false);
            }}
        />
    );
};

const renderModal = (isPending: boolean) => {
    const onClose = vi.fn();
    const { rerender } = render(<Harness isPending={isPending} onClose={onClose} />);
    return {
        onClose,
        setPending: (pending: boolean) => rerender(<Harness isPending={pending} onClose={onClose} />),
    };
};

describe('SessionVerificationModal', () => {
    beforeEach(() => {
        answer.mockReset().mockResolvedValue();
        createNotification.mockReset();
    });

    it('closes when the request is answered elsewhere or expires', () => {
        const { onClose, setPending } = renderModal(true);
        expect(onClose).not.toHaveBeenCalled();

        setPending(false);

        expect(onClose).toHaveBeenCalledTimes(1);
        expect(createNotification).toHaveBeenCalledWith({ text: 'This sign-in request is no longer pending' });
    });

    it('stays on the blocked step after denying, although the request has left the store', async () => {
        const { onClose, setPending } = renderModal(true);

        await userEvent.click(screen.getByRole('button', { name: "No, it wasn't me" }));
        expect(answer).toHaveBeenCalledTimes(1);
        setPending(false);

        expect(screen.queryByRole('heading', { name: 'Sign-in blocked' })).not.toBeNull();
        expect(onClose).not.toHaveBeenCalled();
    });

    it('does not report "no longer pending" after approving here', async () => {
        const { onClose, setPending } = renderModal(true);

        await userEvent.click(screen.getByRole('button', { name: 'Yes, it was me' }));
        setPending(false);

        expect(onClose).toHaveBeenCalledTimes(1);
        expect(createNotification).toHaveBeenCalledTimes(1);
        expect(createNotification).toHaveBeenCalledWith({ text: 'Sign-in approved' });
    });

    it('reaches the blocked step when the request leaves the store before the deny answer arrives', async () => {
        const pending = deferred();
        answer.mockReturnValue(pending.promise);
        const { onClose, setPending } = renderModal(true);

        await userEvent.click(screen.getByRole('button', { name: "No, it wasn't me" }));
        setPending(false);
        expect(onClose).not.toHaveBeenCalled();
        expect(createNotification).not.toHaveBeenCalled();

        await act(async () => {
            pending.resolve();
        });

        expect(screen.queryByRole('heading', { name: 'Sign-in blocked' })).not.toBeNull();
        expect(onClose).not.toHaveBeenCalled();
    });

    it('reports only the approval when the request leaves the store before the approve answer arrives', async () => {
        const pending = deferred();
        answer.mockReturnValue(pending.promise);
        const { onClose, setPending } = renderModal(true);

        await userEvent.click(screen.getByRole('button', { name: 'Yes, it was me' }));
        setPending(false);
        expect(onClose).not.toHaveBeenCalled();

        await act(async () => {
            pending.resolve();
        });

        expect(createNotification).toHaveBeenCalledTimes(1);
        expect(createNotification).toHaveBeenCalledWith({ text: 'Sign-in approved' });
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('closes as no longer pending when the answer fails after the request left the store', async () => {
        const pending = deferred();
        answer.mockReturnValue(pending.promise.then(() => Promise.reject({ status: 422 })));
        const { onClose, setPending } = renderModal(true);

        await userEvent.click(screen.getByRole('button', { name: "No, it wasn't me" }));
        setPending(false);
        expect(onClose).not.toHaveBeenCalled();

        await act(async () => {
            pending.resolve();
        });

        expect(createNotification).toHaveBeenCalledWith({ text: 'This sign-in request is no longer pending' });
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('stays open when an answer fails while the request is still pending', async () => {
        answer.mockRejectedValue({ status: 422 });
        const { onClose } = renderModal(true);

        await userEvent.click(screen.getByRole('button', { name: 'Yes, it was me' }));

        expect(onClose).not.toHaveBeenCalled();
        expect(createNotification).not.toHaveBeenCalled();
    });
});
