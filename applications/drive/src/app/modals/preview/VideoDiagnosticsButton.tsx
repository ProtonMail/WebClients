import { useEffect, useState } from 'react';

import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import { Button } from '@proton/atoms/Button/Button';
import Modal from '@proton/components/components/modalTwo/Modal';
import ModalContent from '@proton/components/components/modalTwo/ModalContent';
import ModalFooter from '@proton/components/components/modalTwo/ModalFooter';
import ModalHeader from '@proton/components/components/modalTwo/ModalHeader';
import type { ModalStateProps } from '@proton/components/components/modalTwo/useModalState';
import { useModalTwoStatic } from '@proton/components/components/modalTwo/useModalTwo';
import { IcBug } from '@proton/icons/icons/IcBug';
import { IcChevronDown } from '@proton/icons/icons/IcChevronDown';
import { IcChevronUp } from '@proton/icons/icons/IcChevronUp';
import downloadFile from '@proton/shared/lib/helpers/downloadFile';
import humanSize from '@proton/shared/lib/helpers/humanSize';

import { formatVideoDuration } from '../../utils/formatVideoDuration';
import type { VideoDiagnostics } from './videoDiagnostics';

export function VideoDiagnosticsButton({ diagnostics }: { diagnostics: VideoDiagnostics }) {
    const [modal, showModal] = useModalTwoStatic(VideoDiagnosticsModal);
    const title = c('Action').t`Video diagnostics`;
    return (
        <>
            <Button icon shape="ghost" title={title} aria-label={title} onClick={() => showModal({ diagnostics })}>
                <IcBug size={5} />
            </Button>
            {modal}
        </>
    );
}

type DetailRow = [string, string | number | undefined];

function DetailRows({ rows }: { rows: DetailRow[] }) {
    return (
        <dl className="m-0">
            {rows.map(([name, value]) => (
                <div key={name} className="flex justify-space-between gap-2 py-1">
                    <dt className="color-weak">{name}</dt>
                    <dd className="m-0">{value ?? c('Label').t`Unavailable`}</dd>
                </div>
            ))}
        </dl>
    );
}

type CpuObserver = {
    observe(source: 'cpu'): Promise<void>;
    disconnect(): void;
};

function PerformanceDetails({ playback }: Pick<ReturnType<VideoDiagnostics['display']>, 'playback'>) {
    const [pressure, setPressure] = useState<string>();
    useEffect(() => {
        const { PressureObserver } = window as Window & {
            PressureObserver?: new (callback: (records: { state: string }[]) => void) => CpuObserver;
        };
        if (!PressureObserver) {
            return;
        }
        const labels = new Map([
            ['nominal', c('Label').t`Normal`],
            ['fair', c('Label').t`Moderate`],
            ['serious', c('Label').t`High`],
            ['critical', c('Label').t`Critical`],
        ]);
        const observer = new PressureObserver((records) => setPressure(labels.get(records.at(-1)?.state ?? '')));
        // Availability also depends on device support and permissions policy.
        void observer.observe('cpu').catch(() => observer.disconnect());
        return () => observer.disconnect();
    }, []);

    const heap = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize;
    const { droppedFrames, totalFrames, decodeMs } = playback ?? {};
    const rows: DetailRow[] = [
        [c('Label').t`System CPU pressure`, pressure],
        [c('Label').t`Estimated JavaScript heap`, heap ? humanSize({ bytes: heap }) : undefined],
        [
            c('Label').t`Dropped frames since last reload`,
            totalFrames && droppedFrames !== undefined ? droppedFrames + ' / ' + totalFrames : undefined,
        ],
        [
            c('Label').t`Sampled frame decode time`,
            decodeMs !== undefined ? decodeMs.toLocaleString() + ' ms' : undefined,
        ],
    ];
    return (
        <>
            <div className="mt-2 mb-1">
                <DetailRows rows={rows} />
            </div>
            <p className="text-sm color-weak m-0">{c('Info')
                .t`The browser does not report CPU, GPU or total RAM usage for this player.`}</p>
        </>
    );
}

function VideoDiagnosticsModal({ diagnostics, ...modalProps }: ModalStateProps & { diagnostics: VideoDiagnostics }) {
    const { createNotification } = useNotifications();
    const [expanded, setExpanded] = useState(false);
    const [data, setData] = useState(diagnostics.display);
    useEffect(() => {
        const timer = setInterval(() => setData(diagnostics.display()), 1000);
        return () => clearInterval(timer);
    }, [diagnostics]);

    useEffect(() => {
        if (expanded && modalProps.open) {
            return diagnostics.monitorPerformance();
        }
    }, [diagnostics, expanded, modalProps.open]);

    const download = () => {
        try {
            const json = JSON.stringify(diagnostics.snapshot(), null, 2);
            downloadFile(new Blob([json], { type: 'application/json' }), 'drive-video-diagnostics.json');
        } catch {
            createNotification({ type: 'error', text: c('Error').t`Could not download logs` });
        }
    };

    const { profile, width, height, seconds, fileSize } = data;
    const details = profile?.details;
    const format = data.format === 'quicktime' ? 'QuickTime (MOV)' : data.format.toUpperCase();
    const mbps = (value?: number) =>
        value !== undefined ? value.toLocaleString(undefined, { maximumSignificantDigits: 3 }) + ' Mb/s' : undefined;
    const videoCodecs = {
        avc: 'H.264 (AVC)',
        hevc: 'H.265 (HEVC)',
        vp8: 'VP8',
        vp9: 'VP9',
        av1: 'AV1',
        other: undefined,
    };
    const groups: { label: string; rows: DetailRow[] }[] = [
        {
            label: c('Label').t`File`,
            rows: [
                [c('Label').t`Format`, format],
                [c('Label').t`Size`, fileSize && humanSize({ bytes: fileSize })],
                [
                    c('Label').t`Duration`,
                    seconds && Number.isFinite(seconds) ? formatVideoDuration(seconds) : undefined,
                ],
                [c('Label').t`Average bitrate`, mbps(data.bitrate)],
            ],
        },
        {
            label: c('Label').t`Video`,
            rows: [
                [c('Label').t`Resolution`, width && height ? width + ' × ' + height : undefined],
                [c('Label').t`Video codec`, profile && videoCodecs[profile.video]],
                [
                    c('Label').t`Estimated frame rate`,
                    details?.fps && details.fps.toLocaleString(undefined, { maximumFractionDigits: 2 }) + ' fps',
                ],
                [c('Label').t`Estimated video bitrate`, mbps(details?.videoMbps)],
            ],
        },
        {
            label: c('Label').t`Audio`,
            rows: [
                [
                    c('Label').t`Audio codec`,
                    profile && profile.audio !== 'none' && profile.audio !== 'other'
                        ? profile.audio.toUpperCase()
                        : undefined,
                ],
                [c('Label').t`Converted to`, details?.outputCodec?.toUpperCase()],
                [c('Label').t`Audio tracks`, details?.audioTracks],
                [c('Label').t`Channels`, details?.channels],
                [
                    c('Label').t`Sample rate`,
                    details?.sampleRate && (details.sampleRate / 1000).toLocaleString() + ' kHz',
                ],
                [c('Label').t`Estimated audio bitrate`, details?.audioKbps && Math.round(details.audioKbps) + ' kb/s'],
            ],
        },
    ];
    return (
        <Modal {...modalProps}>
            <ModalHeader title={c('Title').t`Video diagnostics`} />
            <ModalContent>
                {data.readMbps !== undefined && (
                    <div className="rounded-lg bg-weak p-3 mb-3">
                        <div className="flex justify-space-between gap-2 text-bold">
                            <span>{c('Label').t`Drive read speed`}</span>
                            <span>{mbps(data.readMbps)}</span>
                        </div>
                        <div className="text-sm color-weak mt-1">{c('Info')
                            .t`Based on recent reads, including download and decryption.`}</div>
                    </div>
                )}
                {groups.map(({ label, rows }) => {
                    const visible = rows.filter(([, value]) => value !== undefined);
                    return (
                        visible.length > 0 && (
                            <section key={label} className="mb-3">
                                <h3 className="text-bold text-rg mb-1">{label}</h3>
                                <DetailRows rows={visible} />
                            </section>
                        )
                    );
                })}
                <Button fullWidth aria-expanded={expanded} onClick={() => setExpanded((open) => !open)}>
                    <span className="flex items-center justify-space-between w-full text-bold">
                        {c('Label').t`Performance`}
                        {expanded ? <IcChevronUp aria-hidden="true" /> : <IcChevronDown aria-hidden="true" />}
                    </span>
                </Button>
                {expanded && modalProps.open && <PerformanceDetails playback={data.playback} />}
            </ModalContent>
            <ModalFooter>
                <Button onClick={modalProps.onClose}>{c('Action').t`Close`}</Button>
                <Button color="norm" onClick={download}>{c('Action').t`Download logs`}</Button>
            </ModalFooter>
        </Modal>
    );
}
