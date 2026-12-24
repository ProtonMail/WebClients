import { useEffect } from 'react';

import { c } from 'ttag';

import useAppTitle from '@proton/components/hooks/useAppTitle';
import { handleSdkError } from '@proton/drive/legacy/errorHandling';

import { useActiveShare } from '../../../legacy/hooks/drive/useActiveShare';
import { ToolbarRow } from '../../../statelessComponents/ToolbarRow/ToolbarRow';
import { loadTrashNodes, loadTrashPhotoNodes } from '../loaders/loadTrashNodes';
import { TrashToolbar } from '../menus/TrashToolbar';
import { EmptyTrashBar } from '../statelessComponents/EmptyTrashBar';
import { useTrashStore } from '../useTrash.store';
import { useTrashActions } from '../useTrashActions';
import { Trash } from './Trash';

export const TrashView = () => {
    useAppTitle(c('Title').t`Trash`);
    const { setDefaultRoot } = useActiveShare();
    useEffect(setDefaultRoot, [setDefaultRoot]);

    const hasItems = useTrashStore((state) => state.items.size > 0);

    const {
        modals,
        handleRestore,
        handleDelete,
        handleEmptyTrash,
        handlePreview,
        handleShowDetails,
        handleShowFilesDetails,
    } = useTrashActions();

    useEffect(() => {
        const abortController = new AbortController();
        void loadTrashNodes(abortController.signal).catch(handleSdkError);
        void loadTrashPhotoNodes(abortController.signal).catch(handleSdkError);
        return () => {
            abortController.abort();
        };
    }, []);

    return (
        <>
            <ToolbarRow
                titleArea={<span className="text-strong pl-1">{c('Info').t`Trash`}</span>}
                toolbar={
                    <TrashToolbar
                        onRestore={handleRestore}
                        onDelete={handleDelete}
                        onPreview={handlePreview}
                        showDetailsModal={handleShowDetails}
                        showFilesDetailsModal={handleShowFilesDetails}
                    />
                }
            />
            <EmptyTrashBar className="border-bottom border-weak" disabled={!hasItems} onEmptyTrash={handleEmptyTrash} />

            <Trash
                onPreview={handlePreview}
                handleShowDetails={handleShowDetails}
                handleShowFilesDetails={handleShowFilesDetails}
                onRestore={handleRestore}
                onDelete={handleDelete}
            />

            {modals.confirmModal}
            {modals.detailsModal}
            {modals.filesDetailsModal}
            {modals.previewModal}
        </>
    );
};
