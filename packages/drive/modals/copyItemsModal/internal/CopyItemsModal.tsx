import { useCallback, useMemo, useRef } from 'react';

import { c, msgid } from 'ttag';

import { useModalTwoStatic } from '@proton/components/components/modalTwo/useModalTwo';
import { useFlag } from '@proton/unleash/useFlag';

import { withHoc } from '../../../internal/withHoc';
import { handleSdkError } from '../../../legacy/errorHandling/handleSdkError';
import { FilePickerModal } from '../../drivePickerModal';
import { CopyItemsModalView, type CopyItemsModalViewProps } from './CopyItemsModalView';
import { resolveCopyScope } from './resolveCopyScope';
import { useCopyItems } from './useCopyItems';
import type { CopyItemsModalInnerProps } from './useCopyItemsModalState';
import { type UseCopyItemsModalStateProps, useCopyItemsModalState } from './useCopyItemsModalState';

const CopyItemsModal = withHoc<UseCopyItemsModalStateProps, CopyItemsModalViewProps>(
    useCopyItemsModalState,
    CopyItemsModalView
);

const PickerCopy = ({ drive, itemsToCopy, ...modal }: UseCopyItemsModalStateProps) => {
    const copyItems = useCopyItems(drive);
    const itemUids = useMemo(() => itemsToCopy.map(({ uid }) => uid), [itemsToCopy]);
    const resolveScope = useCallback(
        (myFilesUid: string, signal: AbortSignal) => resolveCopyScope(drive, itemUids, myFilesUid, signal),
        [drive, itemUids]
    );
    const count = itemUids.length;
    return (
        <FilePickerModal
            {...modal}
            drive={drive}
            mode="folder"
            title={c('Title').ngettext(msgid`Copy ${count} item`, `Copy ${count} items`, count)}
            submitLabel={c('Action').t`Copy here`}
            excludedUids={itemUids}
            resolveScope={resolveScope}
            allowDeviceRoot
            onPick={({ uid }, { signal }) => copyItems(itemsToCopy, uid, signal)}
        />
    );
};

// Choose once per opening so a flag refresh cannot interrupt an ongoing operation.
const CopyModal = ({
    pickerEnabled,
    session,
    ...props
}: UseCopyItemsModalStateProps & { pickerEnabled: boolean; session: number }) =>
    pickerEnabled ? <PickerCopy key={session} {...props} /> : <CopyItemsModal {...props} />;

export const useCopyItemsModal = () => {
    const session = useRef(0);
    const pickerEnabled = useFlag('DriveWebMoveCopyModal');

    const [copyModal, showModal] = useModalTwoStatic(CopyModal);
    function showCopyItemsModal({ drive, itemsToCopy }: CopyItemsModalInnerProps) {
        if (!itemsToCopy.length) {
            handleSdkError(new Error('CopyItemsModal called with no items selected'));
            return;
        }
        showModal({ drive, itemsToCopy, pickerEnabled, session: ++session.current });
    }

    return { copyModal, showCopyItemsModal };
};
