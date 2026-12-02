import { useEffect, useRef, useState } from 'react';

import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import { sanitizeMimeType } from '@proton/shared/lib/helpers/mimetype';

import UnsupportedPreview from './UnsupportedPreview';
import { useVideoAutoPlay } from './hooks/useVideoAutoPlay';

interface Props {
    mimeType: string;
    contents: Uint8Array<ArrayBuffer>[];
    onDownload?: () => void;
    downloadFeedback?: boolean;
    isSharedFile?: boolean;
}

const VideoPreview = ({ contents, mimeType, onDownload, downloadFeedback, isSharedFile }: Props) => {
    const [url, setUrl] = useState<string>();
    const [error, setError] = useState(false);
    const videoRef = useRef<HTMLVideoElement>(null);
    const videoAutoPlay = useVideoAutoPlay();

    useEffect(() => {
        // Never the raw media type: a script-capable type would let the Blob URL open as a document
        const newUrl = URL.createObjectURL(new Blob(contents, { type: sanitizeMimeType(mimeType) }));
        setUrl(newUrl);
        return () => {
            if (newUrl) {
                URL.revokeObjectURL(newUrl);
            }
        };
    }, [contents, mimeType]);

    const handleBrokenVideo = () => {
        setError(true);
    };

    if (error) {
        return (
            <div className="flex flex-auto relative">
                <UnsupportedPreview onDownload={onDownload} downloadFeedback={downloadFeedback} type="video" />
            </div>
        );
    }
    return (
        <div
            className={`flex w-full h-full justify-center items-center flex-1 overflow-auto ${isSharedFile ? 'pb-8 md:pb-12' : ''}`}
        >
            {url ? (
                <video
                    ref={videoAutoPlay?.videoRef || videoRef}
                    onError={handleBrokenVideo}
                    onCanPlay={videoAutoPlay?.handleCanPlay}
                    src={url}
                    className="max-w-full max-h-full object-contain"
                    controls
                    muted={videoAutoPlay?.muted}
                >
                    <track kind="captions" />
                </video>
            ) : (
                <CircleLoader />
            )}
        </div>
    );
};

export default VideoPreview;
