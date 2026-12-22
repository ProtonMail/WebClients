import React, { useEffect, useState } from 'react';

import { clsx } from 'clsx';
import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import { Button } from '@proton/atoms/Button/Button';
import type { RefObjectReact18Compat } from '@proton/atoms/helpers/RefObjectReact18Compat';
import { IcBrandProtonDrive } from '@proton/icons/icons/IcBrandProtonDrive';
import { DRIVE_SHORT_APP_NAME, LUMO_SHORT_APP_NAME } from '@proton/shared/lib/constants';

import { useAutoRetrievedAttachments, useFilteredFiles } from '../../../hooks';
import type { DriveNode } from '../../../hooks/useDriveSDK';
import { useIsGuest } from '../../../providers/IsGuestProvider';
import { useLumoDispatch, useLumoSelector } from '../../../redux/hooks';
import { selectContextFilters, selectSpaceByIdOptional } from '../../../redux/selectors';
import { addContextFilter, removeContextFilter } from '../../../redux/slices/contextFilters';
import { locallyDeleteAttachmentFromLocalRequest } from '../../../redux/slices/core/attachments';
import type { Attachment, Message } from '../../../types';
import { getProjectInfo } from '../../../types';
import { getMimeTypeFromExtension } from '../../../util/filetypes';
import { dedupeAttachmentsByDocumentKey, getAttachmentDocumentKey } from '../../../util/resolveProjectFiles';
import { useExcelSheetSelection } from '../../Composer/ExcelSheetSelectionModal';
import { useFileHandling } from '../../Composer/hooks/useFileHandling';
import type { ConversationArtifactDrawerEntry } from '../../Conversation/artifact/conversationArtifactDrawerList';
import { KnowledgeBaseGuestDriveUpsell } from '../../Guest/KnowledgeBaseGuestDriveUpsell';
import { LumoIcon } from '../../LumoIcon/LumoIcon';
import { FilePreviewPanel } from '../Common/FilePreviewPanel';
import { DriveBrowser } from '../DriveBrowser';
import { ContextUsageBreakdown } from './ContextUsageBreakdown';
import { KnowledgeBaseArtifactsSection } from './KnowledgeBaseArtifactsSection';
import { KnowledgeBaseFileItem } from './KnowledgeBaseFileItem';
import { EmptyStateWithUpload } from './components';

import './KnowledgeBasePanel.scss';

const MEDIUM_SCREEN_BREAK = 1024;

// ---------------------------------------------------------------------------
// Responsive breakpoint hook
// ---------------------------------------------------------------------------

const useMediumScreen = () => {
    const [isMediumScreen, setIsMediumScreen] = useState(() => {
        if (typeof window !== 'undefined') {
            return window.innerWidth <= MEDIUM_SCREEN_BREAK;
        }
        return false;
    });

    useEffect(() => {
        const handleResize = () => setIsMediumScreen(window.innerWidth <= MEDIUM_SCREEN_BREAK);
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    return isMediumScreen;
};

// ---------------------------------------------------------------------------
// Section sub-components
// ---------------------------------------------------------------------------

interface FileViewHandler {
    (file: any, fullAttachment: any, e: React.MouseEvent): void;
}

interface FilteredFilesContentProps {
    allFiles: any[];
    contextFilters: any[];
    onView: FileViewHandler;
    onExclude: (file: any) => void;
    onInclude: (file: any) => void;
}

const FilteredFilesContent = ({
    allFiles,
    contextFilters,
    onView,
    onExclude,
    onInclude,
}: FilteredFilesContentProps) => {
    const autoRetrievedFiles = allFiles.filter((f) => f.autoRetrieved);
    const autoRetrievedKeys = new Set(autoRetrievedFiles.map((f) => getAttachmentDocumentKey(f)));
    const manualFiles = allFiles.filter((f) => !f.autoRetrieved && !autoRetrievedKeys.has(getAttachmentDocumentKey(f)));

    const isExcluded = (f: any) => {
        const filter = contextFilters.find((cf: any) => cf.messageId === f.messageId);
        return filter ? filter.excludedFiles.includes(f.filename) : false;
    };

    const activeAutoFiles = autoRetrievedFiles.filter((f) => !isExcluded(f));
    const excludedAutoFiles = autoRetrievedFiles.filter((f) => isExcluded(f));

    return (
        <>
            {autoRetrievedFiles.length > 0 && (
                <div className="w-full mb-4">
                    <h3 className="lumo-title-small">
                        {c('collider_2025: Info').t`Project knowledge`}
                        <span className="ml-1.5 lumo-body-medium lumo-color-glyph-mid">{activeAutoFiles.length}</span>
                    </h3>
                    <p className="my-1.5 lumo-body-small lumo-color-glyph-mid">
                        {c('collider_2025: Info').t`Files automatically retrieved based on your question.`}
                    </p>

                    {activeAutoFiles.map((file) => (
                        <KnowledgeBaseFileItem
                            key={`${file.messageId}-${file.id}`}
                            file={file}
                            onView={onView}
                            isActive={true}
                            onExclude={() => onExclude(file)}
                        />
                    ))}

                    {excludedAutoFiles.length > 0 && (
                        <div className="mt-3">
                            <h4 className="mb-2 lumo-label-small lumo-color-glyph-mid">
                                {c('collider_2025: Info').t`Removed from future questions`}
                            </h4>
                            {excludedAutoFiles.map((file) => (
                                <KnowledgeBaseFileItem
                                    key={`${file.messageId}-${file.id}`}
                                    file={file}
                                    onView={onView}
                                    isActive={false}
                                    onInclude={() => onInclude(file)}
                                />
                            ))}
                        </div>
                    )}
                </div>
            )}

            {manualFiles.length > 0 && (
                <div className="w-full mb-6">
                    <h3 className="flex flex-nowrap items-center gap-2 lumo-title-small">
                        <LumoIcon aria-hidden name="File" size={16} />
                        {c('collider_2025: Info').t`Attached Files`}
                        <span className="ml-1.5 lumo-body-medium lumo-color-glyph-mid">{manualFiles.length}</span>
                    </h3>
                    {manualFiles.map((file) => (
                        <KnowledgeBaseFileItem
                            key={`${file.messageId}-${file.id}`}
                            file={file}
                            onView={onView}
                            isActive={true}
                            readonly={true}
                        />
                    ))}
                </div>
            )}
        </>
    );
};

interface RetrievedKnowledgeSectionProps {
    activeAutoRetrieved: any[];
    onView: FileViewHandler;
    onExclude: (file: any) => void;
}

const RetrievedKnowledgeSection = ({ activeAutoRetrieved, onView, onExclude }: RetrievedKnowledgeSectionProps) => (
    <div className="w-full mb-4">
        <h3 className="lumo-title-small">
            {c('collider_2025: Info').t`Project knowledge`}
            <span className="ml-1.5 lumo-body-medium lumo-color-glyph-mid">{activeAutoRetrieved.length}</span>
        </h3>

        {activeAutoRetrieved.length === 0 ? (
            <p className="my-1.5 lumo-body-small lumo-color-glyph-mid">
                {c('collider_2025: Info').t`Relevant files will be automatically retrieved based on your questions.`}
            </p>
        ) : (
            <>
                <p className="my-1.5 lumo-body-small lumo-color-glyph-mid">
                    {c('collider_2025: Info').t`Files automatically retrieved based on your questions.`}
                </p>
                {activeAutoRetrieved.map((attachment) => (
                    <KnowledgeBaseFileItem
                        key={attachment.id}
                        file={attachment}
                        onView={onView}
                        isActive={true}
                        onExclude={() => onExclude(attachment)}
                    />
                ))}
            </>
        )}
    </div>
);

interface ManualAttachmentsSectionProps {
    currentAttachments: Attachment[];
    activeHistoricalFiles: any[];
    onView: FileViewHandler;
    onViewFile?: (attachment: any) => void;
    onRemove: (id: string) => void;
    onExclude: (file: any) => void;
}

const ManualAttachmentsSection = ({
    currentAttachments,
    activeHistoricalFiles,
    onView,
    onViewFile,
    onRemove,
    onExclude,
}: ManualAttachmentsSectionProps) => {
    const nonAutoRetrievedCurrentAttachments = currentAttachments.filter((a) => !a.autoRetrieved);
    const totalManual = nonAutoRetrievedCurrentAttachments.length + activeHistoricalFiles.length;

    if (totalManual === 0) return null;

    return (
        <div className="w-full mb-4">
            <h3 className="lumo-title-small">
                {c('collider_2025: Info').t`Attached files`}
                <span className="ml-1.5 lumo-body-medium lumo-color-glyph-mid">{totalManual}</span>
            </h3>
            <p className="my-1.5 lumo-body-small lumo-color-glyph-mid">
                {c('collider_2025: Info').t`These files are referred to in the conversation.`}
            </p>

            {nonAutoRetrievedCurrentAttachments.map((attachment) => (
                <KnowledgeBaseFileItem
                    key={attachment.id}
                    file={attachment}
                    onView={(file, fullAttachment) => onViewFile && onViewFile(fullAttachment)}
                    onRemove={onRemove}
                    isActive={true}
                    showToggle={false}
                />
            ))}

            {activeHistoricalFiles.map((file) => (
                <KnowledgeBaseFileItem
                    key={`${file.messageId}-${file.id}`}
                    file={file}
                    onView={onView}
                    onExclude={() => onExclude(file)}
                    isActive={true}
                />
            ))}
        </div>
    );
};

interface CompactedFilesSectionProps {
    compactedHistoricalFiles: any[];
    compactedAutoRetrieved: any[];
    onView: FileViewHandler;
}

const CompactedFilesSection = ({
    compactedHistoricalFiles,
    compactedAutoRetrieved,
    onView,
}: CompactedFilesSectionProps) => {
    const compactedFiles = React.useMemo(
        () => dedupeAttachmentsByDocumentKey([...compactedHistoricalFiles, ...compactedAutoRetrieved], true),
        [compactedHistoricalFiles, compactedAutoRetrieved]
    );

    if (compactedFiles.length === 0) return null;

    return (
        <div className="w-full mb-4">
            <h3 className="lumo-title-small">
                {c('collider_2025: Info').t`Removed when chat was shortened`}
                <span className="ml-1.5 lumo-body-medium lumo-color-glyph-mid">{compactedFiles.length}</span>
            </h3>
            <p className="my-1.5 lumo-body-small lumo-color-glyph-mid">
                {c('collider_2025: Info')
                    .t`These files belonged to summarized messages and are no longer sent to the model.`}
            </p>

            {compactedFiles.map((file) => (
                <KnowledgeBaseFileItem
                    key={`compacted-${'messageId' in file ? file.messageId : 'auto'}-${file.id}`}
                    file={file}
                    onView={onView}
                    isActive={false}
                    readonly
                    showToggle={false}
                />
            ))}
        </div>
    );
};

interface ExcludedFilesSectionProps {
    excludedAutoRetrieved: any[];
    unusedHistoricalFiles: any[];
    onView: FileViewHandler;
    onInclude: (file: any) => void;
}

const ExcludedFilesSection = ({
    excludedAutoRetrieved,
    unusedHistoricalFiles,
    onView,
    onInclude,
}: ExcludedFilesSectionProps) => {
    const totalExcluded = excludedAutoRetrieved.length + unusedHistoricalFiles.length;
    if (totalExcluded === 0) return null;

    return (
        <div className="w-full mb-4">
            <h3 className="lumo-title-small">
                {c('collider_2025: Info').t`Excluded`}
                <span className="ml-1.5 lumo-body-medium lumo-color-glyph-mid">{totalExcluded}</span>
            </h3>
            <p className="my-1.5 lumo-body-small lumo-color-glyph-mid">
                {c('collider_2025: Info').t`These files are no longer referred to in this conversation.`}
            </p>
            {excludedAutoRetrieved.map((attachment) => (
                <KnowledgeBaseFileItem
                    key={attachment.id}
                    file={attachment}
                    onView={onView}
                    isActive={false}
                    onInclude={() => onInclude(attachment)}
                />
            ))}
            {unusedHistoricalFiles.map((file) => (
                <KnowledgeBaseFileItem
                    key={`${file.messageId}-${file.id}`}
                    file={file}
                    onView={onView}
                    onInclude={() => onInclude(file)}
                    isActive={false}
                />
            ))}
        </div>
    );
};

// ---------------------------------------------------------------------------
// FilesPanel
// ---------------------------------------------------------------------------

interface KnowledgeBasePanelProps {
    messageChain: Message[];
    filesContainerRef: RefObjectReact18Compat<HTMLDivElement>;
    onClose: () => void;
    isModal: boolean;
    onViewFile?: (attachment: any) => void;
    currentAttachments?: Attachment[];
    filterMessage?: Message;
    onClearFilter?: () => void;
    initialShowDriveBrowser?: boolean;
    spaceId?: string;
    drawerArtifacts?: ConversationArtifactDrawerEntry[];
    onOpenArtifact?: (artifactId: string) => void;
    title?: string;
    headerActions?: React.ReactNode;
    /** Additional sections below the existing knowledge-base file list. */
    children?: React.ReactNode;
}

export const KnowledgeBasePanel = ({
    messageChain,
    filesContainerRef,
    onClose,
    isModal,
    onViewFile,
    currentAttachments = [],
    filterMessage,
    onClearFilter,
    initialShowDriveBrowser = false,
    spaceId,
    drawerArtifacts = [],
    onOpenArtifact,
    title,
    headerActions,
    children,
}: KnowledgeBasePanelProps) => {
    const dispatch = useLumoDispatch();
    const { createNotification } = useNotifications();
    const contextFilters = useLumoSelector(selectContextFilters);

    const [showDriveBrowser, setShowDriveBrowser] = useState(initialShowDriveBrowser);
    const [showKnowledgeExplanation, setShowKnowledgeExplanation] = useState(false);
    const [previewFile, setPreviewFile] = useState<Attachment | null>(null);
    const { requestSheetSelection: handleSelectExcelSheets, modal: excelSheetSelectionModal } =
        useExcelSheetSelection();

    const { handleLocalFileProcessing, handleDeleteAttachment } = useFileHandling({
        messageChain,
        spaceId,
        onSelectExcelSheets: handleSelectExcelSheets,
        notifyOnSuccess: true,
    });

    const { allFiles, activeHistoricalFiles, unusedHistoricalFiles, compactedHistoricalFiles } = useFilteredFiles(
        messageChain,
        currentAttachments,
        filterMessage
    );

    const space = useLumoSelector(selectSpaceByIdOptional(spaceId));
    const { linkedDriveFolder } = getProjectInfo(space);

    const { autoRetrievedAttachments, activeAutoRetrieved, excludedAutoRetrieved, compactedAutoRetrieved } =
        useAutoRetrievedAttachments(messageChain);

    const handleIncludeHistoricalFile = (file: any) => {
        dispatch(removeContextFilter({ messageId: file.messageId, filename: file.filename }));
    };

    const handleExcludeHistoricalFile = (file: any) => {
        dispatch(addContextFilter({ messageId: file.messageId, filename: file.filename }));
    };

    const handleDriveFileSelect = React.useCallback(
        async (file: DriveNode, content: Uint8Array<ArrayBuffer>) => {
            try {
                const mimeType = file.mediaType || getMimeTypeFromExtension(file.name);
                const fileObject = new File([new Blob([content], { type: mimeType })], file.name, {
                    type: mimeType,
                    lastModified: file.modifiedTime?.getTime() || Date.now(),
                });

                console.log(
                    `Processing downloaded Drive file: ${file.name} (${(content.length / 1024 / 1024).toFixed(2)} MB)`
                );

                await handleLocalFileProcessing(fileObject);
            } catch (error) {
                console.error('Failed to process downloaded Drive file:', error);
                createNotification({
                    text: c('collider_2025: Error').t`Failed to process ${DRIVE_SHORT_APP_NAME} file: ${file.name}`,
                    type: 'error',
                });
            }
        },
        [createNotification, handleLocalFileProcessing]
    );

    const handleDriveError = React.useCallback((error: Error) => {
        console.error('Drive browser error:', error);
    }, []);

    const handleFileClick: FileViewHandler = (file, fullAttachment, e) => {
        e.preventDefault();
        if (fullAttachment) {
            setPreviewFile(fullAttachment);
        }
    };

    const isGuest = useIsGuest();
    const isMediumScreen = useMediumScreen();

    const panelClassName = clsx('files-panel h-full', {
        'w-full modal-files-panel': isModal,
        'w-1/2 pt-2 pr-4 pb-6': !isModal && isMediumScreen,
        'w-1/3 pt-2 pr-4 pb-6': !isModal && !isMediumScreen,
    });

    if (previewFile) {
        return (
            <>
                <div className={panelClassName} ref={filesContainerRef}>
                    <div
                        className={clsx('files-panel-content w-full h-full', {
                            'radius-16 lumo-bg-panel-elevated lumo-elevation-4': !isModal,
                        })}
                    >
                        <FilePreviewPanel
                            attachment={previewFile}
                            spaceId={spaceId}
                            onBack={() => setPreviewFile(null)}
                            onClose={onClose}
                        />
                    </div>
                </div>
                {excelSheetSelectionModal}
            </>
        );
    }

    if (showDriveBrowser) {
        if (isGuest) {
            return (
                <KnowledgeBaseGuestDriveUpsell
                    filesContainerRef={filesContainerRef}
                    isModal={isModal}
                    isMediumScreen={isMediumScreen}
                    onBack={!initialShowDriveBrowser ? () => setShowDriveBrowser(false) : undefined}
                    onClose={onClose}
                />
            );
        }

        return (
            <>
                <div className={panelClassName} ref={filesContainerRef}>
                    <div
                        className={clsx('w-full h-full relative', {
                            'rounded-none shadow-none': isModal,
                            'files-panel-content flex flex-column flex-nowrap radius-16 lumo-bg-panel-elevated lumo-elevation-4':
                                !isModal,
                        })}
                    >
                        <DriveBrowser
                            onFileSelect={handleDriveFileSelect}
                            onError={handleDriveError}
                            onClose={onClose}
                            onBack={() => setShowDriveBrowser(false)}
                            autoRefreshInterval={0}
                            initialShowDriveBrowser={initialShowDriveBrowser}
                            existingFiles={[...allFiles, ...currentAttachments].map((file) => ({
                                filename: file.filename,
                                rawBytes: file.rawBytes,
                            }))}
                        />
                    </div>
                </div>
                {excelSheetSelectionModal}
            </>
        );
    }

    const isEmpty =
        allFiles.length === 0 &&
        currentAttachments.length === 0 &&
        autoRetrievedAttachments.length === 0 &&
        drawerArtifacts.length === 0 &&
        !linkedDriveFolder &&
        !children;

    const indicatorIconName = showKnowledgeExplanation ? 'ChevronUp' : 'ChevronDown';

    return (
        <>
            <div className={panelClassName} ref={filesContainerRef}>
                <div
                    className={clsx('files-panel-content flex flex-column flex-nowrap w-full h-full p-5', {
                        'radius-16 lumo-bg-panel-elevated lumo-elevation-4': !isModal,
                    })}
                >
                    {/* Header */}
                    <div className="shrink-0 mb-4">
                        <div className="flex flex-nowrap items-start gap-2 min-w-0">
                            <div className="flex flex-wrap flex-1 items-center gap-2 min-w-0">
                                <h2
                                    dir={title ? 'auto' : undefined}
                                    className={
                                        title
                                            ? 'flex-1 min-w-0 m-0 overflow-hidden lumo-title-medium text-ellipsis whitespace-nowrap'
                                            : 'files-panel-header-text flex-auto min-w-0 m-0 lumo-title-medium'
                                    }
                                >
                                    {title ?? c('collider_2025: Info').t`All files in this chat`}
                                </h2>

                                {headerActions ??
                                    (!linkedDriveFolder && !isEmpty && (
                                        <Button
                                            size="tiny"
                                            shape="outline"
                                            onClick={() => setShowDriveBrowser(true)}
                                            className="flex flex-nowrap shrink-0 items-center gap-2 max-w-full"
                                            title={c('collider_2025: KBActionTitle')
                                                .t`Add from ${DRIVE_SHORT_APP_NAME}`}
                                        >
                                            <IcBrandProtonDrive className="shrink-0" size={4} />
                                            <span className="files-panel-header-text min-w-0 lumo-body-small">
                                                {c('collider_2025: KBAction').t`Add from ${DRIVE_SHORT_APP_NAME}`}
                                            </span>
                                        </Button>
                                    ))}
                            </div>

                            <Button icon className="shrink-0" size="small" shape="ghost" onClick={onClose}>
                                <LumoIcon name="X" size={16} />
                            </Button>
                        </div>
                    </div>

                    {/* Filter chip */}
                    {filterMessage && onClearFilter && (
                        <div className="shrink-0 mb-4 flex flex-row items-center gap-2">
                            <Button
                                size="small"
                                shape="solid"
                                icon={true}
                                onClick={onClearFilter}
                                className="p-2 -mr-1 shrink-0 inline-flex items-center gap-2"
                                title={c('collider_2025: Info').t`Show all files`}
                            >
                                <LumoIcon name="X" width={12} height={12} />
                                <span className="lumo-body-small">{c('collider_2025: Info')
                                    .t`Remove message filter`}</span>
                            </Button>
                        </div>
                    )}

                    {/* File list */}
                    <div className="flex-1 min-h-0 min-w-0 overflow-y-auto overflow-x-hidden">
                        {filterMessage ? (
                            <FilteredFilesContent
                                allFiles={allFiles}
                                contextFilters={contextFilters}
                                onView={handleFileClick}
                                onExclude={handleExcludeHistoricalFile}
                                onInclude={handleIncludeHistoricalFile}
                            />
                        ) : (
                            <>
                                {onOpenArtifact && drawerArtifacts.length > 0 && (
                                    <KnowledgeBaseArtifactsSection
                                        artifacts={drawerArtifacts}
                                        onOpenArtifact={onOpenArtifact}
                                    />
                                )}

                                {(linkedDriveFolder || autoRetrievedAttachments.length > 0) && (
                                    <RetrievedKnowledgeSection
                                        activeAutoRetrieved={activeAutoRetrieved}
                                        onView={handleFileClick}
                                        onExclude={handleExcludeHistoricalFile}
                                    />
                                )}

                                <ManualAttachmentsSection
                                    currentAttachments={currentAttachments}
                                    activeHistoricalFiles={activeHistoricalFiles}
                                    onView={handleFileClick}
                                    onViewFile={onViewFile}
                                    onRemove={
                                        isGuest
                                            ? handleDeleteAttachment
                                            : (id) => dispatch(locallyDeleteAttachmentFromLocalRequest(id))
                                    }
                                    onExclude={handleExcludeHistoricalFile}
                                />

                                <CompactedFilesSection
                                    compactedHistoricalFiles={compactedHistoricalFiles}
                                    compactedAutoRetrieved={compactedAutoRetrieved}
                                    onView={handleFileClick}
                                />

                                <ExcludedFilesSection
                                    excludedAutoRetrieved={excludedAutoRetrieved}
                                    unusedHistoricalFiles={unusedHistoricalFiles}
                                    onView={handleFileClick}
                                    onInclude={handleIncludeHistoricalFile}
                                />
                            </>
                        )}

                        {isEmpty && (
                            <EmptyStateWithUpload
                                className={children ? 'h-auto mb-6 py-6' : undefined}
                                messageChain={messageChain}
                                onShowDriveBrowser={() => setShowDriveBrowser(true)}
                                spaceId={spaceId}
                            />
                        )}

                        {children}
                    </div>

                    {/* Context usage breakdown — pinned to bottom, hidden in filter mode */}
                    {!filterMessage && (
                        <div className="shrink-0 mt-2 overflow-hidden border radius-12">
                            <button
                                type="button"
                                className="flex flex-row items-center gap-2 cursor-pointer p-3 w-full"
                                onClick={() => setShowKnowledgeExplanation(!showKnowledgeExplanation)}
                                aria-expanded={showKnowledgeExplanation}
                            >
                                <LumoIcon name="Info" className="shrink-0 lumo-color-glyph-mid" />
                                <h4 className="flex-1 m-0 lumo-label-small text-left">
                                    {c('collider_2025: Info').t`Context usage for this conversation`}
                                </h4>
                                <LumoIcon name={indicatorIconName} size={4} className="shrink-0 lumo-color-glyph-mid" />
                            </button>

                            {showKnowledgeExplanation && (
                                <p className="m-0 px-3 pb-2 lumo-body-small lumo-color-glyph-mid">
                                    {c('collider_2025: Info')
                                        .t`${LUMO_SHORT_APP_NAME} can process a limited amount of information per conversation. This shows what's currently using that space. When it fills up, older messages are summarized — not deleted — so you can keep chatting. Your full chat history stays in the conversation.`}
                                </p>
                            )}

                            <div className="px-3 pb-3">
                                <ContextUsageBreakdown
                                    spaceId={spaceId}
                                    messageChain={messageChain}
                                    contextFilters={contextFilters}
                                    currentAttachments={currentAttachments}
                                    showDetails={showKnowledgeExplanation}
                                />
                            </div>
                        </div>
                    )}
                </div>
            </div>
            {excelSheetSelectionModal}
        </>
    );
};
