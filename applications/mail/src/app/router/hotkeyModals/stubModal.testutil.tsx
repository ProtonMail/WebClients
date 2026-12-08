import { useEffect } from 'react';

interface Props {
    name: string;
    open?: boolean;
    onClose?: () => void;
    onExit?: () => void;
}

export const StubModal = ({ name, open, onClose, onExit }: Props) => {
    useEffect(() => {
        if (!open) {
            onExit?.();
        }
    }, [open, onExit]);

    if (!open) {
        return null;
    }
    return (
        <div data-testid={`modal-${name}`}>
            <button onClick={onClose}>close</button>
        </div>
    );
};
