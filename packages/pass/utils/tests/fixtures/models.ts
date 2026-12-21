import { detectionClasses } from '@protontech/autofill/types';
import { createHash } from 'crypto';
import { existsSync } from 'fs';
import { readFile } from 'fs/promises';
import JSZip from 'jszip';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';

import type { ModelArtifact } from '../../../lib/extension/model-artifact/model-artifact';
import { getModelArch } from '../../../lib/extension/model-artifact/model-artifact';
import type { ModelRegistry } from '../../../lib/extension/model-registry/model-registry';
import type { AutofillModelExperimentGroup } from '../../../types/api/features';
import type { Maybe } from '../../../types/utils';

/** Filled by the global setup `models.download.ts` on every run, one per checkout */
export const MODELS_CACHE_DIR = join(
    tmpdir(),
    'pass-detection-models',
    createHash('sha256').update(__dirname).digest('hex').slice(0, 12)
);
export const MODEL_REGISTRY_FILE = 'model-registry.json';

// nosemgrep: path-join-resolve-traversal -- `modelId` comes from the production registry
export const getModelArtifactFile = (modelId: string) => join(MODELS_CACHE_DIR, `${modelId}.zip`);

export const hasDownloadedModels = () => existsSync(join(MODELS_CACHE_DIR, MODEL_REGISTRY_FILE));

const readModelArtifact = async (modelId: string): Promise<ModelArtifact> => {
    const arch = getModelArch(modelId);
    if (!arch.ok) throw new Error(`Unrecognized model ID "${modelId}"`);

    const zip = await JSZip.loadAsync(await readFile(getModelArtifactFile(modelId)));
    const readEntry = async (filename: string) => {
        const json = await zip.file(filename)?.async('string');
        if (json === undefined) throw new Error(`Model artifact ${modelId} has no ${filename}`);
        return JSON.parse(json);
    };

    const weights = await Promise.all(
        detectionClasses.map(async (klass) => [klass, await readEntry(`${klass}-model.json`)])
    );

    return {
        modelId,
        arch: arch.arch,
        weights: Object.fromEntries(weights),
        dictionary: await readEntry('dictionary.json'),
    };
};

const intoModelStorage = (registry: ModelRegistry, model: Maybe<ModelArtifact>) => ({
    modelId: model?.modelId,
    storage: {
        modelRegistry: JSON.stringify(registry),
        ...(model ? { modelArtifacts: JSON.stringify({ [model.modelId]: model }) } : {}),
    },
});

/** Worker `storage.local` after fetching the registry and the model it lists under `<group>@2`, if any */
export const readModelStorage = async (group: AutofillModelExperimentGroup) => {
    const registry: ModelRegistry = JSON.parse(await readFile(join(MODELS_CACHE_DIR, MODEL_REGISTRY_FILE), 'utf8'));
    const modelId: Maybe<string> = registry[`${group}@2`];
    return intoModelStorage(registry, modelId ? await readModelArtifact(modelId) : undefined);
};

const AUTOFILL_PACKAGE_DIR = dirname(createRequire(__filename).resolve('@protontech/autofill/package.json'));
const readAutofillPackageFile = async (path: string) =>
    // nosemgrep: path-join-resolve-traversal -- `path` is a literal file path inside the autofill package
    JSON.parse(await readFile(join(AUTOFILL_PACKAGE_DIR, path), 'utf8'));

/** Worker `storage.local` whose registry lists the autofill package's own model under `<group>@2` */
export const readPackageModelStorage = async (group: AutofillModelExperimentGroup, modelId: string) => {
    const weights = await Promise.all(
        detectionClasses.map(async (klass) => [
            klass,
            await readAutofillPackageFile(`models/random_forest/params/${klass}-model.json`),
        ])
    );

    const model: ModelArtifact = {
        modelId,
        arch: 'rf',
        weights: Object.fromEntries(weights),
        dictionary: await readAutofillPackageFile('dictionary/generated/dictionary.json'),
    };

    return intoModelStorage({ [`${group}@2`]: modelId }, model);
};
