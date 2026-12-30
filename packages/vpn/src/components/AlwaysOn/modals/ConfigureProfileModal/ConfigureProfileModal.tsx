import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Modal, type ModalProps } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';

import { useProfileGeneration } from '../../../../hooks/useAlwaysOnProfileGeneration';
import type { AlwaysOnPolicy } from '../../../../types/AlwaysOn';
import { InstructionsContent } from '../InstructionsModal/InstructionsContent';
import { ConfigurationForm } from './ConfigurationForm';
import { LoadAndSuccessTransition } from './LoadAndSuccessTransition';
import { hiddenInertProps } from './hiddenInertProps';

interface Props extends ModalProps {
    onConfigured?: (policy: AlwaysOnPolicy) => void;
}

const HEIGHT_TRANSITION = 'height 0.25s ease';

export const ConfigureProfileModal = ({ onConfigured, ...props }: Props) => {
    const { step, isForm, isCreated, isInstructions, createdPolicy, generate, reset } = useProfileGeneration();

    const bodyRef = useRef<HTMLDivElement>(null);
    const prevHeightRef = useRef<number | null>(null);
    const [height, setHeight] = useState<number>();

    useLayoutEffect(() => {
        const el = bodyRef.current;
        if (!el) {
            return;
        }
        const next = el.scrollHeight;
        const prev = prevHeightRef.current;
        prevHeightRef.current = next;
        if (prev === null || prev === next) {
            return;
        }
        setHeight(prev);
        const frame = requestAnimationFrame(() => setHeight(next));
        return () => cancelAnimationFrame(frame);
    }, [step]);

    useEffect(() => {
        if (isInstructions && createdPolicy) {
            onConfigured?.(createdPolicy);
        }
    }, [isInstructions, createdPolicy, onConfigured]);

    const handleExit = () => {
        props.onExit?.();
        reset();
        prevHeightRef.current = null;
        setHeight(undefined);
    };

    const inactiveOutsideForm = hiddenInertProps(!isForm);
    const isAnimating = height !== undefined;

    return (
        <Modal {...props} size="large" onExit={handleExit}>
            <ModalHeader title={c('Title').t`Configure Always-on VPN device profile`} />
            <ModalContent>
                <div
                    style={{ height, transition: HEIGHT_TRANSITION, overflow: isAnimating ? 'hidden' : undefined }}
                    onTransitionEnd={(event) => {
                        if (event.propertyName === 'height') {
                            setHeight(undefined);
                        }
                    }}
                >
                    <div ref={bodyRef}>
                        {isInstructions ? (
                            <InstructionsContent
                                windows={createdPolicy?.Artifacts.windows}
                                rego={createdPolicy?.Artifacts.rego}
                            />
                        ) : (
                            <div className="relative">
                                <div {...inactiveOutsideForm}>
                                    <ConfigurationForm />
                                </div>
                                {isForm ? null : <LoadAndSuccessTransition created={isCreated} />}
                            </div>
                        )}
                    </div>
                </div>
            </ModalContent>
            <ModalFooter>
                {isInstructions ? (
                    <Button color="norm" shape="solid" className="ml-auto" onClick={props.onClose}>
                        {c('Action').t`Done`}
                    </Button>
                ) : (
                    <>
                        <Button {...inactiveOutsideForm} onClick={props.onClose}>
                            {c('Action').t`Cancel`}
                        </Button>
                        <Button {...inactiveOutsideForm} color="norm" shape="solid" onClick={() => generate()}>
                            {c('Action').t`Generate device profile`}
                        </Button>
                    </>
                )}
            </ModalFooter>
        </Modal>
    );
};
