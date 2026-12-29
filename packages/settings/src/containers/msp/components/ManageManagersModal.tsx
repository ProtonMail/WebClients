import { c } from 'ttag';

import { Modal } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';

import type { MspCompany } from '../types';
import ManagersSettings from './CompanyModal/ManagersSettings';

interface Props {
    company: MspCompany;
    onClose: () => void;
}

const ManageManagersModal = ({ company, onClose }: Props) => (
    <Modal open onClose={onClose}>
        <ModalHeader title={c('Title').t`Manage managers`} subline={company.name} />
        <ModalContent>
            <ManagersSettings company={company} />
        </ModalContent>
    </Modal>
);

export default ManageManagersModal;
