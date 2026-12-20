/**
 * A Word file as pages of markup, for the frame that shows it (`WordPages.tsx`). docx-preview builds them in the app's
 * own document without ever showing them there: it makes each element itself, so nothing in the file becomes markup,
 * and its pictures and fonts come from the file, as data URLs. What it builds from the file's styles can still ask for
 * anything, so only the frame, which can't reach the app or load anything, shows it.
 */
import type { Options } from 'docx-preview';

const OPTIONS: Partial<Options> = {
    className: 'docx',
    inWrapper: true,
    breakPages: true,
    // Where Word last began each page: the only page breaks a preview knows.
    ignoreLastRenderedPageBreak: false,
    // The frame can't use the app's blob URLs.
    useBase64URL: true,
    // HTML put inside the file would be shown in a frame of its own.
    renderAltChunks: false,
    renderComments: false,
    renderChanges: false,
    experimental: false,
    // Its default (true) runs `/<[?].*[?]>/` over every part, which takes seconds on a crafted line of `<?`. Parts begin
    // with their declaration, which the XML parser reads as it is.
    trimXmlDeclaration: false,
};

/**
 * Markup that reads back as the same elements. docx-preview writes strings of the file into the text of `<style>`
 * elements (font names, numbering text, theme values) and of comments (font names), unescaped, because it never
 * serializes them. Serialized, `</style>` or `-->` in such a string would end the element, and what follows would be
 * read as markup in the frame. Comments are dropped, and `</` in styles is written `<\/`, which CSS reads as `</`.
 * The frame filters what it is given as well (`frame.js`).
 */
export const serializePages = (container: Element) => {
    const walker = container.ownerDocument.createTreeWalker(container, NodeFilter.SHOW_COMMENT);
    const comments: Node[] = [];
    while (walker.nextNode()) {
        comments.push(walker.currentNode);
    }
    comments.forEach((comment) => comment.parentNode?.removeChild(comment));
    for (const style of Array.from(container.getElementsByTagName('style'))) {
        style.textContent = (style.textContent ?? '').replace(/<\//g, '<\\/');
    }
    return container.innerHTML;
};

/** Give it a package unpacked within limits and packed again (`OfficeFile.save`). */
export const renderWordPages = async (data: Uint8Array<ArrayBuffer>) => {
    const { renderAsync } = await import(/* webpackChunkName: "docx-preview" */ 'docx-preview');
    const container = document.createElement('div');
    await renderAsync(data, container, container, OPTIONS);
    return serializePages(container);
};
