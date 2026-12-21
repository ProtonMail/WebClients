import type { MaybeNull, Result } from '../../../types/utils';
import { isObject } from '../../../utils/object/is-object';
import { isModelArch } from './model-artifact';
import type { ModelArtifact } from './model-artifact';

export type ModelArtifactCache = Record<string, ModelArtifact>;

/** One entry per experiment group (`control`/`challenger`) */
const MAX_CACHED_MODEL_ARTIFACTS = 2;

const isModelShape = (data: unknown): data is Record<string, unknown> => {
    if (!isObject(data)) return false;
    const { modelId, arch, weights } = data as Record<string, unknown>;
    return typeof modelId === 'string' && typeof arch === 'string' && isModelArch(arch) && isObject(weights);
};

const isModelArtifact = (data: unknown): data is ModelArtifact => isModelShape(data) && isObject(data.dictionary);

/** Cached by releases before models carried `dictionary.json`: unusable, not corrupt */
const isDictionaryLessModel = (data: unknown): boolean => isModelShape(data) && !('dictionary' in data);

export const validateModelArtifactCache = (data: unknown): Result<{ cache: ModelArtifactCache }> => {
    if (!isObject(data)) return { ok: false, error: 'model artifact cache is not an object' };

    const cache: ModelArtifactCache = {};

    for (const [modelId, artifact] of Object.entries(data)) {
        if (isDictionaryLessModel(artifact)) continue;
        if (!isModelArtifact(artifact)) {
            return { ok: false, error: `model artifact cache entry "${modelId}" is malformed` };
        }
        cache[modelId] = artifact;
    }

    return { ok: true, cache };
};

export const parseModelArtifactCache = (data: MaybeNull<string>): Result<{ cache: ModelArtifactCache }> => {
    if (!data) return { ok: true, cache: {} };

    let json: unknown;
    try {
        json = JSON.parse(data);
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'cached model artifacts are not valid JSON' };
    }

    return validateModelArtifactCache(json);
};

export const mergeModelArtifactCache = (cache: ModelArtifactCache, artifact: ModelArtifact): ModelArtifactCache => {
    const next = { ...cache };
    delete next[artifact.modelId];
    next[artifact.modelId] = artifact;

    const modelIds = Object.keys(next);
    const excess = modelIds.length - MAX_CACHED_MODEL_ARTIFACTS;
    if (excess > 0) modelIds.slice(0, excess).forEach((id) => delete next[id]);

    return next;
};
