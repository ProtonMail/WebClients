import { parseStringToDOM } from '@proton/shared/lib/helpers/dom';

import type { Logger } from '../../utils/logger';
import { type TextRange, findTermRanges } from './termsToRuns';

const MARK_CLASS = 'proton-search-highlight';

/** A script or style node, or an element hidden by its inline style: its text is never marked. */
const isInvisibleNode = (node: Node) => {
    const isHidden =
        node.nodeType === Node.ELEMENT_NODE
            ? (node as HTMLElement).style.display === 'none' || (node as HTMLElement).style.visibility === 'hidden'
            : false;
    return node.nodeName === 'STYLE' || node.nodeName === 'SCRIPT' || isHidden;
};

/**
 * The nodes of `body` in reverse document order (post-order, last first), and the text length of the invisible ones
 * by their index in that list. The children of invisible nodes are left out: their text is counted on the node.
 */
const reversedNodes = (body: HTMLElement) => {
    const toVisit: Node[] = [body];
    const nodes: Node[] = [];
    const invisibleFromEnd = new Map<number, number>();
    while (toVisit.length) {
        const node = toVisit.shift();
        if (!node) {
            continue;
        }
        nodes.unshift(node);
        if (isInvisibleNode(node)) {
            invisibleFromEnd.set(nodes.length, (node.textContent || '').length);
        } else if (node.childNodes.length) {
            toVisit.unshift(...node.childNodes);
        }
    }
    const invisibleLengths = new Map<number, number>();
    invisibleFromEnd.forEach((length, fromEnd) => {
        invisibleLengths.set(nodes.length - fromEnd, length);
    });
    return { nodes, invisibleLengths };
};

/**
 * The ranges that share at least one character with the text node at `nodeStart` of `nodeLength` characters. A range
 * that only touches the node (ends where it starts, or starts where it ends) is left out: it would mark nothing in it.
 */
const rangesInNode = (ranges: TextRange[], nodeStart: number, nodeLength: number) => {
    const nodeEnd = nodeStart + nodeLength;
    return ranges.filter(([start, end]) => {
        return start < nodeEnd && end > nodeStart;
    });
};

const wrapInMark = (html: Document, range: Range) => {
    const mark = html.createElement('mark');
    mark.setAttribute('class', MARK_CLASS);
    mark.appendChild(range.extractContents());
    range.insertNode(mark);
};

/**
 * Marks the ranges of `body`'s text content, a text node at a time from the end, so the offsets of the text not yet
 * visited stay valid. A range across tags gets a mark per text node: a range extracted across elements could split them
 * (a paragraph in two).
 */
const markRanges = (html: Document, ranges: TextRange[]) => {
    const { nodes, invisibleLengths } = reversedNodes(html.body);
    const range = html.createRange();
    let charCount = (html.body.textContent || '').length;

    for (let n = 0; n < nodes.length; n++) {
        const node = nodes[n];
        const invisibleLength = invisibleLengths.get(n);
        if (invisibleLength) {
            charCount -= invisibleLength;
            continue;
        }
        if (node.nodeName !== '#text' || !node.textContent) {
            continue;
        }

        const nodeLength = node.textContent.length;
        charCount -= nodeLength;
        const contained = rangesInNode(ranges, charCount, nodeLength).reverse();

        for (let i = 0; i < contained.length; i++) {
            const [start, end] = contained[i];

            if (contained.length === 1 && charCount >= start && charCount + nodeLength <= end) {
                range.setStart(node, 0);
                range.setEnd(node, nodeLength);
                wrapInMark(html, range);
                continue;
            }

            if (charCount + nodeLength > end) {
                range.setEnd(node, end - charCount);
                // the first range of the node starts in an earlier node: mark up to the node's start
                if (i === contained.length - 1 && start < charCount) {
                    range.setStart(node, 0);
                    wrapInMark(html, range);
                }
            }

            if (start >= charCount) {
                range.setStart(node, start - charCount);
                // the last range of the node ends in a later node: mark up to the node's end
                if (i === 0 && end >= charCount + nodeLength) {
                    range.setEnd(node, nodeLength);
                }
                wrapInMark(html, range);
            }
        }
    }
};

/**
 * `htmlContent` with the occurrences of `terms` in its visible text marked: the terms are found in the visible text
 * (`findTermRanges`, see `termsToRuns`), and the runs that gives are rendered as `<mark class="proton-search-highlight">`
 * in the text nodes, the first one with `data-auto-scroll` when `setAutoScroll`. Takes terms rather than runs as the
 * visible text only exists once the HTML is parsed. Marking that fails midway leaves the marks inserted so far: partial
 * highlighting rather than none.
 */
export const renderHtmlRuns = (htmlContent: string, terms: string[], setAutoScroll: boolean, logger: Logger) => {
    const html = parseStringToDOM(htmlContent);
    const ranges = findTermRanges(html.body.textContent || '', terms);
    if (ranges.length === 0) {
        return htmlContent;
    }

    try {
        markRanges(html, ranges);
    } catch (error) {
        logger.warn('failed to mark the search terms in the open message', error);
    }

    if (setAutoScroll) {
        html.body.getElementsByClassName(MARK_CLASS).item(0)?.setAttribute('data-auto-scroll', 'true');
    }

    return html.documentElement.outerHTML;
};
