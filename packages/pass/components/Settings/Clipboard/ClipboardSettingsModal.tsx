import type { FC } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';

import { ClipboardTTL, DEFAULT_CLIPBOARD_TTL } from '../../../lib/clipboard/types';
import { PassModal } from '../../Layout/Modal/PassModal';
import { getDefaultClipboardTTLOption } from './ClipboardSettings.utils';

type Props = {
    onSubmit: (ttl?: ClipboardTTL) => void;
};

export const ClipboardSettingsModal: FC<Props> = ({ onSubmit }) => {
    const timeoutDurationHumanReadable = getDefaultClipboardTTLOption();

    return (
        <PassModal onClose={() => onSubmit()} size="small" open>
            <ModalHeader title={c('Title').t`Clear clipboard`} />
            <ModalContent>
                <p>{
                    // translator: `timeoutDurationHumanReadable` may be 15 seconds, 1 minute or 2 minutes
                    c('Confirm')
                        .t`Do you want your clipboard automatically cleared after ${timeoutDurationHumanReadable}?`
                }</p>
                {!DESKTOP_BUILD && (
                    <p className="color-weak">{c('Permission').t`Will require a permission from your browser`}</p>
                )}
            </ModalContent>
            <ModalFooter className="justify-between">
                <Button color="weak" onClick={() => onSubmit(ClipboardTTL.TTL_NEVER)}>
                    {c('Action').t`No`}
                </Button>
                <Button color="norm" onClick={() => onSubmit(DEFAULT_CLIPBOARD_TTL)}>
                    {c('Action').t`Yes`}
                </Button>
            </ModalFooter>
        </PassModal>
    );
};
