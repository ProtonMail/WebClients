import { useRef, useState } from 'react';

import { clsx } from 'clsx';
import { c, msgid } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import { Button } from '@proton/atoms/Button/Button';
import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import { LUMO_SHORT_APP_NAME } from '@proton/shared/lib/constants';

import { LumoIcon } from '../../../components/LumoIcon/LumoIcon';
import { PAPER_TRAIL_LIMITS } from '../buildPaperTrailContext';
import type { NormalizedExport, PaperTrailUpload } from '../parsers';
import { formatPaperTrailFileReadError, parseExportFile } from '../parsers';
import { GuestLocalSaveOption } from './GuestLocalSaveOption';
import { PaperTrailWizardShell } from './PaperTrailWizardShell';

const ACCEPTED = '.json,.zip,application/json,application/zip';

type FileSelection =
    | { kind: 'reading'; filename: string }
    | { kind: 'ready'; filename: string; upload: PaperTrailUpload }
    | { kind: 'error'; filename?: string; message: string };

interface Props {
    error?: string;
    saveLocallyEnabled: boolean;
    onSaveLocallyChange: (enabled: boolean) => void;
    onBack: () => void;
    onGenerate: (exportData: NormalizedExport) => void;
}

export const UploadStage = ({ error, saveLocallyEnabled, onSaveLocallyChange, onBack, onGenerate }: Props) => {
    const { createNotification } = useNotifications();
    const inputRef = useRef<HTMLInputElement>(null);
    const [isDragging, setIsDragging] = useState(false);
    const [selection, setSelection] = useState<FileSelection>();

    const handleFileSelect = async (file: File | undefined) => {
        if (!file) {
            return;
        }

        const filename = file.name;
        const reading: FileSelection = { kind: 'reading', filename };
        setSelection(reading);

        let result: FileSelection;
        try {
            const upload = await parseExportFile(file);
            result = { kind: 'ready', filename, upload };
        } catch (error) {
            result = { kind: 'error', filename, message: formatPaperTrailFileReadError(error) };
        }
        setSelection((current) => (current === reading ? result : current));
    };

    const handleGenerate = () => {
        if (selection?.kind === 'ready' && selection.upload.kind === 'conversations') {
            onGenerate(selection.upload.exportData);
        } else if (!selection?.filename) {
            setSelection({
                kind: 'error',
                message: c('collider_2025:Info').t`Please upload your AI export before continuing.`,
            });
        }
    };

    const handleCopyDownloadLink = async (url: string) => {
        try {
            await navigator.clipboard.writeText(url);
        } catch {
            createNotification({ type: 'error', text: c('collider_2025:Error').t`Could not copy to clipboard` });
            return;
        }
        createNotification({ text: c('collider_2025:Notification').t`Download link copied to clipboard` });
    };

    const filename = selection?.filename;
    const isReading = selection?.kind === 'reading';
    const upload = selection?.kind === 'ready' ? selection.upload : undefined;
    const manifest = upload?.kind === 'claude-manifest' ? upload : undefined;
    const downloadCount = manifest?.downloads.length ?? 0;
    const displayError = selection?.kind === 'error' ? selection.message : selection ? undefined : error;
    const { maxPrompts } = PAPER_TRAIL_LIMITS;
    // translator: ${downloadCount} is the number of Claude conversation download links in the uploaded manifest. Keep conversations.json unchanged.
    const manifestDownloadInstructions = downloadCount
        ? c('collider_2025:Info').ngettext(
              msgid`We found ${downloadCount} conversation download link in your manifest. While signed in to Claude, open it to download your chats. Then upload the ZIP or its conversations.json file.`,
              `We found ${downloadCount} conversation download links in your manifest. While signed in to Claude, open one to download your chats. Then upload the ZIP or its conversations.json file.`,
              downloadCount
          )
        : undefined;

    return (
        <PaperTrailWizardShell
            step={2}
            title={c('collider_2025:Title').t`Upload your data export`}
            onBack={onBack}
            primaryLabel={
                isReading ? c('collider_2025:Info').t`Reading file…` : c('collider_2025:Action').t`Generate my report`
            }
            onPrimary={handleGenerate}
            primaryDisabled={isReading || !!manifest || (selection?.kind === 'error' && !!filename)}
        >
            <p className="ai-paper-trail__wizard-lead m-0 lumo-body-large">
                {
                    // translator: Keep conversations.json unchanged. ${maxPrompts} is the maximum number of prompts analyzed.
                    c('collider_2025:Info')
                        .t`Choose or drop your export ZIP, conversations.json, or Claude manifest JSON. We analyze your ${maxPrompts} most recent prompts.`
                }
            </p>

            {/* eslint-disable-next-line jsx-a11y/prefer-tag-over-role */}
            <div
                className={clsx('ai-paper-trail__dropzone p-8', isDragging && 'is-dragging', filename && 'has-file')}
                // eslint-disable-next-line jsx-a11y/prefer-tag-over-role
                role="button"
                tabIndex={0}
                aria-busy={isReading}
                onClick={() => {
                    inputRef.current?.click();
                }}
                onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                        inputRef.current?.click();
                    }
                }}
                onDragOver={(event) => {
                    event.preventDefault();
                    setIsDragging(true);
                }}
                onDragLeave={() => {
                    setIsDragging(false);
                }}
                onDrop={(event) => {
                    event.preventDefault();
                    setIsDragging(false);
                    void handleFileSelect(event.dataTransfer.files?.[0]);
                }}
            >
                <input
                    ref={inputRef}
                    type="file"
                    accept={ACCEPTED}
                    className="sr-only"
                    onChange={(event) => {
                        void handleFileSelect(event.target.files?.[0]);
                        event.target.value = '';
                    }}
                />
                <div className="flex flex-column items-center gap-3 text-center">
                    <LumoIcon name="Upload" size={32} className="ai-paper-trail__upload-icon" />
                    <span className="lumo-title-medium">{c('collider_2025:Action').t`Upload your AI export`}</span>
                    {filename ? (
                        <span className="ai-paper-trail__selected-file lumo-body-small">{filename}</span>
                    ) : (
                        <span className="ai-paper-trail__muted lumo-body-small">
                            {c('collider_2025:Info').t`Drag and drop or click to browse`}
                        </span>
                    )}
                </div>
            </div>

            {manifest && (
                <div className="ai-paper-trail__manifest flex flex-row flex-nowrap items-start gap-2 p-3 radius-8">
                    <LumoIcon aria-hidden name="Info" size={16} className="shrink-0 mt-0.5" />
                    <div className="min-w-0">
                        <div>
                            <p className="m-0">
                                {c('collider_2025:Info')
                                    .t`You uploaded a Claude manifest. It only lists the files in your export.`}
                            </p>
                            <p className="m-0 mt-2">
                                {manifestDownloadInstructions ??
                                    c('collider_2025:Info')
                                        .t`We couldn’t find a conversation download link in this manifest. Download your conversations ZIP from Claude, then upload it here.`}
                            </p>
                        </div>
                        {manifest.downloads.length > 0 && (
                            <ul className="ai-paper-trail__manifest-downloads m-0 mt-2">
                                {manifest.downloads.map(({ filename, url }) => {
                                    // translator: Accessible name of a button that copies the download link for ${filename}.
                                    const copyLabel = c('collider_2025:Action').t`Copy download link for ${filename}`;
                                    return (
                                        <li key={url}>
                                            <span className="inline-flex items-center gap-1 max-w-full">
                                                <a
                                                    className="min-w-0 link text-break"
                                                    href={url}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    dir="ltr"
                                                >
                                                    {filename}
                                                </a>
                                                <Tooltip title={c('collider_2025:Action').t`Copy download link`}>
                                                    <Button
                                                        icon
                                                        type="button"
                                                        shape="ghost"
                                                        size="tiny"
                                                        className="shrink-0"
                                                        aria-label={copyLabel}
                                                        onClick={() => handleCopyDownloadLink(url)}
                                                    >
                                                        <LumoIcon aria-hidden name="Copy" size={14} />
                                                    </Button>
                                                </Tooltip>
                                            </span>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </div>
                </div>
            )}

            {displayError && (
                <div
                    className="ai-paper-trail__error flex flex-row flex-nowrap items-start gap-2 mt-0 p-3 radius-8"
                    role="alert"
                >
                    <LumoIcon
                        name="CircleExclamationPoint"
                        size={16}
                        className="shrink-0 mt-0.5 lumo-color-signal-danger"
                    />
                    <span>{displayError}</span>
                </div>
            )}

            <div className="ai-paper-trail__privacy flex flex-row flex-nowrap items-center gap-2">
                <LumoIcon name="Lock" size={16} className="shrink-0" />
                <span className="lumo-label-small lumo-color-glyph-mid">
                    {c('collider_2025:Info')
                        .t`Your export is encrypted in transit and processed without being stored on ${LUMO_SHORT_APP_NAME}'s servers.`}
                </span>
            </div>

            <GuestLocalSaveOption enabled={saveLocallyEnabled} onChange={onSaveLocallyChange} />
        </PaperTrailWizardShell>
    );
};
