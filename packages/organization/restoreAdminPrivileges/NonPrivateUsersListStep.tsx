import { c, msgid } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import { Button } from '@proton/atoms/Button/Button';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';
import { IcArrowLeft } from '@proton/icons/icons/IcArrowLeft';
import { IcSquares } from '@proton/icons/icons/IcSquares';
import { textToClipboard } from '@proton/shared/lib/helpers/browser';
import type { Member } from '@proton/shared/lib/interfaces/Member';

import MemberRowList from './MemberRowList';
import { getCopiedEmailListNotification, getMemberEmailList } from './helper';

interface Props {
    nonPrivateMembers: Member[];
    onBack: () => void;
}

/**
 * The full list of members that will be converted, so the administrator can warn them up front. Reachable from both
 * of the confirmation steps, which is why it takes an explicit `onBack`.
 */
const NonPrivateUsersListStep = ({ nonPrivateMembers, onBack }: Props) => {
    const { createNotification } = useNotifications();
    const n = nonPrivateMembers.length;

    return (
        <>
            <ModalHeader title={c('organization key reset').t`Non-private users`} />
            <ModalContent>
                <p className="mt-0">
                    {c('organization key reset')
                        .t`To reset the organization key, the users will be converted to private, and will receive an email invitation to become non-private again.`}
                </p>
                <h3 className="text-rg text-bold mb-2">
                    {c('organization key reset').ngettext(msgid`User (${n})`, `Users (${n})`, n)}
                </h3>
                <MemberRowList members={nonPrivateMembers} withCopy />
            </ModalContent>
            <ModalFooter>
                <Button onClick={onBack}>
                    <IcArrowLeft className="mr-2 shrink-0 align-text-bottom" />
                    {c('Action').t`Back`}
                </Button>
                <Button
                    color="norm"
                    onClick={(event) => {
                        textToClipboard(getMemberEmailList(nonPrivateMembers), event.currentTarget);
                        createNotification({ text: getCopiedEmailListNotification() });
                    }}
                >
                    <IcSquares className="mr-2 shrink-0 align-text-bottom" />
                    {c('organization key reset').t`Copy email list`}
                </Button>
            </ModalFooter>
        </>
    );
};

export default NonPrivateUsersListStep;
