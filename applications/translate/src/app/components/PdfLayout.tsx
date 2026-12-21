import type { RefObject } from 'react';
import { memo, useEffect, useRef, useState } from 'react';

import { clsx } from 'clsx';

import type { LayoutState } from '../hooks/useLayoutTranslation';
import { usePagePictures } from '../hooks/usePagePictures';
import type { LayoutClient } from '../layout/LayoutClient';
import type { PdfVersion } from '../layout/messages';
import type { PageEditing } from './PdfPage';
import { PdfPage } from './PdfPage';

interface Props {
    state: LayoutState;
    version: PdfVersion;
    clientRef: RefObject<LayoutClient | undefined>;
    bare?: boolean;
    editing?: PageEditing;
}

type ListedPageProps = Props & { number: number };

const getScroller = (element: HTMLElement) => {
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
        const { overflowY } = getComputedStyle(parent);
        if (overflowY === 'auto' || overflowY === 'scroll') {
            return parent;
        }
    }
    return null;
};

/**
 * The state changes with every paragraph translated: only the page it is on is drawn again. Once the PDF is finished,
 * a page is drawn again when it is made again with the reader's changes, and when what they can pick on it changes.
 */
const isSamePage = (previous: ListedPageProps, next: ListedPageProps) =>
    previous.number === next.number &&
    previous.version === next.version &&
    previous.bare === next.bare &&
    previous.clientRef === next.clientRef &&
    previous.state.status === next.state.status &&
    previous.state.revision === next.state.revision &&
    previous.editing === next.editing &&
    previous.state.pages?.[previous.number] === next.state.pages?.[next.number];

const ListedPage = memo(({ number, state, version, clientRef, bare, editing }: ListedPageProps) => {
    const ref = useRef<HTMLDivElement>(null);
    const [width, setWidth] = useState(0);
    const [isNear, setIsNear] = useState(false);

    useEffect(() => {
        if (!ref.current) {
            return;
        }
        const observer = new IntersectionObserver(
            ([entry]) => {
                setIsNear(entry.isIntersecting);
                setWidth(entry.boundingClientRect.width);
            },
            { root: getScroller(ref.current), rootMargin: '50%' }
        );
        observer.observe(ref.current);
        return () => observer.disconnect();
    }, []);

    const getPicture = usePagePictures({ state, clientRef, version, wanted: isNear ? [number] : [], width });
    const page = state.pages![number];
    return (
        <div
            ref={ref}
            className={clsx('flex-none overflow-hidden', !bare && 'border lumo-border radius-8')}
            style={{ aspectRatio: page.size.join(' / ') }}
        >
            {isNear && (
                <PdfPage number={number} page={page} version={version} picture={getPicture(number)} editing={editing} />
            )}
        </div>
    );
}, isSamePage);
ListedPage.displayName = 'ListedPage';

export const PdfLayout = (props: Props) => (
    <div className={clsx('flex flex-column flex-nowrap', props.bare ? 'gap-2' : 'gap-4')}>
        {props.state.pages?.map((_, number) => (
            // Pages never change places.
            // eslint-disable-next-line react/no-array-index-key
            <ListedPage key={number} number={number} {...props} />
        ))}
    </div>
);
