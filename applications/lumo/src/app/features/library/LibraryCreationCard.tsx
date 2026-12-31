import { memo, useMemo } from 'react';

import { c } from 'ttag';

import { dateLocale } from '@proton/shared/lib/i18n';

import { ArtifactExportOverlay } from '../../components/Conversation/artifact/ArtifactExportOverlay';
import { getArtifactSourceDownloadMimeType } from '../../components/Conversation/artifact/artifactSourceDownload';
import type { ArtifactSourceDownloadFile } from '../../components/Conversation/artifact/artifactSourceDownload';
import { getLanguageFromExtension } from '../../components/Conversation/artifact/parseArtifacts';
import type { ParsedArtifact } from '../../components/Conversation/artifact/parseArtifacts';
import { useArtifactFileActions } from '../../components/Conversation/artifact/useArtifactFileActions';
import { useLumoNavigate } from '../../hooks/useLumoNavigate';
import { useLumoSelector } from '../../redux/hooks';
import { selectAttachmentByIdOptional } from '../../redux/selectors';
import { attachmentDataCache } from '../../services/attachmentDataCache';
import { getConversationDisplayTitle } from '../../util/conversationTitle';
import { looksLikeDeckJson } from '../../util/slides/deckContent';
import { LibraryCreationMenu } from './LibraryCreationMenu';
import { LibraryCreationThumbnail } from './LibraryCreationThumbnail';
import type { LibraryCreationEntry } from './libraryCreations';

interface Props {
    entry: LibraryCreationEntry;
}

// Memoized: entries keep their identity while unchanged (see useLibraryCreationEntries).
export const LibraryCreationCard = memo(function LibraryCreationCard({ entry }: Props) {
    const navigate = useLumoNavigate();
    const attachment = useLumoSelector(selectAttachmentByIdOptional(entry.item.localId));
    const meta = attachment?.generatedArtifactAsset;
    const bytes = attachment?.data ?? attachmentDataCache.getData(entry.item.localId);
    const content = useMemo(() => {
        return bytes ? new TextDecoder().decode(bytes) : undefined;
    }, [bytes]);

    // The synced asset is the panel's "Download source" file, so it downloads as stored. For every
    // type but presentations it is also the artifact's content, which the exports start from.
    const artifact = useMemo<ParsedArtifact | undefined>(() => {
        if (!meta || content === undefined) {
            return undefined;
        }
        return { id: meta.artifactId, type: meta.artifactType, title: meta.artifactTitle || entry.title, content };
    }, [meta, content, entry.title]);
    const filename = attachment?.filename;
    const mimeType = attachment?.mimeType;
    const sourceFile = useMemo<ArtifactSourceDownloadFile | undefined>(() => {
        if (content === undefined || !filename) {
            return undefined;
        }
        return {
            data: content,
            fileName: filename,
            mimeType: mimeType ?? getArtifactSourceDownloadMimeType(filename.split('.').pop() ?? ''),
        };
    }, [content, filename, mimeType]);

    const fileActions = useArtifactFileActions({
        artifact,
        layout: 'library',
        viewedOlderVersion: false,
        // A synced HTML deck is the built offline page, not the slides the PDF and PowerPoint exports
        // need. A JSON deck (D18) syncs the deck itself, so its exports work from the card.
        sourceOnly: meta?.artifactType === 'presentation' && !(content !== undefined && looksLikeDeckJson(content)),
        sourceFile,
    });
    const isExporting = fileActions.exportingKind !== null;

    const date = entry.item.createdAt.toLocaleDateString(dateLocale.code, { month: 'short', day: 'numeric' });
    const chatLabel =
        entry.conversationTitle === undefined
            ? date
            : `${getConversationDisplayTitle(entry.conversationTitle)} · ${date}`;
    const canOpen = Boolean(meta?.conversationId && meta.artifactId);

    const openInChat = () => {
        if (!meta?.conversationId || !meta.artifactId) {
            return;
        }
        const params = new URLSearchParams({ artifact: meta.artifactId });
        navigate(`/c/${meta.conversationId}?${params.toString()}`);
    };

    return (
        <div className="library-creation-card flex flex-column gap-3 min-w-0">
            <div className="relative w-full">
                <div
                    className="library-creation-thumbnail w-full h-custom overflow-hidden border radius-16"
                    style={{ '--h-custom': '14rem' }}
                >
                    <LibraryCreationThumbnail
                        type={entry.artifactType}
                        title={entry.title}
                        subtitle={chatLabel}
                        content={content}
                        language={filename ? getLanguageFromExtension(filename.split('.').pop() ?? '') : undefined}
                    />
                </div>
                {/* Covers the thumbnail only, which can hold an inert iframe (not allowed inside a
                    button). It stays clear of the ⋯ menu, so a click there never opens the chat. */}
                <button
                    type="button"
                    tabIndex={-1}
                    aria-hidden="true"
                    className="library-creation-card-action bg-transparent absolute inset-0 w-full h-full radius-16"
                    disabled={!canOpen}
                    onClick={openInChat}
                />
                {isExporting && (
                    <div className="absolute inset-0 flex flex-column overflow-hidden radius-16 lumo-bg-panel">
                        <ArtifactExportOverlay
                            ref={fileActions.exportOverlayRef}
                            formatLabel={fileActions.exportFormatLabel}
                        />
                    </div>
                )}
            </div>
            <div className="flex flex-row flex-nowrap items-center gap-2 w-full min-w-0">
                {/* The block wrapper shrinks reliably as a flex item; a bare button can keep its
                    text width and push the ⋯ past the card's edge. */}
                <div className="flex-1 min-w-0">
                    <button
                        type="button"
                        className="library-creation-card-action bg-transparent block w-full p-0 lumo-title-small text-left text-ellipsis lumo-color-glyph"
                        disabled={!canOpen}
                        aria-label={c('collider_2025:Action').t`Open ${entry.title} in its chat`}
                        onClick={openInChat}
                    >
                        {entry.title || (
                            <span
                                className="rectangle-skeleton keep-motion inline-block radius-8"
                                style={{ width: '8rem', height: '0.875rem' }}
                            />
                        )}
                    </button>
                </div>
                <LibraryCreationMenu
                    title={entry.title}
                    downloadOptions={fileActions.downloadOptions}
                    saveToDriveOptions={fileActions.saveToDriveOptions}
                    onOpenChat={canOpen ? openInChat : undefined}
                    actionsDisabled={isExporting}
                />
            </div>
            {fileActions.saveToDriveModal}
        </div>
    );
});
