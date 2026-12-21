import { useCallback, useEffect, useRef, useState } from 'react';

import { DEFAULT_LUMO_PUB_KEY } from '@proton/lumo-api-client/core/encryption';
import { RequestEncryptionParams } from '@proton/lumo-api-client/core/encryptionParams';
import { downsampleTo16kHzPCM16 } from '@proton/lumo-api-client/core/realtime-audio';

import { whenCryptoReady } from '../lib/cryptoReady';

/*
 * Lumo's dictation hook (applications/lumo/src/app/components/Composer/hooks/useDictation.ts), copied
 * with three changes: the realtime host follows Translate's domain, encryption is always on, as for
 * translations, and dictation stops with an error rather than send audio in plaintext. Merging the two into one shared hook is
 * tracked in web/clients#21.
 */
const ENABLE_U2L_ENCRYPTION = true;

// Routed to Lumo's realtime backend; see utilities/local-sso/redirections.map for local development.
const REALTIME_ENDPOINT = 'ai/v1/realtime';
const AUDIO_BUFFER_SIZE = 4096;
// Non-final commits must be sent periodically while streaming, or the scheduler never starts a
// turn and no deltas come back until the very last (final) commit — see send_mic_audio in
// lumo-infra's python/lumo.py, which flushes a non-final commit every ~1s of audio.
const APPENDS_PER_COMMIT = 12;

// Simple energy-based VAD: skip sending chunks that are just silence/background noise, so we're
// not paying to transcribe (or bandwidth-shipping) dead air. RMS is computed on the raw [-1, 1]
// float samples before downsampling/encoding. The hangover keeps sending for a few chunks after
// volume drops below threshold, so we don't clip a trailing consonant right as someone finishes
// a word — only a genuinely sustained pause gets skipped.
const SILENCE_RMS_THRESHOLD = 0.01;
const SILENCE_HANGOVER_SEC = 2;

interface SessionUpdate {
    type: 'session.update';
    session?: { input_audio_transcription: { language: string } };
    lumo?: { request_key: string; request_id: string; encrypted: boolean };
}

/** The same cases as Meet's microphone test */
export type MicrophoneProblem = 'blocked' | 'missing' | 'busy';

const getMicrophoneProblem = (error: unknown): MicrophoneProblem | undefined => {
    const name = error instanceof Error ? error.name : undefined;

    if (name === 'NotAllowedError' || name === 'SecurityError') {
        return 'blocked';
    }

    if (name === 'NotFoundError' || name === 'OverconstrainedError') {
        return 'missing';
    }

    // Firefox raises these when the microphone is already open elsewhere.
    if (name === 'NotReadableError' || name === 'AbortError') {
        return 'busy';
    }

    return undefined;
};

interface UseDictationOptions {
    /**
     * Called with the full current dictation transcript whenever it changes. Segments are
     * mutable (replace-in-place), so this is not incremental — the consumer should overwrite the
     * dictation region with this value rather than append to it.
     */
    onTranscriptUpdate: (transcript: string) => void;
    /** Language code to transcribe in, or "auto" to let the model detect it. */
    language?: string;
}

export const useDictation = ({ onTranscriptUpdate, language }: UseDictationOptions) => {
    const languageRef = useRef(language);
    languageRef.current = language;
    const [isDictating, setIsDictating] = useState(false);
    const [isConnected, setIsConnected] = useState(false);
    const [dictationError, setDictationError] = useState(false);
    const [microphoneProblem, setMicrophoneProblem] = useState<MicrophoneProblem>();
    const streamRef = useRef<MediaStream | null>(null);
    const audioContextRef = useRef<AudioContext | null>(null);
    const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
    const processorRef = useRef<ScriptProcessorNode | null>(null);
    const analyserRef = useRef<AnalyserNode | null>(null);
    const analyserDataRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
    const wsRef = useRef<WebSocket | null>(null);
    const encryptionRef = useRef<RequestEncryptionParams | null>(null);
    const sessionReadyRef = useRef(false);
    const appendsSinceCommitRef = useRef(0);
    const lastVoiceAtRef = useRef(0);
    const wasSendingRef = useRef(true);
    // Set right before we deliberately close the socket (stopDictation), so ws.onclose can tell
    // an intentional stop apart from the connection dropping/failing on its own.
    const intentionalCloseRef = useRef(false);
    // Guards against an async decrypt finishing after the user has cancelled the session.
    const dictationActiveRef = useRef(false);
    // Each start takes a new number, and each stop too: a start that is still waiting for the microphone when a
    // newer start or a stop happens gives its stream back instead of keeping it, so no capture is left running
    // behind a button that says dictation is off.
    const startCountRef = useRef(0);
    // From the click to the end of the setup: a click then cancels the start instead of starting a second one.
    const isStartingRef = useRef(false);
    // Mutable transcription segments keyed by segment_id. Each `transcription.segment` event
    // carries that segment's full current text and replaces the previous entry for its id; the
    // transcript we surface is the segments joined in id order.
    const segmentsRef = useRef<Map<number, string>>(new Map());
    // Decrypt is async; process WebSocket messages in order so a slow decrypt cannot overwrite a
    // newer segment revision that already finished.
    const wsMessageChainRef = useRef(Promise.resolve());

    // Imperative (no React state/re-render per audio frame) so callers can drive a rAF-based
    // animation off it — returns a 0..1 volume level from the live mic signal.
    const getAudioLevel = useCallback((): number => {
        const analyser = analyserRef.current;
        const data = analyserDataRef.current;
        if (!analyser || !data) {
            return 0;
        }
        analyser.getByteTimeDomainData(data);
        let sumSquares = 0;
        for (let i = 0; i < data.length; i++) {
            const normalized = (data[i] - 128) / 128;
            sumSquares += normalized * normalized;
        }
        const rms = Math.sqrt(sumSquares / data.length);
        return Math.min(1, rms * 4);
    }, []);

    const cleanupAudioGraph = useCallback(() => {
        processorRef.current?.disconnect();
        processorRef.current = null;
        analyserRef.current?.disconnect();
        analyserRef.current = null;
        analyserDataRef.current = null;
        sourceRef.current?.disconnect();
        sourceRef.current = null;
        void audioContextRef.current?.close();
        audioContextRef.current = null;
        streamRef.current?.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
    }, []);

    const stopDictation = useCallback(() => {
        startCountRef.current += 1;
        isStartingRef.current = false;
        dictationActiveRef.current = false;
        intentionalCloseRef.current = true;
        const ws = wsRef.current;
        if (ws) {
            if (ws.readyState === WebSocket.OPEN && sessionReadyRef.current) {
                ws.send(JSON.stringify({ type: 'input_audio_buffer.commit', final: true }));
            }
            // Detach handlers before closing: closing a still-CONNECTING socket can itself fire
            // error/close events (the browser treats the abort as a failed connection), which
            // would otherwise re-set dictationError right after we clear it below.
            ws.onopen = null;
            ws.onmessage = null;
            ws.onerror = null;
            ws.onclose = null;
            ws.close();
        }
        wsRef.current = null;
        sessionReadyRef.current = false;
        encryptionRef.current = null;
        appendsSinceCommitRef.current = 0;
        segmentsRef.current.clear();
        wsMessageChainRef.current = Promise.resolve();
        cleanupAudioGraph();
        setIsDictating(false);
        setIsConnected(false);
        setDictationError(false);
        setMicrophoneProblem(undefined);
    }, [cleanupAudioGraph]);

    useEffect(
        () => () => {
            if (dictationActiveRef.current) {
                stopDictation();
            }
        },
        [stopDictation]
    );

    // Don't leave the microphone on in a hidden page. The transcript stays.
    useEffect(() => {
        const handleVisibilityChange = () => {
            if (document.visibilityState === 'hidden' && (dictationActiveRef.current || isStartingRef.current)) {
                stopDictation();
            }
        };

        document.addEventListener('visibilitychange', handleVisibilityChange);

        return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
    }, [stopDictation]);

    const startDictation = useCallback(async () => {
        if (isStartingRef.current || dictationActiveRef.current) {
            return;
        }
        startCountRef.current += 1;
        const startNumber = startCountRef.current;
        isStartingRef.current = true;
        // Nothing from an earlier session is overwritten while it still runs.
        cleanupAudioGraph();
        dictationActiveRef.current = true;
        intentionalCloseRef.current = false;
        setIsConnected(false);
        setDictationError(false);
        setMicrophoneProblem(undefined);
        // Not in Safari 14. Show the error state rather than failing after the socket opens.
        if (typeof window.AudioContext === 'undefined') {
            isStartingRef.current = false;
            dictationActiveRef.current = false;
            setDictationError(true);
            setIsDictating(true);
            return;
        }
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            if (!dictationActiveRef.current || startNumber !== startCountRef.current) {
                stream.getTracks().forEach((track) => track.stop());
                return;
            }
            streamRef.current = stream;

            // The socket is opened on the API host (translate-api.<domain>).
            const re = /^translate\.(([a-z]+\.)?proton\.[a-z]+(:\d+)?)$/;
            const match = re.exec(window.location.host || '');
            const host = match ? `translate-api.${match[1]}` : window.location.host;
            const wsUrl = `wss://${host}/api/${REALTIME_ENDPOINT}`;
            const ws = new WebSocket(wsUrl);
            wsRef.current = ws;

            const openSession = async () => {
                if (!dictationActiveRef.current || wsRef.current !== ws) {
                    return;
                }
                // The keys come from the crypto worker, which a visitor's page doesn't wait for (see `cryptoReady.ts`).
                await whenCryptoReady();
                const encryption = await RequestEncryptionParams.create(undefined, undefined, {
                    enableU2LEncryption: ENABLE_U2L_ENCRYPTION,
                    autoGenerateEncryption: true,
                });
                if (!dictationActiveRef.current || wsRef.current !== ws) {
                    return;
                }
                // Encryption is always on: never fall back to sending audio in plaintext.
                if (!encryption) {
                    stopDictation();
                    setDictationError(true);
                    return;
                }

                const sessionUpdate: SessionUpdate = { type: 'session.update' };
                // Without an explicit language the model may guess and emit unrelated scripts.
                const transcriptionLanguage = languageRef.current;
                if (transcriptionLanguage && transcriptionLanguage !== 'auto') {
                    sessionUpdate.session = { input_audio_transcription: { language: transcriptionLanguage } };
                }
                const requestKey = await encryption.encryptRequestKey(DEFAULT_LUMO_PUB_KEY);
                if (!dictationActiveRef.current || wsRef.current !== ws) {
                    return;
                }
                sessionUpdate.lumo = {
                    request_key: requestKey,
                    request_id: encryption.requestId,
                    encrypted: true,
                };
                if (ws.readyState !== WebSocket.OPEN) {
                    return;
                }
                encryptionRef.current = encryption;
                ws.send(JSON.stringify(sessionUpdate));
                sessionReadyRef.current = true;
                appendsSinceCommitRef.current = 0;
                segmentsRef.current.clear();
                wsMessageChainRef.current = Promise.resolve();
                lastVoiceAtRef.current = performance.now();
                wasSendingRef.current = true;
                setIsConnected(true);

                // oxlint-disable-next-line compat/compat -- support is checked before the session starts
                const audioContext = new AudioContext();
                audioContextRef.current = audioContext;
                const source = audioContext.createMediaStreamSource(stream);
                sourceRef.current = source;

                const analyser = audioContext.createAnalyser();
                analyser.fftSize = 256;
                analyserRef.current = analyser;
                analyserDataRef.current = new Uint8Array(analyser.frequencyBinCount);
                source.connect(analyser);

                // ScriptProcessorNode is deprecated but gets us raw Float32 samples synchronously
                // without a separate AudioWorklet module file — fine for this dictation prototype.
                const processor = audioContext.createScriptProcessor(AUDIO_BUFFER_SIZE, 1, 1);
                processorRef.current = processor;

                processor.onaudioprocess = (event) => {
                    if (ws.readyState !== WebSocket.OPEN) {
                        return;
                    }
                    const input = event.inputBuffer.getChannelData(0);

                    let sumSquares = 0;
                    for (let i = 0; i < input.length; i++) {
                        sumSquares += input[i] * input[i];
                    }
                    const rms = Math.sqrt(sumSquares / input.length);

                    const now = performance.now();
                    if (rms >= SILENCE_RMS_THRESHOLD) {
                        lastVoiceAtRef.current = now;
                    }
                    const isSending = (now - lastVoiceAtRef.current) / 1000 <= SILENCE_HANGOVER_SEC;
                    if (isSending !== wasSendingRef.current) {
                        wasSendingRef.current = isSending;
                        if (!isSending) {
                            // Flush whatever's buffered so the pause itself ends the turn instead
                            // of waiting for more voiced audio (or the final commit at stop) to
                            // trigger transcription of it.
                            if (appendsSinceCommitRef.current > 0 && sessionReadyRef.current) {
                                appendsSinceCommitRef.current = 0;
                                ws.send(JSON.stringify({ type: 'input_audio_buffer.commit', final: false }));
                            }
                        }
                    }
                    if (!isSending) {
                        return;
                    }

                    const pcm16 = downsampleTo16kHzPCM16(input, audioContext.sampleRate);

                    void (async () => {
                        const encryption = encryptionRef.current;
                        // Set before any audio is captured and cleared on stop: without it, drop the audio
                        // rather than send it in plaintext.
                        if (!encryption) {
                            return;
                        }
                        const bytes = new Uint8Array(pcm16.byteLength);
                        bytes.set(new Uint8Array(pcm16.buffer, pcm16.byteOffset, pcm16.byteLength));
                        const audio = {
                            format: 'wav',
                            data: await encryption.encryptUint8Array(bytes),
                            encrypted: true,
                        };
                        if (ws.readyState !== WebSocket.OPEN) {
                            return;
                        }
                        ws.send(JSON.stringify({ type: 'input_audio_buffer.append', audio }));

                        appendsSinceCommitRef.current += 1;
                        if (appendsSinceCommitRef.current >= APPENDS_PER_COMMIT) {
                            appendsSinceCommitRef.current = 0;
                            ws.send(JSON.stringify({ type: 'input_audio_buffer.commit', final: false }));
                        }
                    })();
                };

                source.connect(processor);
                processor.connect(audioContext.destination);
            };
            // A crypto worker that didn't load, or keys that couldn't be made: stop, releasing the microphone, and say
            // so, rather than look as if dictation were still on. Nothing was sent: the audio waits for the keys.
            ws.onopen = () => {
                openSession().catch(() => {
                    if (wsRef.current === ws) {
                        stopDictation();
                        setDictationError(true);
                    }
                });
            };

            ws.onmessage = (event) => {
                wsMessageChainRef.current = wsMessageChainRef.current
                    .then(async () => {
                        let message: any;
                        try {
                            message = JSON.parse(event.data);
                        } catch {
                            return;
                        }

                        // Audio always goes out encrypted, so text only counts when it comes back encrypted too:
                        // a segment in clear could have been written by anyone on the way, and is dropped.
                        const decryptField = async (field: { text?: string; encrypted?: boolean } | undefined) => {
                            if (!field?.encrypted || !encryptionRef.current) {
                                return undefined;
                            }
                            return encryptionRef.current.decryptString(field.text ?? '');
                        };

                        if (message.type === 'transcription.segment') {
                            // The segment's encrypted text is flattened onto the event itself
                            // ({ text, encrypted }), alongside plaintext segment_id/is_final.
                            if (typeof message.segment_id !== 'number') {
                                return;
                            }
                            const segmentId = message.segment_id;
                            const text = await decryptField(message);
                            if (text === undefined || !dictationActiveRef.current) {
                                return;
                            }
                            segmentsRef.current.set(segmentId, text);
                            const transcript = [...segmentsRef.current.entries()]
                                .sort(([a], [b]) => a - b)
                                .map(([, segmentText]) => segmentText.trim())
                                .filter((segmentText) => segmentText.length > 0)
                                .join(' ');
                            onTranscriptUpdate(transcript);
                        } else if (message.type === 'error') {
                            if (typeof message.message === 'string' && message.message.includes('inactivity')) {
                                // Not a real failure — the server closes idle sessions on its own.
                                // Treat it the same as the user clicking stop, not a connection error.
                                stopDictation();
                            } else {
                                setDictationError(true);
                                setIsConnected(false);
                                cleanupAudioGraph();
                            }
                        }
                    })
                    .catch(() => {
                        // A message that can't be handled is skipped; the next segment carries the full text again.
                    });
            };

            ws.onerror = () => {
                setDictationError(true);
                setIsConnected(false);
                cleanupAudioGraph();
            };

            ws.onclose = () => {
                sessionReadyRef.current = false;
                if (!intentionalCloseRef.current) {
                    setDictationError(true);
                    setIsConnected(false);
                    cleanupAudioGraph();
                }
            };

            isStartingRef.current = false;
            setIsDictating(true);
        } catch (error) {
            if (startNumber !== startCountRef.current) {
                // A stop or a newer start already took over.
                return;
            }
            isStartingRef.current = false;
            const wasActive = dictationActiveRef.current;
            dictationActiveRef.current = false;
            cleanupAudioGraph();
            if (!wasActive) {
                return;
            }
            setIsDictating(false);
            setIsConnected(false);
            setDictationError(true);
            setMicrophoneProblem(getMicrophoneProblem(error));
        }
    }, [cleanupAudioGraph, onTranscriptUpdate, stopDictation]);

    const toggleDictation = useCallback(() => {
        // A click while the microphone is being set up cancels the start.
        if (isDictating || isStartingRef.current) {
            stopDictation();
        } else {
            void startDictation();
        }
    }, [isDictating, startDictation, stopDictation]);

    return { isDictating, isConnected, dictationError, microphoneProblem, toggleDictation, getAudioLevel };
};
