import { c } from 'ttag';

import { Modal as ModalTwo } from '@proton/atoms/Modal/Modal';
import { ModalContent as ModalTwoContent } from '@proton/atoms/Modal/ModalContent';
import { ModalHeader as ModalTwoHeader } from '@proton/atoms/Modal/ModalHeader';

import type { MspCompany } from '../types';
import ManagersSettings from './CompanyModal/ManagersSettings';

interface Props {
    company: MspCompany;
    onClose: () => void;
}

const ManageManagersModal = ({ company, onClose }: Props) => (
    <ModalTwo open onClose={onClose}>
        <ModalTwoHeader title={c('Title').t`Manage managers`} subline={company.name} />
        <ModalTwoContent>
            <ManagersSettings company={company} />
        </ModalTwoContent>
    </ModalTwo>
);

export default ManageManagersModal;
