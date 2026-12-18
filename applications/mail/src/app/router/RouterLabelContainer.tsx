import { memo, useRef } from 'react';
import { Route, Switch, useLocation } from 'react-router-dom';

import { c } from 'ttag';

import { selectComposersCount } from '@proton/mail-composer/store/composers/composerSelectors';
import clsx from '@proton/utils/clsx';

import { MESSAGE_LIST_RATIO_KEY } from '../appBootLayout';
import { useCategoryFlagWatcher } from '../components/categoryView/useCategoryFlagWatcher';
import MailboxList from '../components/list/MailboxList';
import { ResizableWrapper } from '../components/list/ResizableWrapper';
import { ResizeHandlePosition } from '../components/list/ResizeHandle';
import { MailToolbar } from '../components/toolbar/MailToolbar';
import { ROUTE_ELEMENT } from '../constants';
import MailboxContainerPlaceholder from '../containers/mailbox/MailboxContainerPlaceholder';
import type { ElementsStructure } from '../hooks/mailbox/useElements';
import { useMailboxFocus } from '../hooks/mailbox/useMailboxFocus';
import type { MailboxHotkeysRefs } from '../hooks/mailbox/useMailboxHotkeys';
import { useMailboxHotkeys } from '../hooks/mailbox/useMailboxHotkeys';
import { useWelcomeFlag } from '../hooks/mailbox/useWelcomeFlag';
import { DEFAULT_MIN_WIDTH_OF_MAILBOX_LIST } from '../hooks/useResizableUtils';
import { selectElementID, selectLabelID, selectMessageID } from '../store/elements/elementsSelectors';
import { useMailSelector } from '../store/hooks';
import { RouterElementContainer } from './RouterElementContainer';
import { useMailboxLayoutProvider } from './components/MailboxLayoutContext';
import { HotkeyCommanderModal } from './hotkeyModals/HotkeyCommanderModal';
import { HotkeyDeleteAllModal } from './hotkeyModals/HotkeyDeleteAllModal';
import { HotkeyDeleteSelectionModal } from './hotkeyModals/HotkeyDeleteSelectionModal';
import { HotkeyMarkAllModal } from './hotkeyModals/HotkeyMarkAllModal';
import { HotkeySelectAllMoveModal } from './hotkeyModals/HotkeySelectAllMoveModal';
import type { MailboxActions, RouterNavigation } from './interface';
import { useUnreadCategoryCount } from './useUnreadCategoryCount';

interface Props {
    navigation: RouterNavigation;
    elementsData: ElementsStructure;
    actions: MailboxActions;
    hasRowMode?: boolean;
    onResizingChange?: (isResizing: boolean) => void;
}

const RouterLabelContainerComponent = ({
    navigation,
    elementsData,
    actions,
    hasRowMode = false,
    onResizingChange,
}: Props) => {
    useUnreadCategoryCount(elementsData);

    const elementID = useMailSelector(selectElementID);
    const labelID = useMailSelector(selectLabelID);
    const messageID = useMailSelector(selectMessageID);
    const { handleBack } = navigation;
    const { elementIDs, loading } = elementsData;
    const {
        handleElement,
        isMessageOpening,
        checkedIDs,
        selectedIDs,
        handleCheck,
        handleCheckOnlyOne,
        handleCheckRange,
        handleCheckAll,
    } = actions;

    const listRef = useRef<HTMLDivElement>(null);
    const location = useLocation();

    const {
        isColumnModeActive,
        isColumnLayoutPreferred,
        labelDropdownToggleRef,
        resizeAreaRef,
        moveDropdownToggleRef,
        scrollContainerRef,
    } = useMailboxLayoutProvider();

    const composersCount = useMailSelector(selectComposersCount);

    useCategoryFlagWatcher();

    const markAsRef = useRef<MailboxHotkeysRefs['markAsRef']['current']>(null);
    const moveAllRef = useRef<MailboxHotkeysRefs['moveAllRef']['current']>(null);
    const deleteAllRef = useRef<MailboxHotkeysRefs['deleteAllRef']['current']>(null);
    const deleteSelectionRef = useRef<MailboxHotkeysRefs['deleteSelectionRef']['current']>(null);
    const commanderRef = useRef<MailboxHotkeysRefs['commanderRef']['current']>(null);
    const welcomeFlag = useWelcomeFlag([labelID, selectedIDs.length]);

    const showList = isColumnModeActive || !elementID;
    const showContentPanel = isColumnModeActive || !!elementID;
    const showContentView = showContentPanel && !!elementID;
    const showRightPlaceholder = isColumnModeActive && (!elementID || !!checkedIDs.length);

    const { focusID, setFocusID, focusLastID, focusFirstID, focusNextID, focusPreviousID } = useMailboxFocus({
        showList,
        listRef,
        isComposerOpened: composersCount > 0,
        loading,
    });

    const { elementRef } = useMailboxHotkeys(
        {
            labelID,
            messageID,
            elementIDs,
            checkedIDs,
            selectedIDs,
            focusID,
            columnLayout: isColumnLayoutPreferred,
            isMessageOpening,
            location,
            labelDropdownToggleRefProps: labelDropdownToggleRef,
            moveDropdownToggleRefProps: moveDropdownToggleRef,
            markAsRef,
            moveAllRef,
            deleteAllRef,
            deleteSelectionRef,
            commanderRef,
        },
        {
            focusLastID,
            focusFirstID,
            focusNextID,
            focusPreviousID,
            handleBack,
            handleCheck,
            handleCheckOnlyOne,
            handleCheckRange,
            handleElement,
            handleCheckAll,
            setFocusID,
        }
    );

    const mailboxColumns = (
        <>
            <ResizableWrapper
                resizeHandlePosition={ResizeHandlePosition.RIGHT}
                containerRef={elementRef}
                maxRatio={0.5}
                // The MailboxList Toolbar is designed for 360px width
                minWidth={DEFAULT_MIN_WIDTH_OF_MAILBOX_LIST}
                defaultRatio={0.4}
                className="view-column-detail"
                resizeHandleRef={resizeAreaRef}
                persistKey={MESSAGE_LIST_RATIO_KEY}
                resizingDisabled={hasRowMode || !showContentPanel}
                onResizingChange={onResizingChange}
            >
                <MailboxList
                    actions={actions}
                    elementsData={elementsData}
                    listRef={listRef}
                    scrollContainerRef={scrollContainerRef}
                    noBorder={hasRowMode || !showContentPanel}
                    setFocusID={setFocusID}
                />
            </ResizableWrapper>

            <section
                className={clsx([
                    'view-column-detail flex flex-column flex-1 *:min-size-auto flex-nowrap relative',
                    !showContentPanel && 'hidden',
                    showContentView ? 'overflow-hidden' : 'overflow-auto',
                ])}
                aria-label={c('Info').t`Message view`}
            >
                {showRightPlaceholder && (
                    <MailboxContainerPlaceholder
                        showPlaceholder={showContentPanel}
                        welcomeFlag={welcomeFlag}
                        checkedIDs={checkedIDs}
                        handleCheckAll={handleCheckAll}
                    />
                )}
                <Switch>
                    <Route
                        path={ROUTE_ELEMENT}
                        render={() => <RouterElementContainer navigation={navigation} actions={actions} />}
                    />
                </Switch>
            </section>
        </>
    );

    // elementRef must include the toolbar so that hotkeys remain active when focus is on toolbar elements (e.g. SelectAll checkbox)
    return (
        <div
            ref={elementRef}
            tabIndex={-1}
            className="outline-none relative flex flex-column flex-1 flex-nowrap"
            data-testid="mailbox"
        >
            <MailToolbar placement="list" actions={actions} elementsData={elementsData} />
            <div className="flex flex-1 flex-nowrap">{mailboxColumns}</div>
            <HotkeyCommanderModal commanderRef={commanderRef} />
            <HotkeyMarkAllModal markAsRef={markAsRef} />
            <HotkeySelectAllMoveModal moveAllRef={moveAllRef} />
            <HotkeyDeleteAllModal deleteAllRef={deleteAllRef} />
            <HotkeyDeleteSelectionModal deleteSelectionRef={deleteSelectionRef} />
        </div>
    );
};

export const RouterLabelContainer = memo(RouterLabelContainerComponent);
