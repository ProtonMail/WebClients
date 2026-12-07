import type { ReactNode } from 'react';
import { memo, useCallback, useRef } from 'react';
import { useLocation } from 'react-router-dom';

import SidebarListItem from '@proton/components/components/sidebar/SidebarListItem';
import SidebarListItemContent from '@proton/components/components/sidebar/SidebarListItemContent';
import SidebarListItemContentIcon from '@proton/components/components/sidebar/SidebarListItemContentIcon';
import SidebarListItemLink from '@proton/components/components/sidebar/SidebarListItemLink';
import useItemsDroppable from '@proton/components/containers/items/useItemsDroppable';
import useEventManager from '@proton/components/hooks/useEventManager';
import { useIsNgc } from '@proton/components/hooks/useIsNgc';
import type { HotkeyTuple } from '@proton/hooks/useHotkeys';
import { useHotkeys } from '@proton/hooks/useHotkeys';
import useLoading from '@proton/hooks/useLoading';
import type { IconComponent } from '@proton/icons/component';
import type { IconSize } from '@proton/icons/types';
import { useMailSettings } from '@proton/mail/store/mailSettings/hooks';
import { MAILBOX_LABEL_IDS } from '@proton/shared/lib/constants';
import { wait } from '@proton/shared/lib/helpers/promise';
import { CUSTOM_VIEWS, LABEL_IDS_TO_HUMAN } from '@proton/shared/lib/mail/constants';
import clsx from '@proton/utils/clsx';
import isTruthy from '@proton/utils/isTruthy';
import noop from '@proton/utils/noop';

import { useCheckAllRef } from '../../containers/CheckAllRefProvider';
import { shouldDisplayTotal } from '../../helpers/labels';
import { setCategoryInUrl } from '../../helpers/mailboxUrl';
import type { MoveParams } from '../../hooks/actions/applyLocation/interface';
import type { ApplyLabelsParams } from '../../hooks/actions/label/interface';
import { useGetElementsFromIDs } from '../../hooks/mailbox/useElements';
import { useSelectAll } from '../../hooks/useSelectAll';
import { selectLabelID } from '../../store/elements/elementsSelectors';
import { useMailSelector } from '../../store/hooks';
import { useCategoriesView } from '../categoryView/useCategoriesView';
import LocationAside from './LocationAside';

import './SidebarItem.scss';

const NO_DROP_SET: Set<string> = new Set([
    MAILBOX_LABEL_IDS.ALL_MAIL,
    MAILBOX_LABEL_IDS.ALMOST_ALL_MAIL,
    MAILBOX_LABEL_IDS.ALL_DRAFTS,
    MAILBOX_LABEL_IDS.ALL_SENT,
    MAILBOX_LABEL_IDS.SCHEDULED,
    MAILBOX_LABEL_IDS.SNOOZED,
    MAILBOX_LABEL_IDS.OUTBOX,
    MAILBOX_LABEL_IDS.SOFT_DELETED,
]);

const defaultShortcutHandlers: HotkeyTuple[] = [];

interface Props {
    labelID: string;
    isFolder: boolean;
    isLabel?: boolean;
    hideCountOnHover?: boolean;
    icon?: IconComponent;
    iconSize?: IconSize;
    text: string;
    shortcutText?: string;
    content?: ReactNode;
    /** Shown after the title, pushed to the right, and left out when the sidebar is collapsed */
    badge?: ReactNode;
    itemOptions?: ReactNode;
    color?: string;
    unreadCount?: number;
    totalMessagesCount?: number;
    shortcutHandlers?: HotkeyTuple[];
    onFocus?: (id: string) => void;
    isOptionDropdownOpened?: boolean;
    id?: string;
    collapsed?: boolean;
    moveToFolder: (params: MoveParams) => void;
    applyLabels: (params: ApplyLabelsParams) => void;
    className?: string;
    onClickCallback?: () => void;
    hideSpinner?: boolean;
}

const SidebarItem = ({
    labelID,
    icon: Icon,
    iconSize,
    text,
    shortcutText,
    content = text,
    badge,
    itemOptions,
    color,
    isFolder,
    isLabel,
    hideCountOnHover = true,
    unreadCount,
    totalMessagesCount = 0,
    shortcutHandlers = defaultShortcutHandlers,
    onFocus = noop,
    id,
    isOptionDropdownOpened,
    collapsed = false,
    moveToFolder,
    applyLabels,
    className,
    onClickCallback,
    hideSpinner = false,
}: Props) => {
    const { call } = useEventManager();
    const location = useLocation();
    const [{ Shortcuts }] = useMailSettings();
    const getElementsFromIDs = useGetElementsFromIDs();
    const { selectAll } = useSelectAll({ labelID });
    const { checkAllRef } = useCheckAllRef();

    const paramsLabelID = useMailSelector(selectLabelID);

    const [refreshing, withRefreshing] = useLoading(false);

    const { isCategoryViewEnabled } = useCategoriesView();

    const humanID = LABEL_IDS_TO_HUMAN[labelID as MAILBOX_LABEL_IDS] ?? labelID;

    let link = `/${humanID}`;
    if (labelID === MAILBOX_LABEL_IDS.INBOX && isCategoryViewEnabled) {
        // We want to redirect to /inbox#category=primary when categories are enabled
        link = setCategoryInUrl(MAILBOX_LABEL_IDS.CATEGORY_DEFAULT);
    }

    const needsTotalDisplay = shouldDisplayTotal(labelID);

    const handleClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
        const currentUrl = location.pathname + location.hash;

        if (currentUrl === link) {
            event.preventDefault();
            if (!refreshing) {
                void withRefreshing(Promise.all([call('User'), wait(1000)]));
            }
        }

        onClickCallback?.();
    };

    const handleRefresh = () => {
        void withRefreshing(Promise.all([call('User'), wait(1000)]));
    };

    // Excludes current label and all custom views as drop targets.
    const dragFilter = useCallback(() => {
        const customViewLabelIDs = Object.entries(CUSTOM_VIEWS).map(([, view]) => {
            return view.label.toString();
        });
        return !(labelID === paramsLabelID) && !NO_DROP_SET.has(labelID) && !customViewLabelIDs.includes(labelID);
    }, [paramsLabelID, labelID]);

    const dropCallback = useCallback(
        (itemIDs: string[]) => {
            const elements = getElementsFromIDs(itemIDs);

            if (dragFilter()) {
                if (isFolder) {
                    void moveToFolder({
                        elements,
                        sourceLabelID: paramsLabelID,
                        destinationLabelID: labelID,
                        selectAll,
                        onCheckAll: checkAllRef?.current ? checkAllRef.current : undefined,
                    });
                } else {
                    void applyLabels({
                        elements,
                        changes: { [labelID]: true },
                        labelID: paramsLabelID,
                        selectAll,
                        onCheckAll: checkAllRef?.current ? checkAllRef.current : undefined,
                        destinationLabelID: labelID,
                    });
                }
            }
        },
        // eslint-disable-next-line react-hooks/exhaustive-deps -- autofix-eslint-1E6B59
        [applyLabels, dragFilter, checkAllRef, paramsLabelID, getElementsFromIDs, isFolder, labelID, selectAll]
    );

    const { dragOver, dragProps, handleDrop } = useItemsDroppable(dragFilter, isFolder ? 'move' : 'link', dropCallback);

    const elementRef = useRef<HTMLAnchorElement>(null);
    useHotkeys(elementRef, shortcutHandlers);

    const tooltipText = text;
    const titleText = shortcutText !== undefined && Shortcuts ? `${text} ${shortcutText}` : text;

    const isNgc = useIsNgc();

    return (
        <SidebarListItem
            className={clsx([
                dragOver && 'navigation__dragover',
                'group-hover-hide-container group-hover-opacity-container',
                className,
            ])}
            data-testid={`sidebar-label:${text}`}
        >
            <SidebarListItemLink
                title={tooltipText}
                to={link}
                onClick={handleClick}
                isActive={(match, location) => {
                    if (labelID === MAILBOX_LABEL_IDS.ALL_MAIL || labelID === MAILBOX_LABEL_IDS.ALMOST_ALL_MAIL) {
                        return (
                            location.pathname.startsWith(`/${LABEL_IDS_TO_HUMAN[MAILBOX_LABEL_IDS.ALL_MAIL]}`) ||
                            location.pathname.startsWith(`/${LABEL_IDS_TO_HUMAN[MAILBOX_LABEL_IDS.ALMOST_ALL_MAIL]}`)
                        );
                    }

                    return !!match;
                }}
                {...dragProps}
                onDrop={handleDrop}
                ref={elementRef}
                data-testid={`navigation-link:${humanID}`}
                data-shortcut-target={['navigation-link', id].filter(isTruthy).join(' ')}
                onFocus={() => onFocus(id || '')}
            >
                <SidebarListItemContent
                    collapsed={collapsed}
                    left={
                        Icon ? (
                            <SidebarListItemContentIcon
                                icon={Icon}
                                color={color}
                                size={iconSize}
                                className={clsx([
                                    collapsed && 'flex mx-auto',
                                    isLabel && 'navigation-icon--fixAliasing',
                                ])}
                            />
                        ) : undefined
                    }
                    right={
                        <LocationAside
                            labelID={labelID}
                            unreadCount={needsTotalDisplay ? totalMessagesCount : unreadCount}
                            weak={labelID !== MAILBOX_LABEL_IDS.INBOX || isNgc}
                            refreshing={refreshing}
                            onRefresh={handleRefresh}
                            shouldDisplayTotal={needsTotalDisplay}
                            hideCountOnHover={hideCountOnHover}
                            itemOptions={itemOptions}
                            isOptionDropdownOpened={isOptionDropdownOpened}
                            collapsed={collapsed}
                            hideSpinner={hideSpinner}
                        />
                    }
                >
                    <span
                        className={clsx('text-ellipsis', collapsed && 'sr-only')}
                        title={collapsed ? undefined : titleText}
                    >
                        {content}
                    </span>
                    {badge && !collapsed && <span className="ml-auto flex shrink-0">{badge}</span>}
                </SidebarListItemContent>
            </SidebarListItemLink>
        </SidebarListItem>
    );
};

export default memo(SidebarItem);
