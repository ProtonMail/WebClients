import { useEffect, useRef } from 'react';

import { useModalTwo } from '@proton/components/components/modalTwo/useModalTwo';
import useIsMounted from '@proton/hooks/useIsMounted';

import ConfirmSaveToDrive from '../../components/message/extrasFooter/attachment/ConfirmSaveToDrive';

/** The signature warning a save to Drive asks before saving a badly signed attachment. */
export const useSaveToDriveConfirmation = () => {
    const [confirmSaveModal, showConfirmSave] = useModalTwo(ConfirmSaveToDrive);
    const isMounted = useIsMounted();
    const declinePendingConfirmationsRef = useRef(new Set<() => void>());

    useEffect(() => {
        const declinePendingConfirmations = declinePendingConfirmationsRef.current;
        // The warning never answers once its email closes, so each question waiting on it is answered as Cancel
        return () => {
            declinePendingConfirmations.forEach((decline) => decline());
        };
    }, []);

    /**
     * Resolves true for Save and false for Cancel. Returns undefined, without asking, once the email has closed,
     * as the warning can't open any more.
     */
    const askToSaveDespiteSignature = (hasMultipleAttachments = false): Promise<boolean> | undefined => {
        if (!isMounted()) {
            return undefined;
        }
        let decline = () => {};
        const declined = new Promise<boolean>((resolve) => {
            decline = () => resolve(false);
        });
        declinePendingConfirmationsRef.current.add(decline);
        const confirmed = showConfirmSave({ hasMultipleAttachments }).then(
            () => true,
            // Unlike download, Cancel isn't passed on: the attachment's button doesn't catch it
            () => false
        );
        return Promise.race([confirmed, declined]).finally(() => {
            declinePendingConfirmationsRef.current.delete(decline);
        });
    };

    return { confirmSaveModal, askToSaveDespiteSignature };
};
