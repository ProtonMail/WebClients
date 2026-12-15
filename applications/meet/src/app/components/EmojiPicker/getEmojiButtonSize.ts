export const EMOJI_PER_LINE = 8;
export const EMOJI_MART_DEFAULT_EMOJI_BUTTON_SIZE = 36;

const EMOJI_MART_GRID_PADDING = 28;
export const VIEWPORT_SIDE_MARGIN = 20;

export const getEmojiButtonSize = (anchor: HTMLElement, maxEmojiButtonSize: number) =>
    Math.min(
        maxEmojiButtonSize,
        Math.floor(
            ((anchor.ownerDocument.defaultView ?? window).innerWidth - VIEWPORT_SIDE_MARGIN - EMOJI_MART_GRID_PADDING) /
                EMOJI_PER_LINE
        )
    );
