import { useMemo } from 'react';

import { c } from 'ttag';

import { Banner } from '@proton/atoms/Banner/Banner';
import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import { IcLock } from '@proton/icons/icons/IcLock';
import type { MessageStateWithData } from '@proton/mail-message/store/messages/messagesTypes';

import { useEncryptedSearchContext } from '../../../../containers/EncryptedSearchProvider';

interface Props {
    message: MessageStateWithData;
}

const ExtraDecryptedSubject = ({ message }: Props) => {
    const { highlightMetadata, shouldHighlight } = useEncryptedSearchContext();
    const highlightSubject = shouldHighlight();

    const subjectElement = useMemo(() => {
        if (!!message.decryption?.decryptedSubject) {
            const { decryptedSubject } = message.decryption;
            if (highlightSubject) {
                return highlightMetadata({ id: message.data.ID, field: 'subject' }, decryptedSubject, true).resultJSX;
            }
            return <span>{decryptedSubject}</span>;
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- autofix-eslint-3294F5
    }, [message.decryption?.decryptedSubject, highlightSubject, highlightMetadata]);

    if (message.data.Subject !== '...' || !subjectElement) {
        return null;
    }

    return (
        <Banner
            data-testid="encrypted-subject-banner"
            variant="norm-outline"
            icon={
                <Tooltip title={c('Info').t`Subject is end-to-end encrypted`}>
                    <IcLock alt={c('Info').t`Subject is end-to-end encrypted`} />
                </Tooltip>
            }
        >
            {c('Info').t`Subject:`} {subjectElement}
        </Banner>
    );
};

export default ExtraDecryptedSubject;
