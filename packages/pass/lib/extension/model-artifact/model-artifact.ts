import { createRandomForestModelProvider } from '@protontech/autofill/models/random_forest';
import { formatValidationProblem } from '@protontech/autofill/models/validate_weights';
import { detectionClasses } from '@protontech/autofill/types';
import type { DetectionClass, ModelProvider } from '@protontech/autofill/types';
import type { Dictionary } from '@protontech/autofill/types/dictionary';
import { validateDictionary } from '@protontech/autofill/utils/dictionary';

import { escapeRegex } from '@proton/shared/lib/helpers/regex';

import { MODEL_ARTIFACTS_BASE_URL } from '../../../constants';
import type { Result } from '../../../types/utils';
import { readZIP } from '../../import/helpers/zip.reader';

const MODEL_ARCH_VALUES = ['rf'] as const;
export type ModelArch = (typeof MODEL_ARCH_VALUES)[number];
export const isModelArch = (name: string): name is ModelArch => (MODEL_ARCH_VALUES as readonly string[]).includes(name);

const MODEL_ID_RE = new RegExp(
    `^(?<year>\\d{4})\\.(?<month>\\d{1,2})\\.(?<pipelineId>\\d+)-(?<arch>${MODEL_ARCH_VALUES.map(escapeRegex).join('|')})$`
);

export const getModelArch = (modelId: string): Result<{ arch: ModelArch }> => {
    const arch = modelId.match(MODEL_ID_RE)?.groups?.arch;
    if (!arch || !isModelArch(arch)) return { ok: false, error: `unrecognized model ID "${modelId}"` };
    return { ok: true, arch };
};

export const getModelArtifactURL = (modelId: string): string =>
    `${MODEL_ARTIFACTS_BASE_URL}/${encodeURIComponent(modelId)}/model-artifact.zip`;

type RandomForestWeights = Parameters<typeof createRandomForestModelProvider>[0];

export type ModelArtifact = { modelId: string; arch: 'rf'; weights: RandomForestWeights; dictionary: Dictionary };

export const createModelProvider = (artifact: ModelArtifact): Result<{ provider: ModelProvider }> => {
    if (!isModelArch(artifact.arch)) {
        return { ok: false, error: `unrecognized model architecture "${artifact.arch}"` };
    }

    const result = createRandomForestModelProvider(artifact.weights);
    const dictionary = validateDictionary(artifact.dictionary);
    const problems = [
        ...(result.ok ? [] : result.error.map(formatValidationProblem)),
        ...(dictionary.ok ? [] : dictionary.error.map((problem) => `dictionary.json: ${problem}`)),
    ];

    if (result.ok && problems.length === 0) return { ok: true, provider: result.value };
    return { ok: false, error: problems.join('; ') };
};

export const fetchModelArtifact = async (modelId: string): Promise<Result<{ artifact: ModelArtifact }>> => {
    const archResult = getModelArch(modelId);
    if (!archResult.ok) return archResult;
    const { arch } = archResult;

    let blob: Blob;
    try {
        const response = await fetch(getModelArtifactURL(modelId));
        if (!response.ok) return { ok: false, error: `failed to fetch model artifact: ${response.status}` };
        blob = await response.blob();
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'unknown error fetching model artifact' };
    }

    let reader: Awaited<ReturnType<typeof readZIP>>;
    try {
        reader = await readZIP(new File([blob], 'model-artifact.zip'));
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'model artifact is not a valid zip archive' };
    }

    const files = {} as Record<DetectionClass | 'dictionary', unknown>;
    const filenames = [
        ...detectionClasses.map((klass) => [klass, `${klass}-model.json`] as const),
        ['dictionary', 'dictionary.json'] as const,
    ];

    try {
        for (const [key, filename] of filenames) {
            const entry = await reader.getFile(filename);
            if (!entry) return { ok: false, error: `model artifact is missing "${filename}"` };

            try {
                files[key] = JSON.parse(await entry.text());
            } catch (err) {
                const reason = err instanceof Error ? err.message : 'not valid JSON';
                return { ok: false, error: `"${filename}" is not valid JSON: ${reason}` };
            }
        }
    } finally {
        reader.close();
    }

    const { dictionary, ...weights } = files;
    const artifact = { modelId, arch, weights, dictionary } as ModelArtifact;
    const validated = createModelProvider(artifact);
    if (!validated.ok) return { ok: false, error: validated.error };

    return { ok: true, artifact };
};
