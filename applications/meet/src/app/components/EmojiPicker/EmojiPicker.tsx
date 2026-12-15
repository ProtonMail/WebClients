import { useEffect, useRef } from 'react';

import data from '@emoji-mart/data';
import { Picker } from 'emoji-mart';

import { getLumoEmojiPickerOptions } from '../../utils/lumoEmojis/lumoEmojiPicker';
import { EMOJI_MART_DEFAULT_EMOJI_BUTTON_SIZE } from './getEmojiButtonSize';

import emojiPickerStyles from './EmojiPicker.raw.scss';

interface EmojiPickerProps {
    autoFocus: boolean;
    onEmojiSelect: (text: string) => void;
    set: string;
    skinTonePosition: string;
    previewPosition: string;
    perLine: number;
    emojiButtonSize?: number;
    showLumoSection?: boolean;
}

export const EmojiPicker = ({
    autoFocus,
    onEmojiSelect,
    set,
    skinTonePosition,
    previewPosition,
    perLine,
    emojiButtonSize = EMOJI_MART_DEFAULT_EMOJI_BUTTON_SIZE,
    showLumoSection = true,
}: EmojiPickerProps) => {
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const picker = new Picker({
            ...getLumoEmojiPickerOptions(onEmojiSelect, { showLumoSection }),
            autoFocus,
            set,
            skinTonePosition,
            previewPosition,
            perLine,
            emojiButtonSize,
            data,
            ref,
            theme: 'dark',
        }) as unknown as HTMLElement;

        const style = document.createElement('style');
        style.textContent = emojiPickerStyles;
        picker.shadowRoot?.appendChild(style);
    }, [autoFocus, emojiButtonSize, showLumoSection, onEmojiSelect, perLine, previewPosition, set, skinTonePosition]);

    return <div ref={ref} />;
};
