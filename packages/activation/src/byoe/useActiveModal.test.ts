import { act, renderHook } from '@testing-library/react';

import { getInitialModal, useActiveModal } from './useActiveModal';

describe('useActiveModal', () => {
    it('should show nothing until a modal is shown', () => {
        const { result } = renderHook(() => useActiveModal());

        expect(result.current.activeModal).toBeUndefined();
        expect(result.current.modalProps).toBeUndefined();
    });

    it('should replace the active modal when another one is shown', () => {
        const { result } = renderHook(() => useActiveModal());

        act(() => result.current.showModal({ type: 'conversion' }));
        act(() => result.current.showModal({ type: 'sync', expectedEmailAddress: 'me@gmail.com' }));

        expect(result.current.activeModal).toEqual({ type: 'sync', expectedEmailAddress: 'me@gmail.com' });
        expect(result.current.modalProps?.open).toBe(true);
    });

    it('should not let a modal that was replaced close or remove its successor', () => {
        const { result } = renderHook(() => useActiveModal());

        act(() => result.current.showModal({ type: 'conversion' }));
        const replacedProps = result.current.modalProps!;
        act(() => result.current.showModal({ type: 'sync' }));

        act(() => replacedProps.onClose());
        act(() => replacedProps.onExit());

        expect(result.current.activeModal).toEqual({ type: 'sync' });
        expect(result.current.modalProps?.open).toBe(true);
    });

    it('should only close the active modal when it is of the given type', () => {
        const { result } = renderHook(() => useActiveModal());

        act(() =>
            result.current.showModal({
                type: 'claim',
                address: { email: 'me@gmail.com', importEmails: true, importPeriod: undefined },
            })
        );
        act(() => result.current.closeModal('sync'));
        expect(result.current.modalProps?.open).toBe(true);

        act(() => result.current.closeModal('claim'));
        expect(result.current.modalProps?.open).toBe(false);
    });

    it('should keep the modal while it closes and remove it once it exited', () => {
        const { result } = renderHook(() => useActiveModal());

        act(() => result.current.showModal({ type: 'sync' }));
        // An exit without a close does not remove an open modal
        act(() => result.current.modalProps!.onExit());
        expect(result.current.activeModal).toEqual({ type: 'sync' });

        act(() => result.current.modalProps!.onClose());
        expect(result.current.activeModal).toEqual({ type: 'sync' });
        expect(result.current.modalProps?.open).toBe(false);

        act(() => result.current.modalProps!.onExit());
        expect(result.current.activeModal).toBeUndefined();
    });

    it('should return the same props until the modal changes', () => {
        const { result, rerender } = renderHook(() => useActiveModal());

        act(() => result.current.showModal({ type: 'sync' }));
        const props = result.current.modalProps;
        rerender();

        expect(result.current.modalProps).toBe(props);
    });
});

describe('getInitialModal', () => {
    it('should open the modal a request leads to', () => {
        expect(getInitialModal({ type: 'connect' })).toEqual({ type: 'sync' });
        expect(getInitialModal({ type: 'conversion' })).toEqual({ type: 'conversion' });
        expect(getInitialModal({ type: 'limit', limit: 'paid-limit' })).toEqual({ type: 'limit', limit: 'paid-limit' });
    });
});
