import { useRef } from 'react';
import { useHistory } from 'react-router-dom';

import type { Location } from 'history';

import type { HotkeyTuple } from '@proton/hooks/useHotkeys';
import { useHotkeys } from '@proton/hooks/useHotkeys';
import { labelIncludes } from '@proton/mail/helpers/location';
import { useMailSettings } from '@proton/mail/store/mailSettings/hooks';
import { MAILBOX_LABEL_IDS } from '@proton/shared/lib/constants';
import { KeyboardKey } from '@proton/shared/lib/interfaces/Hotkeys';
import { MARK_AS_STATUS } from '@proton/shared/lib/mail/constants';
import { VIEW_LAYOUT } from '@proton/shared/lib/mail/mailSettings';
import type { Filter } from '@proton/shared/lib/mail/search';
import isTruthy from '@proton/utils/isTruthy';

import { SOURCE_ACTION } from '../../components/list/list-telemetry/useListTelemetry';
import { isStarred } from '../../helpers/elements';
import { isConversationMode } from '../../helpers/mailSettings';
import { setFilterInUrl, setParamsInLocation } from '../../helpers/mailboxUrl';
import type { Element } from '../../models/element';
import { selectElementID } from '../../store/elements/elementsSelectors';
import { useMailSelector } from '../../store/hooks';
import { APPLY_LOCATION_TYPES } from '../actions/applyLocation/interface';
import { useApplyLocation } from '../actions/applyLocation/useApplyLocation';
import type { usePermanentDeleteAll } from '../actions/delete/usePermanentDeleteAll';
import type { usePermanentDeleteSelection } from '../actions/delete/usePermanentDeleteSelection';
import type { useMarkAs } from '../actions/markAs/useMarkAs';
import type { useMoveAllToFolder } from '../actions/move/useMoveAllToFolder';
import { MoveAllType } from '../actions/move/useMoveAllToFolder';
import { useSelectAll } from '../useSelectAll';
import { useGetElementsFromIDs } from './useElements';
import { useFolderNavigationHotkeys } from './useFolderNavigationHotkeys';

export interface MailboxHotkeysRefs {
    markAsRef: React.RefObject<ReturnType<typeof useMarkAs>['markAs'] | null>;
    moveAllRef: React.RefObject<ReturnType<typeof useMoveAllToFolder>['moveAllToFolder'] | null>;
    deleteAllRef: React.RefObject<ReturnType<typeof usePermanentDeleteAll>['handleDeleteAll'] | null>;
    deleteSelectionRef: React.RefObject<ReturnType<typeof usePermanentDeleteSelection>['handleDeleteSelection'] | null>;
    commanderRef: React.RefObject<((status: boolean) => void) | null>;
}

export interface MailboxHotkeysContext extends MailboxHotkeysRefs {
    labelID: string;
    messageID?: string;
    elementIDs: string[];
    checkedIDs: string[];
    selectedIDs: string[];
    focusID?: string;
    columnLayout: boolean;
    isMessageOpening: boolean;
    location: Location;
    labelDropdownToggleRefProps: React.RefObject<(() => void) | null>;
    moveDropdownToggleRefProps: React.RefObject<(() => void) | null>;
}

export interface MailboxHotkeysHandlers {
    handleBack: () => void;
    setFocusID: (elementID: string | undefined) => void;
    focusLastID: () => void;
    focusFirstID: () => void;
    focusPreviousID: () => void;
    focusNextID: () => void;
    handleElement: (ID: string, preventComposer?: boolean) => void;
    handleCheck: (IDs: string[], checked: boolean, replace: boolean) => void;
    handleCheckAll: (checked: boolean) => void;
    handleCheckOnlyOne: (ID: string) => void;
    handleCheckRange: (ID: string) => void;
}

export const useMailboxHotkeys = (
    {
        labelID,
        messageID,
        elementIDs,
        checkedIDs,
        selectedIDs,
        focusID,
        columnLayout,
        isMessageOpening,
        location,
        labelDropdownToggleRefProps,
        moveDropdownToggleRefProps,
        markAsRef,
        moveAllRef,
        deleteAllRef,
        deleteSelectionRef,
        commanderRef,
    }: MailboxHotkeysContext,
    {
        handleBack,
        setFocusID,
        focusFirstID,
        focusLastID,
        focusPreviousID,
        focusNextID,
        handleElement,
        handleCheck,
        handleCheckAll,
        handleCheckOnlyOne,
        handleCheckRange,
    }: MailboxHotkeysHandlers
) => {
    const elementID = useMailSelector(selectElementID);

    const [mailSettings] = useMailSettings();
    const { Shortcuts, ViewLayout } = mailSettings;
    const { selectAll } = useSelectAll({ labelID });
    const getElementsFromIDs = useGetElementsFromIDs();
    const history = useHistory<any>();
    const folderNavigationHotkeys = useFolderNavigationHotkeys();
    const elementIDForList = checkedIDs.length ? undefined : elementID;
    const elementRef = useRef<HTMLDivElement>(null);
    const { applyLocation } = useApplyLocation();

    // Disable selection shortcut in row mode when consulting an message
    // If no element is selected, it means that the user is on the message list, where we want the shortcut to be enabled
    const canSelectItem = ViewLayout === VIEW_LAYOUT.COLUMN || !elementID;

    const getElementsForShortcuts = () => {
        let elements: Element[] = [];
        if (elementID) {
            elements = getElementsFromIDs([elementID]);
        }
        if (checkedIDs.length) {
            elements = getElementsFromIDs(checkedIDs);
        }
        return elements;
    };

    const moveElementsTo = async (e: KeyboardEvent, LabelID: MAILBOX_LABEL_IDS) => {
        const elements = getElementsForShortcuts();
        if (!elements.length) {
            return;
        }
        e.stopPropagation();

        if (selectAll) {
            await moveAllRef.current?.({
                type: MoveAllType.selectAll,
                elements,
                sourceLabelID: labelID,
                destinationLabelID: LabelID,
                onCheckAll: handleCheckAll,
            });

            if (elementIDForList) {
                handleBack();
            }
        } else {
            await applyLocation({ type: APPLY_LOCATION_TYPES.MOVE, elements, destinationLabelID: LabelID });
        }
    };

    const handleFilter = (filter: Filter) => {
        history.push(setFilterInUrl(history.location, filter));
    };

    const shortcutHandlers: HotkeyTuple[] = [
        ...folderNavigationHotkeys,
        [
            'ArrowRight',
            (e) => {
                if (columnLayout) {
                    e.preventDefault();
                    e.stopPropagation();
                    focusFirstID();
                }
            },
        ],
        [
            'ArrowLeft',
            (e) => {
                e.preventDefault();
                const sidebarLink = document.querySelector(
                    '[data-shortcut-target~="navigation-link"][aria-current="page"]'
                ) as HTMLElement;
                if (sidebarLink) {
                    sidebarLink.focus();
                    setFocusID(undefined);
                }
            },
        ],
        [
            ['Meta', 'K'],
            (e) => {
                e.preventDefault();
                commanderRef.current?.(true);
            },
        ],
        [
            ['Meta', 'ArrowUp'],
            (e) => {
                e.preventDefault();
                focusFirstID();
            },
        ],
        [
            'ArrowUp',
            (e) => {
                e.preventDefault();
                focusPreviousID();
            },
        ],
        [
            ['Meta', 'ArrowDown'],
            (e) => {
                e.preventDefault();
                focusLastID();
            },
        ],
        [
            'ArrowDown',
            (e) => {
                e.preventDefault();
                focusNextID();
            },
        ],
        [
            'Enter',
            (e) => {
                const { activeElement } = document;

                if (focusID && activeElement?.tagName.toLocaleLowerCase() !== 'button') {
                    e.stopPropagation();
                    handleElement(focusID);
                }
            },
        ],
        [
            ['Meta', 'A'],
            (e) => {
                if (Shortcuts && !elementID) {
                    e.preventDefault();
                    e.stopPropagation();
                    const allChecked = elementIDs.length === checkedIDs.length;
                    handleCheck(elementIDs, !allChecked, true);
                }
            },
        ],
        [
            'X',
            (e) => {
                if (Shortcuts) {
                    if (focusID) {
                        e.preventDefault();
                        handleCheckOnlyOne(focusID);
                    }
                }
            },
        ],
        [
            ['Shift', 'X'],
            (e) => {
                if (Shortcuts) {
                    if (focusID) {
                        e.preventDefault();
                        handleCheckRange(focusID);
                    }
                }
            },
        ],
        [
            KeyboardKey.Spacebar,
            (e) => {
                const { activeElement } = document;
                if (focusID && activeElement?.tagName.toLocaleLowerCase() !== 'button' && canSelectItem) {
                    e.preventDefault();
                    handleCheckOnlyOne(focusID);
                }
            },
        ],
        [
            ['Shift', KeyboardKey.Spacebar],
            (e) => {
                if (focusID) {
                    e.preventDefault();
                    handleCheckRange(focusID);
                }
            },
        ],
        [
            'Escape',
            (e) => {
                if (checkedIDs.length) {
                    e.stopPropagation();
                    handleCheckAll(false);
                }

                history.push(
                    setParamsInLocation(history.location, {
                        labelID,
                    })
                );
            },
        ],
        [
            ['Shift', 'A'],
            (e) => {
                if (Shortcuts) {
                    e.stopPropagation();
                    handleFilter({});
                }
            },
        ],
        [
            ['Shift', 'U'],
            (e) => {
                if (Shortcuts) {
                    e.stopPropagation();
                    handleFilter({ Unread: 1 });
                }
            },
        ],
        [
            'U',
            async (e) => {
                if (Shortcuts) {
                    const elements = getElementsForShortcuts();
                    if (!elements.length) {
                        return;
                    }
                    e.stopPropagation();
                    await markAsRef.current?.({
                        elements,
                        labelID,
                        status: MARK_AS_STATUS.UNREAD,
                        selectAll,
                        onCheckAll: handleCheckAll,
                        sourceAction: SOURCE_ACTION.SHORTCUTS,
                        silent: true,
                    });
                }
            },
        ],
        [
            'R',
            async (e) => {
                if (Shortcuts) {
                    const elements = getElementsForShortcuts();
                    if (!elements.length) {
                        return;
                    }
                    e.stopPropagation();
                    await markAsRef.current?.({
                        elements,
                        labelID,
                        status: MARK_AS_STATUS.READ,
                        selectAll,
                        onCheckAll: handleCheckAll,
                        sourceAction: SOURCE_ACTION.SHORTCUTS,
                        silent: true,
                    });
                }
            },
        ],
        [
            'A',
            async (e) => {
                if (Shortcuts) {
                    await moveElementsTo(e, MAILBOX_LABEL_IDS.ARCHIVE);
                }
            },
        ],
        [
            'I',
            async (e) => {
                if (Shortcuts) {
                    await moveElementsTo(e, MAILBOX_LABEL_IDS.INBOX);
                }
            },
        ],
        [
            'S',
            async (e) => {
                if (Shortcuts) {
                    await moveElementsTo(e, MAILBOX_LABEL_IDS.SPAM);
                }
            },
        ],
        [
            KeyboardKey.Star,
            async (e) => {
                if (Shortcuts) {
                    const elements = getElementsForShortcuts();
                    if (!elements.length) {
                        return;
                    }
                    e.stopPropagation();
                    const isAllStarred = elements.filter((element) => isStarred(element)).length === elements.length;

                    await applyLocation({
                        type: APPLY_LOCATION_TYPES.STAR,
                        sourceAction: SOURCE_ACTION.SHORTCUTS,
                        removeLabel: isAllStarred,
                        elements,
                        destinationLabelID: MAILBOX_LABEL_IDS.STARRED,
                        showSuccessNotification: false,
                    });
                }
            },
        ],
        [
            'T',
            async (e) => {
                if (Shortcuts) {
                    await moveElementsTo(e, MAILBOX_LABEL_IDS.TRASH);
                }
            },
        ],
        [
            ['Meta', 'Backspace'],
            async () => {
                if (
                    Shortcuts &&
                    labelIncludes(
                        labelID,
                        MAILBOX_LABEL_IDS.DRAFTS,
                        MAILBOX_LABEL_IDS.ALL_DRAFTS,
                        MAILBOX_LABEL_IDS.SPAM,
                        MAILBOX_LABEL_IDS.TRASH,
                        MAILBOX_LABEL_IDS.SENT,
                        MAILBOX_LABEL_IDS.ALL_SENT
                    )
                ) {
                    const elements = getElementsForShortcuts();
                    if (!elements.length) {
                        return;
                    }
                    const ids = elements.map((e) => e.ID).filter(isTruthy);
                    // Keep in sync with usePermanentDelete (selectAll -> delete all, otherwise delete selection)
                    if (selectAll) {
                        await deleteAllRef.current?.(ids, SOURCE_ACTION.SHORTCUTS);
                    } else {
                        await deleteSelectionRef.current?.(ids, SOURCE_ACTION.SHORTCUTS);
                    }
                }
            },
        ],
        [
            'L',
            (e) => {
                if (Shortcuts && selectedIDs.length) {
                    e.preventDefault();
                    labelDropdownToggleRefProps.current?.();
                }
            },
        ],
        [
            'M',
            (e) => {
                if (Shortcuts && selectedIDs.length) {
                    e.preventDefault();
                    moveDropdownToggleRefProps.current?.();
                }
            },
        ],
        [
            'K',
            (e) => {
                if (Shortcuts && elementID && !isMessageOpening) {
                    e.preventDefault();

                    const ID =
                        !isConversationMode(labelID, mailSettings, location) && messageID ? messageID : elementID;

                    const index = elementIDs.findIndex((id: string) => id === ID);
                    const previousIndex = index !== null ? Math.max(0, index - 1) : elementIDs.length - 1;

                    if (index === previousIndex) {
                        return;
                    }

                    focusPreviousID();
                    handleElement(elementIDs[previousIndex], true);
                }
            },
        ],
        [
            'J',
            (e) => {
                if (Shortcuts && elementID && !isMessageOpening) {
                    e.preventDefault();

                    const ID =
                        !isConversationMode(labelID, mailSettings, location) && messageID ? messageID : elementID;

                    const index = elementIDs.findIndex((id: string) => id === ID);
                    const nextIndex = index !== null ? Math.min(elementIDs.length - 1, index + 1) : 0;

                    if (index === nextIndex) {
                        return;
                    }

                    focusNextID();
                    handleElement(elementIDs[nextIndex], true);
                }
            },
        ],
        [
            'Tab',
            () => {
                const focusedElement = document.querySelector(':focus');
                if (focusedElement && focusedElement !== elementRef.current) {
                    return;
                }
                const element =
                    (document.querySelector(
                        '[data-shortcut-target="item-container"][data-shortcut-target-selected="true"]'
                    ) as HTMLElement) ||
                    (document.querySelector('[data-shortcut-target="item-container"]') as HTMLElement);
                element?.focus();
            },
        ],
    ];

    useHotkeys(elementRef, shortcutHandlers);

    return { elementRef, selectAll };
};
