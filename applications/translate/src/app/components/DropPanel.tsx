import type { ReactNode } from 'react';

import './DropPanel.scss';

interface Props {
    icon?: ReactNode;
    caption?: string;
    title: string;
    description: string;
    children: ReactNode;
    isAlert?: boolean;
    /** Room for plan cards side by side. */
    isWide?: boolean;
}

export const DropPanel = ({ icon, caption, title, description, children, isAlert = false, isWide = false }: Props) => (
    // The panel is centred by its margins: in a window too low for it, its top stays in reach.
    <div className="translate-drop absolute inset-0 flex p-4 md:p-6 overflow-auto">
        <div
            className="translate-drop__panel flex flex-column flex-nowrap items-center gap-5 w-full max-w-custom m-auto px-6 py-8 md:p-8 radius-16 text-center"
            style={{ '--max-w-custom': isWide ? '64rem' : '440px' }}
        >
            {icon && <span className="translate-drop__icon flex shrink-0">{icon}</span>}
            <div className="flex flex-column flex-nowrap gap-2 max-w-full" role={isAlert ? 'alert' : undefined}>
                {caption && (
                    <p className="m-0 lumo-body-small lumo-color-glyph-mid text-ellipsis" title={caption}>
                        {caption}
                    </p>
                )}
                <p className="m-0 lumo-title-large lumo-color-glyph">{title}</p>
                <p className="translate-drop__description m-0 lumo-body-medium lumo-color-glyph-mid">{description}</p>
            </div>
            {children}
        </div>
    </div>
);
