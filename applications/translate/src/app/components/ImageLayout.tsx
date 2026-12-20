import type { CSSProperties } from 'react';
import { useEffect, useState } from 'react';

import { clsx } from 'clsx';
import { c, msgid } from 'ttag';

import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';

import type { LayoutState } from '../hooks/useLayoutTranslation';
import { Morph } from './Morph';
import type { MarkedPart, PartPicking } from './PartMarks';
import { PartMarks } from './PartMarks';
import { Picture } from './Picture';

import './LayoutPreview.scss';

interface Props {
    originalUrl: string;
    state: LayoutState;
    fit?: CSSProperties;
    editing?: { parts: MarkedPart[]; picking: PartPicking };
}

export const ImageLayout = ({ originalUrl, state: { lines, openLines, preview, image }, fit, editing }: Props) => {
    const [resultUrl, setResultUrl] = useState<string>();

    useEffect(() => {
        if (!image) {
            setResultUrl(undefined);
            return;
        }
        let isCurrent = true;
        const url = URL.createObjectURL(image.blob);
        const result = new Image();
        result.src = url;
        // Shown once it is decoded, so that it can take the place of the last preview without a gap
        const show = () => isCurrent && setResultUrl(url);
        result.decode().then(show, show);
        return () => {
            isCurrent = false;
            URL.revokeObjectURL(url);
        };
    }, [image]);

    const label = c('Label').t`Translated image`;
    const renderPicture = () => {
        if (resultUrl) {
            return <img src={resultUrl} alt={label} className="translate-layout__picture" />;
        }
        if (preview) {
            return <Picture picture={preview} label={label} className="translate-layout__picture" />;
        }
        return <img src={originalUrl} alt="" className="translate-layout__picture" />;
    };

    const open = openLines && new Set(openLines.map(String));
    const renderMarks = () =>
        lines && (
            <svg
                className="translate-layout__lines"
                viewBox={`0 0 ${lines.width} ${lines.height}`}
                preserveAspectRatio="none"
                aria-hidden="true"
            >
                {lines.quads.map((quad) => {
                    const isOpen = !image && (!open || open.has(String(quad)));
                    return (
                        <polygon
                            key={String(quad)}
                            points={quad.join(' ')}
                            className={isOpen ? undefined : 'translate-layout__line--done'}
                        />
                    );
                })}
            </svg>
        );

    return (
        <div className="translate-layout__image translate-image__fit" style={fit}>
            <Morph id={resultUrl ?? preview ?? originalUrl}>{renderPicture()}</Morph>
            {renderMarks()}
            {resultUrl && editing && <PartMarks parts={editing.parts} picking={editing.picking} />}
        </div>
    );
};

export const ImageProgress = ({
    state: { lines, progress },
    className,
}: Pick<Props, 'state'> & { className?: string }) => {
    const renderStatus = () => {
        if (!lines) {
            return c('Info').t`Looking for text…`;
        }
        const done = progress?.done ?? 0;
        const total = progress?.total ?? lines.quads.length;
        return progress?.stage === 'translating'
            ? // translator: how many lines of text in an image are translated so far, e.g. "Translating: 12 of 45 lines"
              c('Info').ngettext(
                  msgid`Translating: ${done} of ${total} line`,
                  `Translating: ${done} of ${total} lines`,
                  total
              )
            : // translator: how many lines of text in an image are read so far, e.g. "Reading: 12 of 45 lines"
              c('Info').ngettext(msgid`Reading: ${done} of ${total} line`, `Reading: ${done} of ${total} lines`, total);
    };

    return (
        <output className={clsx('flex flex-nowrap items-center gap-2 lumo-body-small lumo-color-glyph-mid', className)}>
            <CircleLoader size="small" className="shrink-0" />
            {renderStatus()}
        </output>
    );
};
