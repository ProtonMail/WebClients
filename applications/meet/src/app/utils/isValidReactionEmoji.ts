import { isSingleGrapheme } from './isSingleGrapheme';
import { parseLumoEmojiToken } from './lumoEmojis/lumoEmojis';

export const isValidReactionEmoji = (emoji: string) =>
    isSingleGrapheme(emoji) || parseLumoEmojiToken(emoji) !== undefined;
