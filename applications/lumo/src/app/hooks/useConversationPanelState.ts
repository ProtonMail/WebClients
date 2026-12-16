import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { c } from 'ttag';

import type { RightPanelOptions } from '../providers/RightPanelProvider';
import { useRightPanel } from '../providers/RightPanelProvider';
import type { Attachment, Message } from '../types';

type PanelState = {
    type: 'sources' | 'files' | 'file-preview' | null;
    message?: Message;
    filterMessage?: Message;
    autoShowDriveBrowser?: boolean;
    /** Bumped on every Drive browser request so an already-open files panel remounts into the browser. */
    driveBrowserRequestId?: number;
    attachment?: Attachment;
};

export const useConversationPanelState = () => {
    const { open, close, motion } = useRightPanel();
    const [openPanel, setOpenPanel] = useState<PanelState>({ type: 'files' });

    const lastVisiblePanel = useRef(openPanel);
    useLayoutEffect(() => {
        if (motion !== 'closing') lastVisiblePanel.current = openPanel;
    }, [motion, openPanel]);
    const visiblePanel = motion === 'closing' ? lastVisiblePanel.current : openPanel;

    // TODO: check that this is needed in final version
    const getDrawerTitle = useMemo(() => {
        switch (visiblePanel.type) {
            case 'sources':
                return () => c('collider_2025:Title').t`Sources`;
            case 'files':
                return () => c('collider_2025:Title').t`Chat knowledge`;
            case 'file-preview':
                return () => c('collider_2025:Title').t`File preview`;
            default:
                return () => c('collider_2025:Title').t`Chat knowledge`;
        }
    }, [visiblePanel.type]);

    const handleOpenSources = useCallback(
        (message: Message) => {
            const isClosing = openPanel.type === 'sources' && openPanel.message?.id === message.id;
            setOpenPanel(isClosing ? { type: null } : { type: 'sources', message });
            if (isClosing) {
                close({ animate: true });
            } else {
                open({ animate: true });
            }
        },
        [open, close, openPanel.type, openPanel.message?.id]
    );

    const handleOpenFiles = useCallback(
        (message?: Message) => {
            if (message) {
                setOpenPanel({ type: 'files', filterMessage: message });
                open({ animate: true });
            } else if (openPanel.type === 'files' && !openPanel.filterMessage) {
                setOpenPanel({ type: null });
                close({ animate: true });
            } else {
                setOpenPanel({ type: 'files', filterMessage: undefined });
                open({ animate: true });
            }
        },
        [open, close, openPanel.type, openPanel.filterMessage]
    );

    const handleShowDriveBrowser = useCallback(() => {
        setOpenPanel((prev) => ({
            type: 'files',
            filterMessage: undefined,
            autoShowDriveBrowser: true,
            driveBrowserRequestId: (prev.driveBrowserRequestId ?? 0) + 1,
        }));
        open({ animate: true });
    }, [open]);

    /** Open the All files drawer without toggle semantics (e.g. back from artifact panel). */
    const handleShowFilesDrawer = useCallback(
        (options?: RightPanelOptions) => {
            setOpenPanel({ type: 'files', filterMessage: undefined });
            open(options);
        },
        [open]
    );

    const handleClosePanel = useCallback(() => {
        setOpenPanel({ type: 'files' });
        close({ animate: true });
    }, [close]);

    const handleOpenFilePreview = useCallback(
        (attachment: Attachment) => {
            setOpenPanel({ type: 'file-preview', attachment });
            open({ animate: true });
        },
        [open]
    );

    const handleClearFilter = useCallback(() => {
        setOpenPanel((prev) => {
            return prev.type === 'files' ? { type: 'files', filterMessage: undefined } : prev;
        });
    }, []);

    return {
        openPanel: visiblePanel,
        getDrawerTitle,
        handleOpenSources,
        handleOpenFiles,
        handleShowDriveBrowser,
        handleShowFilesDrawer,
        handleClosePanel,
        handleOpenFilePreview,
        handleClearFilter,
    };
};
