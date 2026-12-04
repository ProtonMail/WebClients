import {
    type LumoEmojiId,
    getLumoEmojiName,
    getLumoEmojiSrc,
    getLumoEmojiStillSrc,
} from '../../utils/lumoEmojis/lumoEmojis';

interface Props {
    id: LumoEmojiId;
    showTitle?: boolean;
}

export const LumoEmoji = ({ id, showTitle = true }: Props) => {
    const name = getLumoEmojiName(id);

    return (
        <picture>
            <source srcSet={getLumoEmojiStillSrc(id)} media="(prefers-reduced-motion: reduce)" />
            <img
                src={getLumoEmojiSrc(id)}
                alt={name}
                title={showTitle ? name : undefined}
                className="w-custom h-custom align-text-bottom"
                style={{ '--w-custom': '1.25em', '--h-custom': '1.25em', imageRendering: 'pixelated' }}
            />
        </picture>
    );
};
