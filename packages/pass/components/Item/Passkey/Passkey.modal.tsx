import type { FC } from 'react';

import { c } from 'ttag';

import type { ModalProps } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';

import type { SanitizedPasskey } from '../../../lib/passkeys/types';
import { PassModal } from '../../Layout/Modal/PassModal';
import { PasskeyContent } from './Passkey.content';

type Props = ModalProps & { passkey: SanitizedPasskey };

export const PasskeyContentModal: FC<Props> = ({ passkey, ...modalProps }) => (
    <PassModal {...modalProps} enableCloseWhenClickOutside>
        <ModalHeader title={c('Title').t`Passkey`} closeButtonProps={{ pill: true }} />
        <ModalContent className="pt-2 pb-5">
            <PasskeyContent passkey={passkey} />
        </ModalContent>
    </PassModal>
);
