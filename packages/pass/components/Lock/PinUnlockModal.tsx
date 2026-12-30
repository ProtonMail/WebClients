import { type FC, useEffect, useState } from 'react';

import { Card } from '@proton/atoms/Card/Card';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';

import { useLockAutoSubmit } from '../../hooks/auth/useLockAutoSubmit';
import type { AsyncModalState } from '../../hooks/useAsyncModalHandles';
import { PassModal } from '../Layout/Modal/PassModal';
import { PinCodeInput } from './PinCodeInput';

export type PinUnlockModalState = { title: string; assistiveText: string };

type Props = AsyncModalState<PinUnlockModalState> & {
    onClose: () => void;
    onSubmit: (pin: string) => void;
};

export const PinUnlockModal: FC<Props> = ({ title, assistiveText, loading, onSubmit, ...modalProps }) => {
    const [value, setValue] = useState<string>('');
    useLockAutoSubmit(value, { onSubmit });

    useEffect(() => {
        if (!modalProps.open) setValue('');
    }, [modalProps.open]);

    return (
        <PassModal {...modalProps} size="small">
            <ModalHeader title={title} />
            <ModalContent className="mb-8">
                {assistiveText && (
                    <Card rounded className="text-sm mb-7">
                        {assistiveText}
                    </Card>
                )}
                <PinCodeInput loading={loading} value={value} onValue={setValue} />
            </ModalContent>
        </PassModal>
    );
};
