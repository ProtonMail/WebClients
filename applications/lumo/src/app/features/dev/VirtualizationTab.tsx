import { useEffect, useState } from 'react';

import { c, msgid } from 'ttag';

import {
    MEASUREMENT_VIEWPORTS,
    OFFSCREEN_VIEWPORTS,
} from '../../components/Conversation/messageChain/virtualMessageChainScroll';

type RowBand = 'visible' | 'nearby' | 'premeasure' | 'distant';
type Row = { band: RowBand; hasValidHeight: boolean; mounted: boolean; skeleton: boolean };

type VirtualizationSnapshot = {
    mode: string;
    status: string;
    rows: Row[];
};

/** Read row positions from the DOM and check whether each cached height matches the current column width. */
const readRows = (chain: HTMLElement): Row[] => {
    const viewportTop = chain.getBoundingClientRect().top + chain.clientTop;
    const viewportHeight = chain.clientHeight;
    const viewportBottom = viewportTop + viewportHeight;
    const column = chain.querySelector('.lumo-message-chain__virtual-list');
    const width = column && String(column.clientWidth);
    const rows = chain.querySelectorAll<HTMLElement>(
        ':scope > .lumo-message-chain__virtual-list > :is([data-index], .lumo-message-chain__gap), :scope > .lumo-message-chain__row'
    );

    return Array.from(rows, (row) => {
        const { top, bottom } = row.getBoundingClientRect();
        const distance = Math.max(viewportTop - bottom, top - viewportBottom);
        let band: RowBand = 'distant';
        if (top < viewportBottom && bottom > viewportTop && bottom > top) band = 'visible';
        else if (distance <= OFFSCREEN_VIEWPORTS * viewportHeight) band = 'nearby';
        else if (distance <= MEASUREMENT_VIEWPORTS * viewportHeight) band = 'premeasure';
        const skeleton = row.hasAttribute('data-scroll-placeholder');
        return {
            band,
            hasValidHeight: row.dataset.measuredAtWidth === width,
            mounted: !skeleton && !row.classList.contains('lumo-message-chain__gap'),
            skeleton,
        };
    });
};

/** Show mount state and cached height independently for each message. */
const RowMap = ({ rows }: { rows: Row[] }) => {
    const mounted = rows.filter((row) => row.mounted).length;
    const cached = rows.filter((row) => row.hasValidHeight).length;
    // translator: mounted counts message rows excluding placeholders. cached counts rows with a valid cached height.
    const totals = c('lumo: Debug View').t`Mounted: ${mounted} · Layout cached: ${cached}`;
    const labels = {
        visible: c('lumo: Debug View').t`Visible`,
        nearby: c('lumo: Debug View').t`Nearby`,
        premeasure: c('lumo: Debug View').t`Peripheral`,
        distant: c('lumo: Debug View').t`Outermost`,
    };
    const nearbyLimit = OFFSCREEN_VIEWPORTS;
    const premeasureLimit = MEASUREMENT_VIEWPORTS;
    const firstRow = rows.findIndex((row) => row.band === 'visible') + 1;
    const lastRow = rows.findLastIndex((row) => row.band === 'visible') + 1;
    const visibleRange = firstRow === lastRow ? String(firstRow) : `${firstRow}–${lastRow}`;
    const ranges = {
        // translator: visibleRange is the range of message row numbers visible on screen.
        visible: firstRow ? c('lumo: Debug View').t`On screen · ${visibleRange}` : c('lumo: Debug View').t`On screen`,
        // translator: nearbyLimit is the distance from the viewport in viewport heights (H).
        nearby: c('lumo: Debug View').t`Up to ${nearbyLimit}H`,
        // translator: nearbyLimit and premeasureLimit are distances from the viewport in viewport heights (H).
        premeasure: c('lumo: Debug View').t`${nearbyLimit}H–${premeasureLimit}H`,
        // translator: premeasureLimit is the outer distance of the measurement band in viewport heights (H).
        distant: c('lumo: Debug View').t`Beyond ${premeasureLimit}H`,
    };

    return (
        <>
            <div className="debug-view-value--muted mt-2">{totals}</div>
            <ul className="debug-view-row-map m-0 mt-3 p-2" aria-label={c('lumo: Debug View').t`Message rows`}>
                {rows.map(({ band, hasValidHeight, mounted }, index) => {
                    const number = index + 1;
                    const group = labels[band];
                    // translator: number is the row's position in the chat, and group is its rendering band.
                    const rowLabel = c('lumo: Debug View').t`Row ${number} · ${group}`;
                    // translator: rowLabel identifies the message row and its rendering band.
                    const cachedRowLabel = c('lumo: Debug View').t`${rowLabel} · Cached height`;
                    const heightLabel = hasValidHeight ? cachedRowLabel : rowLabel;
                    // translator: heightLabel identifies the row, its rendering band, and any cached height.
                    const mountedRowLabel = c('lumo: Debug View').t`${heightLabel} · Mounted`;
                    const label = mounted ? mountedRowLabel : heightLabel;
                    return (
                        <li
                            key={number}
                            className="debug-view-row-square"
                            data-band={band}
                            data-cached-height={hasValidHeight || undefined}
                            title={label}
                            aria-label={label}
                        >
                            {mounted && <span aria-hidden="true">M</span>}
                        </li>
                    );
                })}
            </ul>
            <dl className="debug-view-row-legend m-0 mt-2">
                {(['visible', 'nearby', 'premeasure', 'distant'] satisfies RowBand[]).map((band) => {
                    const group = rows.filter((row) => row.band === band);
                    const skeletons = group.filter((row) => row.skeleton).length;
                    return (
                        <div key={band} className="debug-view-row-band p-2">
                            <dt data-band={band}>
                                <span>{labels[band]}</span>
                                <strong>{group.length}</strong>
                            </dt>
                            <dd className="debug-view-value--muted m-0">{ranges[band]}</dd>
                            {skeletons > 0 && (
                                // translator: skeletons is the number of mounted rows showing a temporary placeholder.
                                <dd className="debug-view-value--muted m-0">{c('lumo: Debug View')
                                    .t`Skeletons: ${skeletons}`}</dd>
                            )}
                        </div>
                    );
                })}
            </dl>
        </>
    );
};

/** Sample the transcript only while this diagnostic tab is open. */
export const VirtualizationTab = () => {
    const [snapshot, setSnapshot] = useState<VirtualizationSnapshot>();
    useEffect(() => {
        const update = () => {
            const chain = document.querySelector<HTMLElement>('.lumo-message-chain[data-rendering-mode]');
            const data = chain?.dataset;
            if (!chain || !data) {
                setSnapshot(undefined);
                return;
            }
            const mode =
                data.renderingMode === 'print'
                    ? c('lumo: Debug View').t`Print layout`
                    : data.renderingMode === 'virtual'
                      ? c('lumo: Debug View').t`Virtualized`
                      : c('lumo: Debug View').t`Full list`;
            const status =
                data.renderingPositioned === 'false'
                    ? c('lumo: Debug View').t`Positioning`
                    : data.renderingSeeking === 'true'
                      ? c('lumo: Debug View').t`Fast scrolling`
                      : c('lumo: Debug View').t`Ready`;
            const rows = readRows(chain);
            setSnapshot((previous) =>
                previous &&
                mode === previous.mode &&
                status === previous.status &&
                rows.length === previous.rows.length &&
                rows.every(
                    (row, index) =>
                        row.band === previous.rows[index].band &&
                        row.hasValidHeight === previous.rows[index].hasValidHeight &&
                        row.mounted === previous.rows[index].mounted &&
                        row.skeleton === previous.rows[index].skeleton
                )
                    ? previous
                    : { mode, status, rows }
            );
        };
        update();
        const timer = window.setInterval(update, 250);
        return () => window.clearInterval(timer);
    }, []);

    const rowCount = snapshot?.rows.length ?? 0;
    return (
        <section className="debug-view-tab-panel mb-4">
            {snapshot ? (
                <>
                    <div className="debug-view-row gap-2">
                        <span>
                            {snapshot.mode} · {snapshot.status}
                        </span>
                        <span className="debug-view-value--muted">
                            {c('lumo: Debug View').ngettext(msgid`${rowCount} row`, `${rowCount} rows`, rowCount)}
                        </span>
                    </div>
                    {snapshot.rows.length > 0 && <RowMap rows={snapshot.rows} />}
                </>
            ) : (
                <div className="debug-view-value--muted">{c('lumo: Debug View')
                    .t`Open a chat to inspect its rows.`}</div>
            )}
        </section>
    );
};
