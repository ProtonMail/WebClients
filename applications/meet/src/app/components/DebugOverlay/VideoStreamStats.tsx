import { useEffect, useState } from 'react';

import type { LocalTrackPublication, RemoteTrackPublication } from 'livekit-client';
import { c } from 'ttag';

interface VideoStream {
    // The simulcast layer of a sent stream, absent on a received one
    rid?: string;
    width?: number;
    height?: number;
    framesPerSecond?: number;
    isActive: boolean;
}

const STATS_REFRESH_MS = 1000;

const getVideoStreams = async (publication: LocalTrackPublication | RemoteTrackPublication) => {
    const report = await publication.track?.getRTCStatsReport();
    const streams: VideoStream[] = [];
    report?.forEach((stats) => {
        if (stats.type === 'inbound-rtp' || stats.type === 'outbound-rtp') {
            streams.push({
                rid: stats.rid,
                width: stats.frameWidth,
                height: stats.frameHeight,
                framesPerSecond: stats.framesPerSecond,
                isActive: stats.active !== false,
            });
        }
    });
    return streams.sort((a, b) => (a.width ?? 0) - (b.width ?? 0));
};

const formatStream = ({ width, height, framesPerSecond, isActive }: VideoStream) => {
    if (!isActive || !width || !height) {
        // Also a layer dynacast paused because nobody receives it
        return c('Info').t`No frames`;
    }
    return `${width}×${height} @ ${framesPerSecond ?? 0} fps`;
};

export const VideoStreamStats = ({ publication }: { publication?: LocalTrackPublication | RemoteTrackPublication }) => {
    const [streams, setStreams] = useState<VideoStream[]>([]);

    useEffect(() => {
        if (!publication) {
            setStreams([]);
            return;
        }
        let isStopped = false;
        const refresh = () => {
            getVideoStreams(publication)
                .then((next) => {
                    if (!isStopped) {
                        setStreams(next);
                    }
                })
                .catch(() => {});
        };
        refresh();
        const interval = setInterval(refresh, STATS_REFRESH_MS);
        return () => {
            isStopped = true;
            clearInterval(interval);
        };
    }, [publication]);

    return streams.map((stream, index) => (
        <div key={stream.rid ?? index} className="debug-pub-row">
            <span className="debug-label">
                {stream.rid ? c('Label').t`Layer ${stream.rid}` : c('Label').t`Received`}:
            </span>
            <span className="debug-monospace">{formatStream(stream)}</span>
        </div>
    ));
};
