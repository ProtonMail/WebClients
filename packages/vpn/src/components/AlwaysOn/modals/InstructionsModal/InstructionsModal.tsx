import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Modal, type ModalProps } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';

import type { AlwaysOnPolicyArtifact } from '../../../../types/AlwaysOn';
import { InstructionsContent } from './InstructionsContent';

interface Props extends ModalProps {
    windows?: AlwaysOnPolicyArtifact;
    rego?: AlwaysOnPolicyArtifact;
}

export const InstructionsModal = ({ windows, rego, ...props }: Props) => (
    <Modal {...props} size="large">
        <ModalHeader title={c('Title').t`Configure Always-on VPN device profile`} />
        <ModalContent>
            <InstructionsContent windows={windows} rego={rego} />
        </ModalContent>
        <ModalFooter>
            <Button color="norm" shape="solid" className="ml-auto" onClick={props.onClose}>
                {c('Action').t`Done`}
            </Button>
        </ModalFooter>
    </Modal>
);
