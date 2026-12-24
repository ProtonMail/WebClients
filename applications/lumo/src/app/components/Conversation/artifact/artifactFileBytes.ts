import { c } from 'ttag';

import { LUMO_SHORT_APP_NAME } from '@proton/shared/lib/constants';

import { yieldToMainThread } from '../../../util/export/exportUiHelpers';
import { isDeckArtifact } from '../../../util/slides/deckContent';
import { buildArtifactFileName } from './artifactExportText';
import type { ArtifactSaveFormat } from './artifactSaveFormats';
import { isArtifactSaveFormatSupported } from './artifactSaveFormats';
import type { ParsedArtifact } from './parseArtifacts';

export type ArtifactFileBytesProgressCallback = (current: number, total: number) => void;

export interface ArtifactPreparedFile {
    data: BlobPart;
    fileName: string;
    mimeType: string;
}

const SAVE_FORMAT_MIME_TYPES: Record<Exclude<ArtifactSaveFormat, 'docx'>, string> = {
    md: 'text/markdown',
    txt: 'text/plain',
    pdf: 'application/pdf',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

export async function buildArtifactFileForSave(
    artifact: ParsedArtifact,
    format: ArtifactSaveFormat,
    options: { onProgress?: ArtifactFileBytesProgressCallback } = {}
): Promise<ArtifactPreparedFile> {
    if (!artifact.content.trim()) {
        // translator: An artifact is a document or other content created by the AI assistant.
        throw new Error(c('collider_2025:Error').t`Artifact has no content to save.`);
    }

    if (!isArtifactSaveFormatSupported(artifact.type, format)) {
        // translator: Export error. ${format} is a file-format identifier such as pdf or docx; ${artifact.type} is the content type, such as document or presentation.
        throw new Error(
            c('collider_2025:Error').t`Format "${format}" is not supported for ${artifact.type} artifacts.`
        );
    }

    const { onProgress } = options;

    if (format === 'md') {
        return {
            data: artifact.content,
            fileName: buildArtifactFileName(artifact, format),
            mimeType: SAVE_FORMAT_MIME_TYPES[format],
        };
    }

    if (format === 'txt') {
        const { markdownToPlainText } = await import('./artifactMarkdownPlainText');
        const plainText = artifact.type === 'document' ? markdownToPlainText(artifact.content) : artifact.content;

        return {
            data: plainText,
            fileName: buildArtifactFileName(artifact, format),
            mimeType: SAVE_FORMAT_MIME_TYPES[format],
        };
    }

    if (format === 'docx') {
        const [{ DOCX_MIME_TYPE, markdownToDocxBlob }, { prepareDocxCharts }, { normalizeDocumentCardFences }] =
            await Promise.all([
                import('../../../util/docx/markdownToDocx'),
                import('./artifactDocxCharts'),
                import('./artifactVizCards'),
            ]);
        // Word gets charts as images and leaked chat cards as table / quote (D12).
        const { markdown, localImages } = await prepareDocxCharts(normalizeDocumentCardFences(artifact.content));

        return {
            data: await markdownToDocxBlob(markdown, {
                title: artifact.title,
                creator: LUMO_SHORT_APP_NAME,
                localImages,
            }),
            fileName: buildArtifactFileName(artifact, format),
            mimeType: DOCX_MIME_TYPE,
        };
    }

    if (format === 'pdf') {
        return buildArtifactPdfFile(artifact, onProgress);
    }

    return buildArtifactPptxFile(artifact, onProgress);
}

async function buildArtifactPdfFile(
    artifact: ParsedArtifact,
    onProgress?: ArtifactFileBytesProgressCallback
): Promise<ArtifactPreparedFile> {
    if (artifact.type === 'presentation') {
        onProgress?.(0, 1);
        await yieldToMainThread();

        if (isDeckArtifact(artifact)) {
            const { buildDeckPdfBytes } = await import('./artifactDeckPdf');
            return {
                data: await buildDeckPdfBytes(artifact, onProgress),
                fileName: buildArtifactFileName(artifact, 'pdf'),
                mimeType: SAVE_FORMAT_MIME_TYPES.pdf,
            };
        }

        const [
            { PRESENTATION_PDF_EXPORT_OPTIONS, buildPresentationSlideExportDocuments },
            { htmlSlideDocumentsToPdfBytes },
        ] = await Promise.all([import('./artifactHtmlDocument'), import('../../../util/pdf/htmlDocumentToPdfBytes')]);
        const slideDocuments = await buildPresentationSlideExportDocuments(artifact, {
            onPrepareProgress: onProgress,
        });

        if (slideDocuments.length === 0) {
            // translator: Error message about exporting a slide deck.
            throw new Error(c('collider_2025:Error').t`Presentation has no slides to export.`);
        }

        await yieldToMainThread();

        const bytes = await htmlSlideDocumentsToPdfBytes(slideDocuments, {
            ...PRESENTATION_PDF_EXPORT_OPTIONS,
            onProgress,
        });

        return {
            data: bytes,
            fileName: buildArtifactFileName(artifact, 'pdf'),
            mimeType: SAVE_FORMAT_MIME_TYPES.pdf,
        };
    }

    if (artifact.type !== 'document') {
        // translator: Export error. PDF is the file format.
        throw new Error(c('collider_2025:Error').t`PDF export is only supported for documents and presentations.`);
    }

    const [{ buildArtifactHtmlDocument, getArtifactPdfExportOptions }, { htmlDocumentToPdfBytes }] = await Promise.all([
        import('./artifactHtmlDocument'),
        import('../../../util/pdf/htmlDocumentToPdfBytes'),
    ]);
    const html = await buildArtifactHtmlDocument(artifact);
    if (!html) {
        // translator: Technical export error. HTML and PDF are file formats.
        throw new Error(c('collider_2025:Error').t`Could not build HTML for PDF export.`);
    }

    const bytes = await htmlDocumentToPdfBytes(html, {
        ...getArtifactPdfExportOptions(artifact.type),
        onProgress,
    });

    return {
        data: bytes,
        fileName: buildArtifactFileName(artifact, 'pdf'),
        mimeType: SAVE_FORMAT_MIME_TYPES.pdf,
    };
}

async function buildArtifactPptxFile(
    artifact: ParsedArtifact,
    onProgress?: ArtifactFileBytesProgressCallback
): Promise<ArtifactPreparedFile> {
    if (artifact.type !== 'presentation') {
        // translator: Export error. PPTX is the PowerPoint file format.
        throw new Error(c('collider_2025:Error').t`PPTX export is only supported for presentations.`);
    }

    if (isDeckArtifact(artifact)) {
        const { buildDeckPptxBytes } = await import('./artifactDeckPptx');
        return {
            data: await buildDeckPptxBytes(artifact),
            fileName: buildArtifactFileName(artifact, 'pptx'),
            mimeType: SAVE_FORMAT_MIME_TYPES.pptx,
        };
    }

    onProgress?.(0, 1);
    await yieldToMainThread();

    const [{ PRESENTATION_PPTX_EXPORT_OPTIONS, buildPresentationSlideExportDocuments }, { htmlSlidesToPptxBytes }] =
        await Promise.all([import('./artifactHtmlDocument'), import('../../../util/pptx/htmlSlidesToPptxBytes')]);
    const slideDocuments = await buildPresentationSlideExportDocuments(artifact, {
        onPrepareProgress: onProgress,
    });

    if (slideDocuments.length === 0) {
        // translator: Error message about exporting a slide deck.
        throw new Error(c('collider_2025:Error').t`Presentation has no slides to export.`);
    }

    await yieldToMainThread();

    const bytes = await htmlSlidesToPptxBytes(slideDocuments, {
        ...PRESENTATION_PPTX_EXPORT_OPTIONS,
        onProgress,
    });

    return {
        data: bytes,
        fileName: buildArtifactFileName(artifact, 'pptx'),
        mimeType: SAVE_FORMAT_MIME_TYPES.pptx,
    };
}
