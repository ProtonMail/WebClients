import { c } from 'ttag';

import ModalTwo from '@proton/components/components/modalTwo/Modal';
import ModalTwoContent from '@proton/components/components/modalTwo/ModalContent';
import ModalTwoHeader from '@proton/components/components/modalTwo/ModalHeader';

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
