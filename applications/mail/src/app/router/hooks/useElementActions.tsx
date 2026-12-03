import { useCallback, useMemo, useState } from 'react';
import { useHistory } from 'react-router-dom';

import useItemsSelection from '@proton/components/containers/items/useItemsSelection';
import { useOnCompose } from '@proton/mail-composer/containers/ComposeProvider';
import { ComposeTypes } from '@proton/mail-composer/hooks/composer/useCompose';
import { useFolders } from '@proton/mail/store/labels/hooks';
import { MAILBOX_LABEL_IDS } from '@proton/shared/lib/constants';
import { MARK_AS_STATUS } from '@proton/shared/lib/mail/constants';
import { isDraft } from '@proton/shared/lib/mail/messages';
import { useFlag } from '@proton/unleash/useFlag';

import type { SOURCE_ACTION } from '../../components/list/list-telemetry/useListTelemetry';
import { hasLabel, isElementMessage } from '../../helpers/elements';
import { convertCustomViewLabelsToAlmostAllMail } from '../../helpers/labels';
import { setParamsInLocation } from '../../helpers/mailboxUrl';
import { APPLY_LOCATION_TYPES } from '../../hooks/actions/applyLocation/interface';
import { useApplyLocation } from '../../hooks/actions/applyLocation/useApplyLocation';
import { usePermanentDelete } from '../../hooks/actions/delete/usePermanentDelete';
import { useMarkAs } from '../../hooks/actions/markAs/useMarkAs';
import { MoveAllType, useMoveAllToFolder } from '../../hooks/actions/move/useMoveAllToFolder';
import { type ElementsStructure, useGetElementsFromIDs } from '../../hooks/mailbox/useElements';
import { useSelectAll } from '../../hooks/useSelectAll';
import { useMailECRTMetric } from '../../metrics/useMailECRTMetric';
import { selectElementID, selectPage, selectParams } from '../../store/elements/elementsSelectors';
import { useMailSelector } from '../../store/hooks';
import { useMailboxLayoutProvider } from '../components/MailboxLayoutContext';
import type { RouterNavigation } from '../interface';

interface Params {
    navigation: RouterNavigation;
    elementsData: ElementsStructure;
}

export const useElementActions = ({ navigation, elementsData }: Params) => {
    const elementID = useMailSelector(selectElementID);
    const { conversationMode, messageID, labelID: originalLabelID } = useMailSelector(selectParams);
    const { handleBack } = navigation;
    const { elementIDs } = elementsData;

    const labelID = convertCustomViewLabelsToAlmostAllMail(originalLabelID);

    const history = useHistory();
    const [isMessageOpening, setIsMessageOpening] = useState(false);

    const { isColumnModeActive, isConversationGroupingEnabled } = useMailboxLayoutProvider();

    const page = useMailSelector(selectPage);

    const { selectAll, setSelectAll } = useSelectAll({ labelID });
    const { handleDelete: permanentDelete, deleteSelectionModal, deleteAllModal } = usePermanentDelete(labelID);

    const { markAs, selectAllMarkModal } = useMarkAs();
    const getElementsFromIDs = useGetElementsFromIDs();
    const { applyLocation } = useApplyLocation();
    const { moveAllToFolder, selectAllMoveModal } = useMoveAllToFolder();
    const onCompose = useOnCompose();
    const isRetentionPoliciesEnabled = useFlag('DataRetentionPolicy');

    const [folders] = useFolders();

    const { startECRTMetric } = useMailECRTMetric();

    const onMessageLoad = useCallback(() => setIsMessageOpening(true), []);
    const onMessageReady = useCallback(() => setIsMessageOpening(false), [setIsMessageOpening]);

    const onCheck = useCallback(
        (checked: boolean) => {
            // Reset select all state when interacting with checkboxes in the list
            if (selectAll && !checked) {
                setSelectAll(false);
            }
        },
        [selectAll, setSelectAll]
    );

    const selectionConfig = {
        conversationMode,
        activeID: elementID,
        allIDs: elementIDs,
        rowMode: !isColumnModeActive,
        messageID,
        resetDependencies: [isColumnModeActive ? elementID : undefined, labelID, page],
        onCheck,
    };

    const {
        checkedIDs,
        selectedIDs,
        handleCheck,
        handleCheckAll,
        handleCheckOne,
        handleCheckOnlyOne,
        handleCheckRange,
    } = useItemsSelection(selectionConfig);

    const handleElement = useCallback(
        (elementID: string | undefined, preventComposer = false) => {
            startECRTMetric(labelID, elementID);

            const fetchElementThenCompose = async () => {
                // Using the getter to prevent having elements in dependency of the callback
                const [element] = getElementsFromIDs([elementID || '']);
                const isInDeletedFolder =
                    isRetentionPoliciesEnabled && hasLabel(element, MAILBOX_LABEL_IDS.SOFT_DELETED);

                if (isElementMessage(element) && isDraft(element) && !isInDeletedFolder && !preventComposer) {
                    void onCompose({
                        type: ComposeTypes.existingDraft,
                        existingDraft: { localID: element.ID as string, data: element },
                        fromUndo: false,
                    });
                }
                if (isConversationGroupingEnabled && isElementMessage(element)) {
                    onMessageLoad();
                    history.push(
                        setParamsInLocation(history.location, {
                            labelID,
                            elementID: element.ConversationID,
                            messageID: element.ID,
                        })
                    );
                } else {
                    onMessageLoad();
                    history.push(setParamsInLocation(history.location, { labelID, elementID: element.ID }));
                }
                // We preserve checkbox state when opening a new element in row mode
                if (isColumnModeActive) {
                    handleCheckAll(false);
                }
            };

            void fetchElementThenCompose();
        },
        // eslint-disable-next-line react-hooks/exhaustive-deps -- autofix-eslint-FAC9A0
        [onCompose, isConversationGroupingEnabled, labelID, history]
    );

    const handleMarkAs = useCallback(
        async (
            status: MARK_AS_STATUS,
            sourceAction: SOURCE_ACTION,
            options?: { preventBack?: boolean }
        ): Promise<void> => {
            const isUnread = status === MARK_AS_STATUS.UNREAD;
            const elements = getElementsFromIDs(selectedIDs);

            if (isUnread && !options?.preventBack) {
                handleBack();
            }

            await markAs({
                elements,
                labelID,
                status,
                selectAll,
                onCheckAll: handleCheckAll,
                sourceAction,
                silent: true,
            });
        },
        // eslint-disable-next-line react-hooks/exhaustive-deps -- autofix-eslint-6ECBC5
        [selectedIDs, labelID, handleBack, selectAll]
    );

    const handleMove = useCallback(
        async (newLabelID: string): Promise<void> => {
            if (selectAll) {
                await moveAllToFolder({
                    type: MoveAllType.selectAll,
                    elements: getElementsFromIDs(selectedIDs),
                    sourceLabelID: labelID,
                    destinationLabelID: newLabelID,
                });

                if (selectedIDs.includes(elementID || '')) {
                    handleBack();
                }
            } else {
                await applyLocation({
                    type: APPLY_LOCATION_TYPES.MOVE,
                    elements: getElementsFromIDs(selectedIDs),
                    destinationLabelID: newLabelID,
                });
            }
        },
        // eslint-disable-next-line react-hooks/exhaustive-deps -- autofix-eslint-1485DD
        [selectedIDs, elementID, labelID, folders, handleBack, selectAll]
    );

    const handleDelete = useCallback(
        async (sourceAction: SOURCE_ACTION) => {
            await permanentDelete(selectedIDs, sourceAction, selectAll);
        },
        [selectedIDs, permanentDelete, selectAll]
    );

    const modals = { deleteSelectionModal, deleteAllModal, selectAllMarkModal, selectAllMoveModal };

    const actions = useMemo(() => {
        return {
            handleElement,
            handleMarkAs,
            handleMove,
            handleDelete,
            isMessageOpening,
            onCheck,
            checkedIDs,
            selectedIDs,
            handleCheck,
            handleCheckAll,
            handleCheckOne,
            handleCheckOnlyOne,
            handleCheckRange,
            onMessageLoad,
            onMessageReady,
        };
    }, [
        handleElement,
        handleMarkAs,
        handleMove,
        handleDelete,
        isMessageOpening,
        onCheck,
        checkedIDs,
        selectedIDs,
        handleCheck,
        handleCheckAll,
        handleCheckOne,
        handleCheckOnlyOne,
        handleCheckRange,
        onMessageLoad,
        onMessageReady,
    ]);

    return { actions, modals };
};
