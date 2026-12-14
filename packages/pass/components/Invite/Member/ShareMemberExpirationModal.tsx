import type { FC } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import ModalTwoContent from '@proton/components/components/modalTwo/ModalContent';
import ModalTwoFooter from '@proton/components/components/modalTwo/ModalFooter';
import ModalTwoHeader from '@proton/components/components/modalTwo/ModalHeader';

import type { MaybeNull } from '../../../types/utils';
import { PassModal } from '../../Layout/Modal/PassModal';
import { AccessExpirationSelect } from '../Access/AccessExpirationSelect';

type Props = {
    disabled: boolean;
    email: string;
    expireTime: MaybeNull<number>;
    onChange: (expireTime: MaybeNull<number>) => void;
    onClose: () => void;
};

export const ShareMemberExpirationModal: FC<Props> = ({ disabled, email, expireTime, onChange, onClose }) => (
    <PassModal onClose={onClose} onReset={onClose} open size="small">
        <ModalTwoHeader title={c('Title').t`Access expiration`} subline={email} />
        <ModalTwoContent>
            <div className="border border-weak rounded-lg p-3">
                <AccessExpirationSelect value={expireTime} onChange={onChange} disabled={disabled} />
            </div>
        </ModalTwoContent>
        <ModalTwoFooter>
            <Button type="reset" onClick={onClose} pill>
                {c('Action').t`Close`}
            </Button>
        </ModalTwoFooter>
    </PassModal>
);
