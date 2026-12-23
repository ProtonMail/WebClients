import { useCallback, useRef, useState } from 'react';

import { clsx } from 'clsx';
import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import DictationControl from '@proton/lumo-ui/shared-components/DictationControl/DictationControl';

import { useArtifactCreateSpotlight } from '../../hooks/useArtifactCreateSpotlight';
import { useLumoFlags } from '../../hooks/useLumoFlags';
import type { ImageAspectRatio } from '../../types';
import { ComposerMode } from '../../types';
import { getAcceptAttributeString } from '../../util/filetypes';
import { sendFileUploadEvent, sendVoiceEntryEvent } from '../../util/telemetry';
import { LumoIcon } from '../LumoIcon/LumoIcon';
import AspectRatioDropdown from './AspectRatioDropdown';
import { ModelModeDropdown } from './ModelModeDropdown';
import { ToolMenuDropdown } from './ToolMenuDropdown';
import { UploadMenuDropdown } from './UploadMenuDropdown';
import type { FileUploadMode } from './hooks/useFileHandling';

import './ComposerToolbar.scss';

interface UploadMenuSectionProps {
    uploadsDisabled?: boolean;
    onFilesSelected: (files: File[]) => void;
    onBrowseDrive: () => void;
    onDrawSketch: () => void;
    fileUploadMode: FileUploadMode;
    isAgent?: boolean;
    buttonIcon?: React.ReactNode;
}

const UploadMenuSection = ({
    uploadsDisabled,
    onFilesSelected,
    onBrowseDrive,
    onDrawSketch,
    fileUploadMode,
    isAgent = false,
    buttonIcon = <LumoIcon name="Plus" />,
}: UploadMenuSectionProps) => {
    const uploadButtonRef = useRef<HTMLButtonElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [showUploadMenu, setShowUploadMenu] = useState(false);

    const handleFileInputChange = useCallback(
        (e: React.ChangeEvent<HTMLInputElement>) => {
            if (!e.target.files?.length) return;
            onFilesSelected(Array.from(e.target.files));
            e.target.value = '';
        },
        [onFilesSelected]
    );

    const handleOpenFileDialog = useCallback(() => {
        fileInputRef.current?.click();
        sendFileUploadEvent();
    }, []);

    const handleUploadButtonClick = useCallback(() => {
        setShowUploadMenu((prev) => !prev);
    }, []);

    return (
        <>
            <input
                disabled={uploadsDisabled}
                type="file"
                ref={fileInputRef}
                id="emptyFileCardInput"
                accept={getAcceptAttributeString()}
                className="hidden"
                multiple
                onChange={handleFileInputChange}
            />
            <Button
                disabled={uploadsDisabled}
                ref={uploadButtonRef}
                icon
                className={clsx(
                    'flex flex-row flex-nowrap shrink-0 items-center gap-1 border-0 radius-full',
                    showUploadMenu && 'is-active'
                )}
                onClick={handleUploadButtonClick}
                shape="ghost"
                size="small"
            >
                {buttonIcon}
            </Button>
            <UploadMenuDropdown
                isOpen={showUploadMenu && !uploadsDisabled}
                anchorRef={uploadButtonRef}
                onClose={() => setShowUploadMenu(false)}
                onUploadFromComputer={handleOpenFileDialog}
                onBrowseDrive={onBrowseDrive}
                onDrawSketch={onDrawSketch}
                fileUploadMode={fileUploadMode}
                isAgent={isAgent}
            />
        </>
    );
};

export interface ComposerToolbarProps {
    composerMode: ComposerMode;
    uploadsDisabled?: boolean;
    onFilesSelected: (files: File[]) => void;
    onBrowseDrive: () => void;
    onDrawSketch: () => void;
    fileUploadMode: FileUploadMode;
    selectedAspectRatio: ImageAspectRatio;
    onAspectRatioChange: (ratio: ImageAspectRatio) => void;
    isCreateImageMode: boolean;
    onCreateImageModeChange: (enabled: boolean) => void;
    canUseAgents?: boolean;
    isAgent?: boolean;
    isDictating: boolean;
    isDictationConnected?: boolean;
    dictationError?: boolean;
    onToggleDictation: () => void;
    onCancelDictation: () => void;
    onAcceptDictation: () => void;
    getDictationAudioLevel: () => number;
}

export const ComposerToolbar = ({
    composerMode,
    uploadsDisabled,
    onFilesSelected,
    onBrowseDrive,
    onDrawSketch,
    fileUploadMode,
    selectedAspectRatio,
    onAspectRatioChange,
    isCreateImageMode,
    onCreateImageModeChange,
    canUseAgents = false,
    isAgent = false,
    isDictating,
    isDictationConnected = false,
    dictationError = false,
    onToggleDictation,
    onCancelDictation,
    onAcceptDictation,
    getDictationAudioLevel,
}: ComposerToolbarProps) => {
    const [showToolsMenu, setShowToolsMenu] = useState(false);
    const {
        imageTools: isImageToolsFlagEnabled,
        artifactsView: isArtifactsViewFlagEnabled,
        externalTools: isToolsFlagEnabled,
        dictationV2: isDictationV2Enabled,
    } = useLumoFlags();
    const isLandingPage = composerMode === ComposerMode.NEW_CONVERSATION;
    const { anchorRef, showNewLabel } = useArtifactCreateSpotlight(isLandingPage);

    const handleToolsButtonClick = useCallback(() => {
        setShowToolsMenu((prev) => !prev);
    }, []);

    const handleVoiceEntryClick = useCallback(() => {
        sendVoiceEntryEvent('start');
        onToggleDictation();
    }, [onToggleDictation]);

    const handleCancelDictation = useCallback(() => {
        sendVoiceEntryEvent('cancel');
        onCancelDictation();
    }, [onCancelDictation]);

    const handleAcceptDictation = useCallback(() => {
        sendVoiceEntryEvent('accept');
        onAcceptDictation();
    }, [onAcceptDictation]);

    const uploadSectionProps = {
        uploadsDisabled,
        onFilesSelected,
        onBrowseDrive,
        onDrawSketch,
        fileUploadMode,
        isAgent,
    };

    if (composerMode === ComposerMode.GALLERY) {
        return (
            <div className="flex flex-row flex-nowrap items-center justify-space-between w-full mt-1 pb-2">
                <div className="flex flex-row flex-nowrap items-center gap-1 pl-2">
                    <UploadMenuSection {...uploadSectionProps} buttonIcon={<LumoIcon name="ImagePlus" size={16} />} />
                </div>
                <div className="flex flex-row flex-nowrap items-center mr-2">
                    <AspectRatioDropdown selectedRatio={selectedAspectRatio} onSelect={onAspectRatioChange} />
                </div>
            </div>
        );
    }

    return (
        <div className="composer-toolbar flex flex-row items-center justify-space-between gap-x-1.5 w-full px-2 py-1">
            <UploadMenuSection {...uploadSectionProps} />
            {(isToolsFlagEnabled || isArtifactsViewFlagEnabled) && !isCreateImageMode && !isAgent && (
                <>
                    <Button
                        ref={anchorRef}
                        className={clsx(
                            'flex flex-row flex-nowrap shrink-0 items-center gap-2 px-2 py-1.5 border-0 radius-full',
                            showToolsMenu && 'is-active'
                        )}
                        onClick={handleToolsButtonClick}
                        shape="ghost"
                        size="small"
                        title={c('collider_2025: Button').t`Tools`}
                        aria-label={c('collider_2025: Button').t`Tools`}
                    >
                        <LumoIcon name="SlidersHorizontal" />
                        <span className="composer-toolbar__action-label lumo-body-small">{c('collider_2025: Button')
                            .t`Tools`}</span>
                    </Button>
                    <ToolMenuDropdown
                        isOpen={showToolsMenu}
                        anchorRef={anchorRef}
                        onClose={() => setShowToolsMenu(false)}
                        onClickCreateImageOption={() => onCreateImageModeChange(true)}
                        canUseAgents={canUseAgents}
                        showArtifactNewLabel={showNewLabel}
                    />
                </>
            )}
            {isCreateImageMode && (
                <Button
                    onClick={() => onCreateImageModeChange(false)}
                    className="composer-toolbar__image-mode group-hover-opacity-container flex flex-row flex-nowrap shrink-0 items-center gap-2 py-1.5 border-none radius-full lumo-color-glyph-brand-text"
                    shape="ghost"
                    size="small"
                    title={c('collider_2025: Button').t`Create image`}
                    aria-label={c('collider_2025: Button').t`Create image`}
                >
                    <LumoIcon name="Palette" size={16} />
                    <span className="composer-toolbar__action-label lumo-body-small">{c('collider_2025: Button')
                        .t`Create image`}</span>
                    <LumoIcon name="X" width={12} height={12} className="group-hover:opacity-100" />
                </Button>
            )}

            <div className="ml-auto" />

            <div
                className={clsx(
                    'flex flex-row flex-nowrap gap-2 lumo-color-glyph-mid',
                    !isDictationV2Enabled && 'hidden'
                )}
                id="voice-entry-mobile"
            >
                <DictationControl
                    isDictating={isDictating}
                    isConnected={isDictationConnected}
                    hasError={dictationError}
                    getAudioLevel={getDictationAudioLevel}
                    onCancel={handleCancelDictation}
                    onAccept={handleAcceptDictation}
                >
                    <Button
                        icon
                        id="voice-entry-mobile-button"
                        className="inline-flex flex-row flex-nowrap shrink-0 items-center gap-1 border-0 radius-full"
                        shape="ghost"
                        size="small"
                        onClick={handleVoiceEntryClick}
                        title={c('collider_2025: Button').t`Dictate`}
                        aria-label={c('collider_2025: Button').t`Dictate`}
                    >
                        <LumoIcon name="Mic" size={16} />
                    </Button>
                </DictationControl>
            </div>
            {isImageToolsFlagEnabled &&
                !isAgent &&
                !isDictating &&
                (isCreateImageMode ? (
                    <AspectRatioDropdown selectedRatio={selectedAspectRatio} onSelect={onAspectRatioChange} />
                ) : (
                    <ModelModeDropdown />
                ))}
        </div>
    );
};
