import { clsx } from 'clsx';
import { c } from 'ttag';

import './LayoutPreview.scss';

export interface MarkedPart {
    index: number;
    /** As shares of the width and height of what shows it */
    rect: { x0: number; y0: number; x1: number; y1: number };
    label: string;
}

export interface PartPicking {
    activeIndex?: number;
    isEdited: (index: number) => boolean;
    hasComment: (index: number) => boolean;
    onPick: (index: number, anchor: HTMLElement) => void;
}

const toShare = (share: number) => `${share * 100}%`;

export const PartMarks = ({ parts, picking }: { parts: MarkedPart[]; picking: PartPicking }) => (
    <>
        {parts.map(({ index, rect, label }, at) => {
            // translator: names a paragraph of a translation that can be clicked to change it, e.g. "Change: The library opens at nine…"
            const name = c('Action').t`Change: ${label}`;
            return (
                <button
                    // A part can lie twice in one place, as in two columns of a page.
                    // eslint-disable-next-line react/no-array-index-key
                    key={`${index}:${at}`}
                    type="button"
                    className={clsx(
                        'translate-layout__part',
                        picking.activeIndex === index && 'translate-layout__part--active',
                        picking.isEdited(index) && 'translate-layout__part--edited',
                        picking.hasComment(index) && 'translate-layout__part--commented'
                    )}
                    style={{
                        top: toShare(rect.y0),
                        left: toShare(rect.x0),
                        width: toShare(rect.x1 - rect.x0),
                        height: toShare(rect.y1 - rect.y0),
                    }}
                    aria-label={name}
                    aria-haspopup="dialog"
                    aria-expanded={picking.activeIndex === index}
                    onClick={(event) => picking.onPick(index, event.currentTarget)}
                />
            );
        })}
    </>
);
