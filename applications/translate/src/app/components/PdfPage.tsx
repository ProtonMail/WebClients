import type { CSSProperties } from 'react';
import { useRef } from 'react';

import { clsx } from 'clsx';
import { c } from 'ttag';

import type { PageState } from '../hooks/useLayoutTranslation';
import type { PdfVersion } from '../layout/messages';
import type { Rect } from '../layout/pdf/geometry';
import { Morph } from './Morph';
import type { PartPicking } from './PartMarks';
import { PartMarks } from './PartMarks';
import { Picture } from './Picture';

import './LayoutPreview.scss';

export interface PagePart {
    index: number;
    /** In the units of the page's size */
    rect: Rect;
    label: string;
}

export interface PageEditing extends PartPicking {
    getParts: (page: number) => PagePart[];
}

interface Props {
    number: number;
    page: PageState;
    version: PdfVersion;
    picture?: ImageBitmap;
    editing?: PageEditing;
}

export const PdfPage = ({ number, page, version, picture, editing }: Props) => {
    // While a better picture is being drawn, the last one stays.
    const lastRef = useRef<ImageBitmap | undefined>(undefined);
    lastRef.current = picture ?? lastRef.current;
    const shown = lastRef.current;

    const isUnfinished = version === 'translated' && !page.isFinished;
    const isWaiting = isUnfinished && !page.isTranslated;
    const pageNumber = number + 1;
    const { place, share = 0 } = page;
    const [pageWidth, pageHeight] = page.size;
    const toShare = (length: number, whole: number) => `${(length / whole) * 100}%`;
    return (
        <div
            className={clsx(
                'translate-layout__page',
                isWaiting && !place && 'translate-layout__page--waiting',
                isUnfinished && !page.picture && 'translate-layout__page--untranslated'
            )}
            style={{ aspectRatio: page.size.join(' / ') }}
            aria-busy={isUnfinished}
        >
            {shown && (
                <Morph id={shown} className="h-full">
                    <Picture
                        picture={shown}
                        label={c('Label').t`Page ${pageNumber}`}
                        className="translate-layout__page-picture"
                    />
                </Morph>
            )}
            {editing && version === 'translated' && page.isFinished && (
                <PartMarks
                    parts={editing.getParts(number).map(({ rect, ...part }) => ({
                        ...part,
                        rect: {
                            x0: rect.x0 / pageWidth,
                            y0: rect.y0 / pageHeight,
                            x1: rect.x1 / pageWidth,
                            y1: rect.y1 / pageHeight,
                        },
                    }))}
                    picking={editing}
                />
            )}
            {isWaiting && place && (
                <div
                    className="translate-layout__place"
                    style={
                        {
                            top: toShare(place.y0, pageHeight),
                            left: toShare(place.x0, pageWidth),
                            width: toShare(place.x1 - place.x0, pageWidth),
                            height: toShare(place.y1 - place.y0, pageHeight),
                            '--share': share,
                        } as CSSProperties
                    }
                />
            )}
        </div>
    );
};
