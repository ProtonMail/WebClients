import { type MutableRefObject, type SyntheticEvent, useCallback, useEffect, useRef, useState } from 'react';

import { c } from 'ttag';

import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import DriveLogo from '@proton/components/components/logo/DriveLogo';

import { useVideoAutoPlay } from './hooks/useVideoAutoPlay';

import './VideoStreamingPreview.scss';

type VideoStreamingPreviewProps = {
    isLoading: boolean;
    videoStreaming: {
        url?: string;
        onVideoPlaybackError?: (error?: SyntheticEvent<HTMLVideoElement, Event>) => void;
        videoRef?: (element: HTMLVideoElement | null) => void;
        mountPlayer?: (mount: HTMLElement, onReady: () => void) => () => void;
    };
    imgThumbnailUrl?: string;
    isSharedFile?: boolean;
};

export function VideoSplash({ ready = false, thumbnail }: { ready?: boolean; thumbnail?: string }) {
    const label = c('Info').t`Loading video…`;
    return (
        <output
            className={ready ? 'video-splash video-splash--ready' : 'video-splash'}
            aria-hidden={ready}
            aria-label={label}
        >
            {thumbnail?.startsWith('blob:') && <img src={thumbnail} alt="" className="video-splash-thumbnail" />}
            <span className="video-splash-content" aria-hidden="true">
                <DriveLogo variant="glyph-only" scale={2} hasTitle={false} />
                <span className="video-splash-activity">{label}</span>
            </span>
        </output>
    );
}

export const VideoStreamingPreview: React.FC<VideoStreamingPreviewProps> = ({
    isSharedFile,
    imgThumbnailUrl,
    videoStreaming,
    isLoading,
}: VideoStreamingPreviewProps) => {
    const videoRef = useRef<HTMLVideoElement>(null);
    const mountRef = useRef<HTMLDivElement>(null);
    const mountPlayer = videoStreaming.mountPlayer;
    const [readyPlayer, setReadyPlayer] = useState<typeof mountPlayer>();
    useEffect(() => {
        if (!isLoading && mountPlayer && mountRef.current) {
            return mountPlayer(mountRef.current, () => setReadyPlayer(() => mountPlayer));
        }
    }, [isLoading, mountPlayer]);
    const videoAutoPlay = useVideoAutoPlay();
    const objectRef = videoAutoPlay?.videoRef || videoRef;
    const attachStreamingRef = videoStreaming.videoRef;
    // Keep the autoplay/local ref working while also giving the MSE pump (if any)
    // a handle on the element so it can read `currentTime` for backpressure.
    const setVideoRef = useCallback(
        (element: HTMLVideoElement | null) => {
            (objectRef as MutableRefObject<HTMLVideoElement | null>).current = element;
            attachStreamingRef?.(element);
        },
        [objectRef, attachStreamingRef]
    );
    const handleBrokenVideo = useCallback(
        (event: SyntheticEvent<HTMLVideoElement, Event>) => {
            videoStreaming.onVideoPlaybackError?.(event);
        },
        [videoStreaming]
    );

    if (!isLoading && mountPlayer) {
        return (
            <div className="relative w-full h-full">
                <div ref={mountRef} className="w-full h-full p-8" />
                <VideoSplash ready={readyPlayer === mountPlayer} thumbnail={imgThumbnailUrl} />
            </div>
        );
    }

    return (
        <div
            className={`flex w-full h-full justify-center items-center flex-1 overflow-auto ${isSharedFile ? 'pb-8 md:pb-12' : ''}`}
        >
            {!isLoading ? (
                <div className="w-full h-full p-8 flex justify-center items-center">
                    {/* eslint-disable-next-line jsx-a11y/media-has-caption*/}
                    <video
                        poster={imgThumbnailUrl}
                        ref={setVideoRef}
                        onError={handleBrokenVideo}
                        onCanPlay={videoAutoPlay?.handleCanPlay}
                        src={videoStreaming.url}
                        className="w-full h-full object-contain drive-video-player"
                        controls
                        muted={videoAutoPlay?.muted}
                    />
                </div>
            ) : (
                <CircleLoader />
            )}
        </div>
    );
};
