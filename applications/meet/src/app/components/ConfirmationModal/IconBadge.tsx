import type { IconComponent } from '@proton/icons/component';
import clsx from '@proton/utils/clsx';

type IconBadgeColor = 'red' | 'green';

const glyphColors: Record<IconBadgeColor, string> = {
    red: 'var(--ui-red-interaction-norm-major-1)',
    green: 'var(--ui-green-interaction-minor-1)',
};

interface IconBadgeProps {
    color: IconBadgeColor;
    Icon: IconComponent;
}

export const IconBadge = ({ color, Icon }: IconBadgeProps) => (
    <div
        aria-hidden="true"
        className={clsx(
            `meet-background-${color}`,
            'w-custom h-custom rounded-full flex items-center justify-center shrink-0'
        )}
        style={{ '--w-custom': '5rem', '--h-custom': '5rem', color: glyphColors[color] }}
    >
        <Icon size={10} />
    </div>
);
