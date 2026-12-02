import { useEffect, useState } from 'react';

import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import { sanitizeMimeType } from '@proton/shared/lib/helpers/mimetype';

import UnsupportedPreview from './UnsupportedPreview';

interface Props {
    mimeType: string;
    contents: Uint8Array<ArrayBuffer>[];
    onDownload?: () => void;
    downloadFeedback?: boolean;
}

const AudioPreview = ({ contents, mimeType, onDownload, downloadFeedback }: Props) => {
    const [url, setUrl] = useState<string>();
    const [error, setError] = useState(false);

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

    const handleBrokenAudio = () => {
        setError(true);
    };

    if (error) {
        return (
            <div className="flex flex-auto relative">
                <UnsupportedPreview onDownload={onDownload} downloadFeedback={downloadFeedback} type="audio" />
            </div>
        );
    }
    return (
        <div className="flex w-full h-full">
            <div className="m-auto w-full md:w-1/2">
                {url ? (
                    <audio className="w-full" onError={handleBrokenAudio} src={url} controls>
                        <track kind="captions" />
                    </audio>
                ) : (
                    <CircleLoader />
                )}
            </div>
        </div>
    );
};

export default AudioPreview;
