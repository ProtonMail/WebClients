import React from 'react';

import { c } from 'ttag';

import { ProgressRing } from '@proton/charts/ProgressRing';
import { NodeType } from '@proton/drive/sdk';
import humanSize from '@proton/shared/lib/helpers/humanSize';

import { MAX_ASSET_SIZE } from '../../../constants';
import type { DriveNode } from '../../../hooks/useDriveSDK';
import { LumoIcon } from '../../LumoIcon/LumoIcon';
import { DriveFileItemCard, type FileItemData } from './DriveFileItemCard';

interface DriveFileListProps {
    children: DriveNode[];
    existingFiles: { filename: string; rawBytes?: number }[];
    downloadingFile: string | null;
    downloadProgress: number | null;
    onFileClick: (file: DriveNode) => void;
    onFolderClick: (folder: DriveNode) => void;
    isLinkedFolder?: boolean;
    folderSelectionMode?: boolean;
}

export const DriveFileList: React.FC<DriveFileListProps> = ({
    children,
    existingFiles,
    downloadingFile,
    downloadProgress,
    onFileClick,
    onFolderClick,
    isLinkedFolder = false,
    folderSelectionMode = false,
}) => {
    if (children.length === 0) {
        return (
            <div className="flex items-center justify-center text-center py-8">
                <p className="m-0 lumo-body-small lumo-color-glyph-mid">{c('collider_2025: Info')
                    .t`No supported files in this folder`}</p>
            </div>
        );
    }

    const sortedChildren = children.sort((a, b) => {
        // Sort folders first, then files
        if (a.type === NodeType.Folder && b.type !== NodeType.Folder) {
            return -1;
        }
        if (a.type !== NodeType.Folder && b.type === NodeType.Folder) {
            return 1;
        }
        // Push shared-with-me items to the bottom within their type group so the user's own
        // content is surfaced first.
        if (!!a.isSharedWithMe !== !!b.isSharedWithMe) {
            return a.isSharedWithMe ? 1 : -1;
        }
        // Within the same type, sort alphabetically by name (case-insensitive)
        return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
    });

    return (
        <>
            {sortedChildren.map((child) => {
                const fileData: FileItemData = {
                    id: child.nodeUid,
                    name: child.name,
                    mediaType: child.mediaType,
                    size: child.size,
                    type: child.type,
                    downloadProgress: downloadingFile === child.nodeUid ? downloadProgress || undefined : undefined,
                    isSharedWithMe: child.isSharedWithMe,
                    sharedBy: child.sharedBy,
                };

                const fileExists = existingFiles.some((existing) => existing.filename === child.name);
                const exceedsFileSizeLimit = child.size && child.size > MAX_ASSET_SIZE;

                const CheckmarkIcon = () => <LumoIcon name="CircleCheck" />;
                const ErrorIcon = () => (
                    <LumoIcon name="TriangleExclamationPoint" className="lumo-color-signal-danger" size={16} />
                );
                // An element rather than a component, so the ring stays mounted as the progress changes.
                const progressIcon = (
                    <div style={{ display: 'inline-block', paddingTop: '3px' }}>
                        <ProgressRing
                            progress={fileData.downloadProgress || 0}
                            size={16}
                            strokeWidth={2}
                            rounded
                            tone="current"
                            className="lumo-color-glyph-brand-text"
                        />
                    </div>
                );
                const AddIcon = () => <LumoIcon name="CirclePlus" />;

                const getActionIcon = () => {
                    if (fileExists) {
                        return CheckmarkIcon;
                    }
                    if (exceedsFileSizeLimit) {
                        return ErrorIcon;
                    }
                    if (downloadingFile === child.nodeUid) {
                        return progressIcon;
                    }
                    return AddIcon;
                };

                const actions: any[] =
                    child.type === NodeType.File && !isLinkedFolder && !folderSelectionMode
                        ? [
                              {
                                  icon: getActionIcon(),
                                  label: (() => {
                                      if (fileExists) return c('collider_2025: Action').t`Already in KB`;
                                      if (exceedsFileSizeLimit) {
                                          const maxSize = humanSize({ bytes: MAX_ASSET_SIZE, unit: 'MB', fraction: 0 });
                                          return c('collider_2025: Info').t`Exceeds ${maxSize} limit`;
                                      }
                                      if (downloadingFile === child.nodeUid) {
                                          const progressPct = Math.round(fileData.downloadProgress || 0);
                                          return c('collider_2025: Info').t`Downloading (${progressPct}%)`;
                                      }
                                      return c('collider_2025: Action').t`Add to active`;
                                  })(),
                                  onClick: (e: React.MouseEvent) => {
                                      e.stopPropagation();
                                      if (!fileExists && !exceedsFileSizeLimit) {
                                          onFileClick(child);
                                      }
                                  },
                                  disabled: downloadingFile === child.nodeUid || fileExists || exceedsFileSizeLimit,
                                  loading: downloadingFile === child.nodeUid,

                                  variant: fileExists ? 'secondary' : exceedsFileSizeLimit ? 'danger' : 'primary',
                              },
                          ]
                        : [];

                const handleClick = () => {
                    if (child.type === NodeType.Folder) {
                        onFolderClick(child);
                        return;
                    }

                    if (child.type === NodeType.File && !fileExists && !exceedsFileSizeLimit && !folderSelectionMode) {
                        onFileClick(child);
                    }
                };

                return (
                    <DriveFileItemCard
                        key={child.nodeUid}
                        file={fileData}
                        actions={actions as any}
                        onClick={handleClick}
                        variant="simple"
                    />
                );
            })}
        </>
    );
};
