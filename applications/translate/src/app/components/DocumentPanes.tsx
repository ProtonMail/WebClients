import type { ReactNode } from 'react';

import './DocumentPanes.scss';

interface Props {
    original: ReactNode;
    translation: ReactNode;
    originalTools: ReactNode;
    translationTools: ReactNode;
    body?: ReactNode;
    /**
     * Over the bottom of what scrolls, just above the tools however many lines they take: the page turner. The pages
     * and it then share a box of their own.
     */
    overlay?: ReactNode;
}

export const DocumentPanes = ({ original, translation, originalTools, translationTools, body, overlay }: Props) => {
    const main = body ?? (
        <div className="translate-document__scroll flex-1 min-h-0 overflow-auto">
            <div className="flex flex-nowrap min-h-full">
                <div className="translate-document__pane translate-document__pane--original">{original}</div>
                <div className="translate-document__pane translate-document__pane--translation lumo-bg-panel">
                    {translation}
                </div>
            </div>
        </div>
    );
    return (
        <>
            {overlay ? (
                <div className="relative flex-1 flex flex-column flex-nowrap min-h-0">
                    {main}
                    {overlay}
                </div>
            ) : (
                main
            )}
            <div className="translate-document__bottom flex flex-nowrap shrink-0">
                <div className="translate-document__pane translate-document__pane--original translate-document__tools flex flex-nowrap items-center gap-2 px-4 md:px-6 py-3">
                    {originalTools}
                </div>
                <div className="translate-document__pane translate-document__pane--translation translate-document__tools flex flex-wrap items-center justify-end gap-2 px-4 md:px-6 py-3 lumo-bg-panel">
                    {translationTools}
                </div>
            </div>
        </>
    );
};
