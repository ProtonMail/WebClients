import { useState } from 'react';

import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import { Button } from '@proton/atoms/Button/Button';
import { Form } from '@proton/atoms/Form/Form';
import type { ModalProps } from '@proton/atoms/Modal/Modal';
import { Modal } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';
import { SERVER_FEATURES } from '@proton/shared/lib/constants';

import type { GatewayDto, GatewayGroup, GatewayModel, GatewayUser } from '../../types/Gateway';
import { GatewayUserSelection } from './GatewayUserSelection';

type PartialGateway = Pick<GatewayDto, 'features' | 'userIds' | 'groupIds'>;

interface Props extends ModalProps<typeof Form> {
    model: PartialGateway;
    users: GatewayUser[];
    groups: GatewayGroup[];
    showCancelButton?: boolean;
    onSubmitDone: (gateway: Pick<GatewayModel, 'Features' | 'UserIds' | 'GroupIds'>) => Promise<void>;
}

export const GatewayUsersModal = ({
    model: initialModel,
    users,
    groups,
    showCancelButton = false,
    onSubmitDone,
    ...rest
}: Props) => {
    const { createNotification } = useNotifications();
    const [model, setModel] = useState<PartialGateway>({ ...initialModel });
    const [loading, setLoading] = useState(false);

    const changeModel = (diff: Partial<PartialGateway>) => setModel((model) => ({ ...model, ...diff }));
    const handleSubmit = async () => {
        if (
            (model.features & SERVER_FEATURES.DOUBLE_RESTRICTION) !== 0 &&
            (!model.userIds || model.userIds.length === 0) &&
            (!model.groupIds || model.groupIds.length === 0)
        ) {
            createNotification({
                text: c('Error').t`Please select at least one user or group before continuing.`,
                type: 'error',
            });

            return;
        }

        const dtoBody = {
            Features: model.features,
            UserIds: model.userIds,
            GroupIds: model.groupIds,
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
        <Modal size="xlarge" {...rest} as={Form} onSubmit={handleSubmit}>
            <ModalHeader title={c('Title').t`Edit users`} />
            <ModalContent>
                <GatewayUserSelection users={users} groups={groups} model={model} changeModel={changeModel} />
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
                    {c('Action').t`Save`}
                </Button>
            </ModalFooter>
        </Modal>
    );
};
