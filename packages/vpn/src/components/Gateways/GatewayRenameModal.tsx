import { useState } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Form } from '@proton/atoms/Form/Form';
import { useFormErrors } from '@proton/atoms/Form/useFormErrors';
import type { ModalProps } from '@proton/atoms/Modal/Modal';
import { Modal } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';

import type { GatewayDto } from '../../types/Gateway';
import { GatewayNameField } from './GatewayNameField';

interface Props extends ModalProps<typeof Form> {
    currentName: string;
    showCancelButton?: boolean;
    onSubmitDone: (server: { Name: string }) => Promise<void>;
}

export const GatewayRenameModal = ({ currentName, showCancelButton = false, onSubmitDone, ...rest }: Props) => {
    const { validator, onFormSubmit } = useFormErrors();
    const [model, setModel] = useState({
        name: '',
    } as GatewayDto);
    const [loading, setLoading] = useState(false);

    const changeModel = (diff: Partial<GatewayDto>) => setModel((model: GatewayDto) => ({ ...model, ...diff }));

    const handleSubmit = async () => {
        if (!onFormSubmit()) {
            return;
        }

        const dtoBody = {
            Name: model.name || '',
        };

        try {
            setLoading(true);
            await onSubmitDone(dtoBody);
            rest.onClose?.();
        } finally {
            setLoading(false);
        }
    };

    return (
        <Modal size="large" {...rest} as={Form} onSubmit={handleSubmit}>
            <ModalHeader title={c('Title').t`Edit Gateway ${currentName}`} />
            <ModalContent>
                <GatewayNameField model={model} changeModel={changeModel} validator={validator} />
            </ModalContent>
            <ModalFooter>
                {showCancelButton ? (
                    <Button color="weak" onClick={rest.onClose}>
                        {c('Action').t`Cancel`}
                    </Button>
                ) : (
                    <div />
                )}
                <Button color="norm" type="submit" loading={loading}>
                    {c('Action').t`Rename`}
                </Button>
            </ModalFooter>
        </Modal>
    );
};
