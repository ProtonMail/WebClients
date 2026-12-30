import { useState } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Modal } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';
import type { ModalStateProps } from '@proton/atoms/Modal/useModalState';

import { useIsGuest } from '../../providers/IsGuestProvider';
import type { DictationLanguage } from '../../util/dictationLanguages';
import { DictationLanguageSelect } from './DictationLanguageSelect';

interface Props extends ModalStateProps {
    initialLanguage: DictationLanguage;
    onConfirm: (language: DictationLanguage) => void;
}

export const DictationLanguageModal = ({ initialLanguage, onConfirm, ...modalProps }: Props) => {
    const isGuest = useIsGuest();
    const [language, setLanguage] = useState<DictationLanguage>(initialLanguage);

    return (
        <Modal {...modalProps} size="small">
            <ModalHeader title={c('collider_2025: Title').t`Choose your dictation language`} />
            <ModalContent>
                <p className="mt-0">
                    {c('collider_2025: Info')
                        .t`Telling us which language you speak helps dictation transcribe your voice accurately.`}
                </p>
                <DictationLanguageSelect id="dictation-language-modal-select" value={language} onChange={setLanguage} />
                <p className="mt-4 mb-0 lumo-body-small lumo-color-glyph-mid">
                    {isGuest
                        ? c('collider_2025: Info')
                              .t`Sign in to change this later in Settings → General → Dictation language.`
                        : c('collider_2025: Info')
                              .t`You can change this at any time in Settings → General → Dictation language.`}
                </p>
            </ModalContent>
            <ModalFooter>
                <Button onClick={modalProps.onClose}>{c('collider_2025: Action').t`Cancel`}</Button>
                <Button
                    color="norm"
                    onClick={() => {
                        onConfirm(language);
                        modalProps.onClose?.();
                    }}
                >
                    {c('collider_2025: Action').t`Continue`}
                </Button>
            </ModalFooter>
        </Modal>
    );
};
