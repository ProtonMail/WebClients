const RAW_LEVEL_WINDOW_SAMPLES = 32768;

const INT16_MAX = 32767;

export const isDigitalSilence = (samples: Float32Array) =>
    samples.every((sample) => Math.round(Math.abs(sample) * INT16_MAX) === 0);

export const createRawLevelMeter = (audioContext: AudioContext) => {
    const analyser = audioContext.createAnalyser();
    analyser.fftSize = RAW_LEVEL_WINDOW_SAMPLES;
    const samples = new Float32Array(analyser.fftSize);
    let meteredTrack: MediaStreamTrack | undefined;
    let source: MediaStreamAudioSourceNode | undefined;

    const connectSource = (captureTrack: MediaStreamTrack) => {
        try {
            const trackSource = audioContext.createMediaStreamSource(new MediaStream([captureTrack]));
            trackSource.connect(analyser);
            return trackSource;
        } catch {
            return undefined;
        }
    };

    const meter = (captureTrack: MediaStreamTrack) => {
        if (captureTrack === meteredTrack) {
            return;
        }
        source?.disconnect();
        meteredTrack = captureTrack;
        source = connectSource(captureTrack);
    };

    return {
        isSilent: (captureTrack: MediaStreamTrack): boolean | undefined => {
            meter(captureTrack);
            if (!source || audioContext.state !== 'running') {
                return undefined;
            }
            analyser.getFloatTimeDomainData(samples);
            return isDigitalSilence(samples);
        },
        disconnect: () => source?.disconnect(),
    };
};

export type RawLevelMeter = ReturnType<typeof createRawLevelMeter>;
