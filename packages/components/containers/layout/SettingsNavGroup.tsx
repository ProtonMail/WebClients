import { Children, type ReactNode, isValidElement } from 'react';

import clsx from '@proton/utils/clsx';

import { useIsNgc } from '../../hooks/useIsNgc';
import { getIsSubsectionAvailable } from './helper';
import type { SubSectionConfig } from './interface';
import { SettingsLayoutVariant } from './interface';

interface Props {
    title?: string;
    description?: string;
    subsections?: SubSectionConfig[];
    children: ReactNode;
    variant?: SettingsLayoutVariant;
    header?: ReactNode;
}

/**
 * Groups a set of navigation items (links, cards, etc.) under a titled section
 * on a settings overview page. When `subsections` is provided, children are filtered
 * positionally using `getIsSubsectionAvailable`, mirroring `PrivateMainSettingsArea`.
 * Renders nothing if all children are unavailable.
 */
const SettingsNavGroup = ({ title, description, subsections, header, children, variant }: Props) => {
    const isNgc = useIsNgc();
    const visibleChildren = Children.toArray(children).map((child, i) => {
        if (!isValidElement(child)) {
            return null;
        }
        const subsectionConfig = subsections?.[i];
        if (subsectionConfig && !getIsSubsectionAvailable(subsectionConfig)) {
            return null;
        }
        return child;
    });

    if (!visibleChildren.some(Boolean)) {
        return null;
    }

    return (
        <div>
            {title && <h2 className="text-lg text-semibold m-0 mb-1">{title}</h2>}
            {description && <p className="color-weak m-0 mb-4">{description}</p>}
            <div
                className={clsx(
                    'flex flex-column overflow-hidden rounded-xl',
                    variant !== SettingsLayoutVariant.Mobile && !isNgc && 'shadow-norm'
                )}
            >
                {header}
                {visibleChildren}
            </div>
        </div>
    );
};

export default SettingsNavGroup;
