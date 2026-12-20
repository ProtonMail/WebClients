import { useRef, useState } from 'react';

import { clsx } from 'clsx';
import { c, msgid } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Progress } from '@proton/atoms/Progress/Progress';
import ModalTwo from '@proton/components/components/modalTwo/Modal';
import ModalTwoContent from '@proton/components/components/modalTwo/ModalContent';
import ModalTwoFooter from '@proton/components/components/modalTwo/ModalFooter';
import ModalTwoHeader from '@proton/components/components/modalTwo/ModalHeader';

import { useOverflowEdges } from '../hooks/useOverflowEdges';
import type { DocumentProgress, QueuedDocument } from '../lib/documentQueue';
import { getLanguageDisplayName } from '../lib/languages';
import { getUiLocale } from '../lib/uiLanguage';
import { FileName } from './FileName';
import { IconChevronDown, IconDocumentUpload, IconDownload, IconFile, IconX } from './icons';

import './FileQueue.scss';

interface Props {
    documents: QueuedDocument[];
    selectedId: number | undefined;
    isWide: boolean;
    onSelect: (id: number) => void;
    onRemove: (id: number) => void;
    onDownload: (id: number) => void;
    onDownloadAll: () => void;
    onAdd: () => void;
}

const describe = (progress: DocumentProgress) => {
    switch (progress.state) {
        case 'waiting':
            return c('Info').t`Waiting`;
        case 'working': {
            const { done, total, unit } = progress;
            if (!total) {
                return c('Info').t`Reading…`;
            }
            if (unit === 'pages') {
                // translator: how far a PDF in the list of documents is, e.g. "3 of 12 pages"
                return c('Info').ngettext(msgid`${done} of ${total} page`, `${done} of ${total} pages`, total);
            }
            if (unit === 'paragraphs') {
                // translator: how far a Word file in the list of documents is, e.g. "12 of 40 paragraphs"
                return c('Info').ngettext(
                    msgid`${done} of ${total} paragraph`,
                    `${done} of ${total} paragraphs`,
                    total
                );
            }
            const part = Math.min(done + 1, total);
            // translator: how far a text file in the list of documents is, e.g. "Part 2 of 5"
            return c('Info').t`Part ${part} of ${total}`;
        }
        case 'done':
            return c('Info').t`Translated`;
        case 'failed':
            return c('Info').t`Couldn't be translated`;
        case 'inTarget': {
            const languageName = getLanguageDisplayName(progress.language, getUiLocale());
            // translator: a document in the list that isn't translated because it is in that language, e.g. "Already in English"
            return c('Info').t`Already in ${languageName}`;
        }
        case 'limit':
            return c('Info').t`Translation limit reached`;
        // The reason is long, and the document's own panel gives it: the list says what kind of refusal it is.
        case 'refused':
            return progress.isUpgradable ? c('Info').t`Too large for your plan` : c('Info').t`Can't be translated`;
    }
};

const isProblem = (progress: DocumentProgress) =>
    progress.state === 'failed' || progress.state === 'limit' || progress.state === 'refused';

const DocumentSummary = ({ file, progress }: Pick<QueuedDocument, 'file' | 'progress'>) => (
    <span className="flex-1 flex flex-column flex-nowrap gap-1 min-w-0">
        <FileName name={file.name} className="lumo-body-medium lumo-color-glyph" />
        <span
            className={clsx(
                'lumo-body-small text-ellipsis',
                isProblem(progress) ? 'lumo-color-signal-danger' : 'lumo-color-glyph-mid'
            )}
        >
            {describe(progress)}
        </span>
        {progress.state === 'working' && progress.total > 0 && (
            <Progress value={progress.done} max={progress.total} aria-hidden="true" />
        )}
    </span>
);

export const FileQueue = ({
    documents,
    selectedId,
    isWide,
    onSelect,
    onRemove,
    onDownload,
    onDownloadAll,
    onAdd,
}: Props) => {
    const [isOpen, setIsOpen] = useState(false);
    // Lines between the list and what is above and below it, where documents are scrolled out of view
    const listRef = useRef<HTMLUListElement>(null);
    const edges = useOverflowEdges(listRef, 'block');
    const translated = documents.filter(({ progress }) => progress.state === 'done').length;
    const count = c('Title').ngettext(
        msgid`${documents.length} document`,
        `${documents.length} documents`,
        documents.length
    );
    // translator: how many of the documents in the list are translated, e.g. "2 translated"
    const translatedCount = c('Info').t`${translated} translated`;
    const close = () => setIsOpen(false);

    const list = (
        <ul ref={listRef} className="translate-queue__list unstyled m-0 flex flex-column flex-nowrap gap-2 p-2">
            {documents.map(({ id, file, progress }) => {
                const isSelected = id === selectedId;
                const removeLabel = progress.state === 'working' ? c('Action').t`Stop` : c('Action').t`Remove`;
                return (
                    <li key={id}>
                        <div
                            className={clsx(
                                'translate-queue__document flex flex-nowrap items-start gap-2 px-3 py-2',
                                isSelected && 'translate-queue__document--selected'
                            )}
                        >
                            <button
                                type="button"
                                className="flex-1 flex flex-nowrap items-start gap-2 min-w-0 text-left"
                                aria-current={isSelected ? 'true' : undefined}
                                onClick={() => {
                                    onSelect(id);
                                    close();
                                }}
                            >
                                <IconFile className="translate-queue__file-icon shrink-0 lumo-color-glyph-mid" />
                                <DocumentSummary file={file} progress={progress} />
                            </button>
                            {progress.state === 'done' && (
                                <Button
                                    icon
                                    size="small"
                                    shape="ghost"
                                    className="translate-queue__action"
                                    onClick={() => onDownload(id)}
                                    title={c('Action').t`Download`}
                                >
                                    <IconDownload alt={c('Action').t`Download`} />
                                </Button>
                            )}
                            <Button
                                icon
                                size="small"
                                shape="ghost"
                                className="translate-queue__action translate-flush-end"
                                onClick={() => onRemove(id)}
                                title={removeLabel}
                            >
                                <IconX alt={removeLabel} />
                            </Button>
                        </div>
                    </li>
                );
            })}
        </ul>
    );

    const actions = (
        <>
            {translated > 1 && (
                <Button size="small" fullWidth onClick={onDownloadAll}>
                    <IconDownload className="mr-2" />
                    {
                        // translator: downloads every translated document of the list in one ZIP file
                        c('Action').t`Download all`
                    }
                </Button>
            )}
            <Button
                size="small"
                fullWidth
                onClick={() => {
                    close();
                    onAdd();
                }}
            >
                <IconDocumentUpload className="mr-2" />
                {c('Action').t`Add files`}
            </Button>
        </>
    );

    if (isWide) {
        return (
            <nav className="translate-queue flex flex-column flex-nowrap shrink-0" aria-label={c('Label').t`Documents`}>
                <div
                    className={clsx(
                        // Its text in line with the documents' icons, and clear of the frame's round corner
                        'translate-queue__head shrink-0 flex flex-nowrap items-center justify-space-between gap-2 px-5 pt-4 pb-2',
                        edges.start && 'translate-queue__head--over-more'
                    )}
                >
                    <span className="lumo-label-large lumo-color-glyph">{count}</span>
                    <span className="lumo-body-small lumo-color-glyph-mid">{translatedCount}</span>
                </div>
                {list}
                <div
                    className={clsx(
                        'translate-queue__actions shrink-0 flex flex-column flex-nowrap gap-2 p-2 mt-auto',
                        edges.end && 'translate-queue__actions--under-more'
                    )}
                >
                    {actions}
                </div>
            </nav>
        );
    }

    const index = Math.max(
        0,
        documents.findIndex(({ id }) => id === selectedId)
    );
    const shown = documents[index];
    const position = index + 1;
    const total = documents.length;
    return (
        <nav className="translate-queue translate-queue--bar shrink-0" aria-label={c('Label').t`Documents`}>
            <button
                type="button"
                className="w-full flex flex-nowrap items-center gap-2 px-4 py-2 text-left"
                aria-haspopup="dialog"
                onClick={() => setIsOpen(true)}
            >
                <IconFile className="translate-queue__file-icon self-start shrink-0 lumo-color-glyph-mid" />
                {shown && <DocumentSummary file={shown.file} progress={shown.progress} />}
                <span className="shrink-0 lumo-body-small lumo-color-glyph-mid">
                    {
                        // translator: where the document shown is in the list of documents, e.g. "2 of 5"
                        c('Info').t`${position} of ${total}`
                    }
                </span>
                <IconChevronDown className="shrink-0 lumo-color-glyph-mid" />
            </button>
            <ModalTwo open={isOpen} onClose={close} size="small">
                <ModalTwoHeader title={count} subline={translatedCount} />
                <ModalTwoContent className="translate-queue__sheet">{list}</ModalTwoContent>
                <ModalTwoFooter className="flex-column flex-nowrap gap-2">{actions}</ModalTwoFooter>
            </ModalTwo>
        </nav>
    );
};
