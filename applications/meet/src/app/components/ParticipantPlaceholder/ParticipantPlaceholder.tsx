import clsx from '@proton/utils/clsx';

import { getParticipantInitials } from '../../utils/getParticipantInitials';

import './ParticipantPlaceholder.scss';

interface ParticipantPlaceholderProps {
    participantName?: string;
    smallView?: boolean;
    backgroundColor?: string;
    profileColor?: string;
    viewSize?: ViewSize;
    statusLabel?: string;
}

type ViewSize = 'pictureInPicture' | 'xsmall' | 'small' | 'medium' | 'large' | 'midLarge';

const sizeByViewSize = {
    pictureInPicture: 2.5,
    xsmall: 2.5, // 40
    small: 2.5, // 40
    medium: 3, // 48
    midLarge: 4, // 64
    large: 5, // 80
};

export const ParticipantPlaceholder = ({
    participantName,
    backgroundColor,
    profileColor,
    viewSize = 'large',
    statusLabel,
}: ParticipantPlaceholderProps) => {
    const getFontSizeClassName = (viewSize: ViewSize) => {
        switch (viewSize) {
            case 'large':
                return 'text-3xl';
            case 'xsmall':
                return 'text-rg';
            case 'pictureInPicture':
                return 'text-sm';
            default:
                return 'text-lg';
        }
    };

    return (
        <div
            className={clsx(
                'flex flex-column flex-nowrap items-center justify-center gap-2 w-full h-full rounded-xl',
                backgroundColor,
                'participant-placeholder'
            )}
        >
            <div
                className={clsx(
                    'text-center align-middle rounded-50 flex items-center justify-center color-invert text-semibold w-custom h-custom',
                    profileColor,
                    getFontSizeClassName(viewSize)
                )}
                style={{
                    '--w-custom': `${sizeByViewSize[viewSize]}rem`,
                    '--h-custom': `${sizeByViewSize[viewSize]}rem`,
                }}
            >
                {participantName && getParticipantInitials(participantName)}
            </div>
            {statusLabel && (
                <span
                    className={clsx(
                        'color-norm text-sm text-ellipsis max-w-full px-2',
                        (viewSize === 'xsmall' || viewSize === 'pictureInPicture') && 'sr-only'
                    )}
                >
                    {statusLabel}
                </span>
            )}
        </div>
    );
};
