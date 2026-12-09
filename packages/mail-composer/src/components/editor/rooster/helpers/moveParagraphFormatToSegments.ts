import { getSelectedParagraphs, mutateBlock, mutateSegment } from 'roosterjs-content-model-dom';
import type { EditorAdapter } from 'roosterjs-editor-adapter';

/**
 * When every segment of a paragraph has the same font or text color, roosterjs 9 moves it up to the paragraph,
 * where clearFormat does not remove it, so the text keeps it.
 * This moves it back to the segments of the selected paragraphs, without an undo snapshot, so clearFormat clears it.
 */
export const moveParagraphFormatToSegments = (editor: EditorAdapter) => {
    editor.formatContentModel(
        (model, context) => {
            const paragraphs = getSelectedParagraphs(model).filter(
                ({ segmentFormat }) => segmentFormat && Object.keys(segmentFormat).length
            );
            if (!paragraphs.length) {
                return false;
            }

            paragraphs.forEach((readonlyParagraph) => {
                const paragraph = mutateBlock(readonlyParagraph);
                const { segmentFormat } = paragraph;
                paragraph.segments.forEach((readonlySegment) => {
                    mutateSegment(paragraph, readonlySegment, (segment) => {
                        segment.format = { ...segmentFormat, ...segment.format };
                    });
                });
                delete paragraph.segmentFormat;
            });
            context.skipUndoSnapshot = 'SkipAll';
            return true;
        },
        { apiName: 'clearFormat' }
    );
};
