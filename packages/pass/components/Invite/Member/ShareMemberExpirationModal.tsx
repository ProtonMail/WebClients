import type { FC } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';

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
        <ModalHeader title={c('Title').t`Access expiration`} subline={email} />
        <ModalContent>
            <div className="border border-weak rounded-lg p-3">
                <AccessExpirationSelect value={expireTime} onChange={onChange} disabled={disabled} />
            </div>
        </ModalContent>
        <ModalFooter>
            <Button type="reset" onClick={onClose} pill>
                {c('Action').t`Close`}
            </Button>
        </ModalFooter>
    </PassModal>
);
