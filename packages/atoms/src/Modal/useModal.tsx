import type { ComponentType, ReactNode } from 'react';
import { useCallback, useRef, useState } from 'react';

import noop from '@proton/utils/noop';

import type { ModalStateProps } from './useModalState';
import { useModalState } from './useModalState';

type PartialModalStateProps = Partial<ModalStateProps>;

export const useModalStatic = <
    OwnProps extends PartialModalStateProps,
    PassedProps = Omit<OwnProps, keyof PartialModalStateProps> & PartialModalStateProps,
>(
    Modal: ComponentType<OwnProps & PartialModalStateProps>
) => {
    const [modalStateProps, setOpen, render] = useModalState();
    const [ownProps, setOwnProps] = useState<PassedProps | undefined>(undefined);

    const handleShowModal = useCallback((ownProps: PassedProps) => {
        setOwnProps(ownProps);
        setOpen(true);
    }, []);

    const props = {
        ...modalStateProps,
        ...ownProps,
    } as unknown as OwnProps;

    return [render ? <Modal {...props} /> : null, handleShowModal] as const;
};

export interface ModalPromiseHandlers<ReturnValue> {
    onResolve: (value: ReturnValue) => void;
    onReject: (reason?: any) => void;
}

type Return<PassedProps, ReturnValue> = [
    (cb: (props: PassedProps & ModalPromiseHandlers<ReturnValue> & ModalStateProps) => ReactNode) => ReactNode,
    (props: PassedProps) => Promise<ReturnValue>,
];

type PromiseRef<ReturnValue> = ModalPromiseHandlers<ReturnValue> & {
    promise: Promise<ReturnValue>;
};

const getPromiseRef = <ReturnValue,>(): PromiseRef<ReturnValue> => {
    let onResolve: (value: ReturnValue) => void = noop;
    let onReject: (reason?: any) => void = noop;
    const promise = new Promise<ReturnValue>((_resolve, _reject) => {
        onResolve = _resolve;
        onReject = _reject;
    });
    return {
        promise,
        onResolve,
        onReject,
    };
};

export function useModalPromise<PassedProps, ReturnValue = void>(
    initialState: PassedProps | (() => PassedProps)
): Return<PassedProps, ReturnValue>;

export function useModalPromise<PassedProps = undefined, ReturnValue = void>(
    initialState?: PassedProps | undefined
): [
    (
        cb: (
            props: PassedProps extends undefined
                ? ModalPromiseHandlers<ReturnValue> & ModalStateProps
                : PassedProps & ModalPromiseHandlers<ReturnValue> & ModalStateProps
        ) => ReactNode
    ) => ReactNode,
    PassedProps extends undefined ? () => Promise<ReturnValue> : (props: PassedProps) => Promise<ReturnValue>,
];

export function useModalPromise<PassedProps, ReturnValue = void>(
    initialState: PassedProps | (() => PassedProps)
): Return<PassedProps, ReturnValue> {
    const [modalStateProps, setOpen, render] = useModalState();
    const [passedProps, setPassedProps] = useState(initialState);
    type PromiseRefValue = PromiseRef<ReturnValue>;
    const promiseRef = useRef<PromiseRefValue>(undefined);

    const handleShowModal = useCallback((passedProps: PassedProps) => {
        promiseRef.current?.onReject();
        promiseRef.current = getPromiseRef<ReturnValue>();

        setPassedProps(passedProps);
        setOpen(true);

        return promiseRef.current.promise;
    }, []);

    const handleResolve: PromiseRefValue['onResolve'] = useCallback(
        (value) => {
            promiseRef.current?.onResolve(value);
            promiseRef.current = undefined;
            modalStateProps.onClose();
        },
        [modalStateProps.onClose]
    );

    const handleReject: PromiseRefValue['onReject'] = useCallback(
        (reason) => {
            promiseRef.current?.onReject(reason);
            promiseRef.current = undefined;
            modalStateProps.onClose();
        },
        [modalStateProps.onClose]
    );

    const renderProps = {
        ...modalStateProps,
        ...passedProps,
        onResolve: handleResolve,
        onReject: handleReject,
    };

    return [
        (cb) => {
            if (!render) {
                return null;
            }
            return cb(renderProps);
        },
        handleShowModal,
    ] as const;
}

type RequiredModalProps<Value> = ModalPromiseHandlers<Value> & PartialModalStateProps;

export const useModal = <
    OwnProps extends RequiredModalProps<ReturnValue>,
    ReturnValue = void,
    PassedProps = Omit<OwnProps, keyof PartialModalStateProps | 'onResolve' | 'onReject'> & PartialModalStateProps,
>(
    Modal: ComponentType<OwnProps & RequiredModalProps<ReturnValue>>
) => {
    const [renderCallback, handleShowModal] = useModalPromise<PassedProps, ReturnValue>();
    return [
        renderCallback((props: any) => {
            return <Modal {...props} />;
        }),
        handleShowModal,
    ] as const;
};
