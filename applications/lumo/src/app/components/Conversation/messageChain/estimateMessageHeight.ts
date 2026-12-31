import { type Message, Role } from '../../../types';
import { isAwaitingDecryption } from './message/DecryptingMessage/DecryptingMessage';

/* Switch to the virtual list when the estimated transcript would span several viewports. */
const VIRTUALIZATION_HEIGHT_THRESHOLD = 6000;
/* Reserve more room while the body is unknown, since the row could contain a long response. */
const UNLOADED_MESSAGE_HEIGHT = 216;
/* Allow for the message's controls, padding, and spacing around the text. */
const MESSAGE_CHROME_HEIGHT = 64;
export type MessageHeightMetrics = {
    /** Height of one line of message body text in CSS pixels. */
    lineHeight: number;
    /** Approximate number of characters that fit at the current column width. */
    charactersPerLine: number;
};

const estimatedHeights = new WeakMap<Message, { metrics: MessageHeightMetrics; height: number }>();

/** Approximate wrapping from line lengths without parsing markup or allocating an array of lines. */
function countEstimatedLines(text: string, charactersPerLine: number) {
    let lines = 0;
    let start = 0;
    for (let end = text.indexOf('\n'); end !== -1; end = text.indexOf('\n', start)) {
        lines += Math.max(1, Math.ceil((end - start) / charactersPerLine));
        start = end + 1;
    }
    return lines + Math.max(1, Math.ceil((text.length - start) / charactersPerLine));
}

/** Give each message revision a cheap initial height until its row can be measured. */
export function estimateMessageHeight(message: Message, metrics: MessageHeightMetrics) {
    const previous = estimatedHeights.get(message);
    if (previous?.metrics === metrics) return previous.height;

    let height = UNLOADED_MESSAGE_HEIGHT;
    if (!isAwaitingDecryption(message)) {
        const { charactersPerLine, lineHeight } = metrics;
        // Structured blocks take precedence over the legacy body. Tool payload JSON is not displayed as prose.
        const lines = message.blocks
            ? message.blocks.reduce(
                  (total, block) =>
                      total +
                      (block.type === 'text' && block.content
                          ? countEstimatedLines(block.content, charactersPerLine)
                          : 0),
                  0
              )
            : countEstimatedLines(message.content ?? '', charactersPerLine);
        height = MESSAGE_CHROME_HEIGHT + Math.max(1, lines) * lineHeight;
    }

    estimatedHeights.set(message, { metrics, height });
    return height;
}

/** Use settled text for the cutoff so a long reply is scanned once after streaming. */
export function isLongTranscript(messages: readonly Message[], metrics: MessageHeightMetrics, isGenerating = false) {
    const lastMessage = messages.at(-1);
    // Settle virtual rows with completed output, before recovery clears the conversation-wide busy flag.
    const count =
        isGenerating && lastMessage?.role === Role.Assistant && lastMessage.status !== 'succeeded'
            ? messages.length - 1
            : messages.length;
    let height = 0;
    for (let index = 0; index < count; index++) {
        height += estimateMessageHeight(messages[index], metrics);
        if (height >= VIRTUALIZATION_HEIGHT_THRESHOLD) return true;
    }
    return false;
}
