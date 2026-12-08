// Pure rendering logic for the entitlement-names generator. Lives in CommonJS
// so it can be required by both the generator script (Node ESM .mjs) and the
// Vitest test without extra config.

function kebabToPascal(id) {
    return id
        .split('-')
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join('');
}

function enumKeyFor(id, overrides) {
    return overrides.names?.[id] ?? kebabToPascal(id);
}

// JSDoc comments terminate on `*/` and break on newlines. Chargebee descriptions
// are user-editable, so we defensively collapse whitespace and neutralize `*/`
// to keep the generated TypeScript valid no matter what gets typed in Chargebee.
function sanitizeDescription(text) {
    return text.replace(/\s+/g, ' ').replace(/\*\//g, '* /').trim();
}

function descriptionFor(feature, overrides) {
    const override = overrides.descriptions?.[feature.id];
    const raw = override !== undefined ? override : (feature.description ?? '');
    return sanitizeDescription(raw);
}

// Chargebee feature statuses: 'active' | 'draft' | 'archived' | 'deleted'.
// Archived/deleted entitlements are still emitted into the enum so existing
// references keep compiling, but flagged @deprecated so consumers know to stop
// using them and that they are scheduled for removal (via the `removed`
// override once gone from the codebase).
const DEPRECATION_REASONS = {
    archived: 'Archived in Chargebee and scheduled for removal.',
    deleted: 'Deleted in Chargebee and scheduled for removal.',
};

function deprecationReasonFor(feature) {
    return DEPRECATION_REASONS[feature.status] ?? '';
}

function assertUniqueKeys(features, overrides) {
    const byKey = new Map();
    for (const feature of features) {
        const key = enumKeyFor(feature.id, overrides);
        const existing = byKey.get(key);
        if (existing) {
            throw new Error(
                `Enum key collision: '${key}' is produced by both '${existing}' and '${feature.id}'. ` +
                    `Resolve via overrides.json.`
            );
        }
        byKey.set(key, feature.id);
    }
}

// Allow developers to use entitlement names that exist in dev Chargebee but
// not yet in prod (or vice versa). Release candidates are merged into the
// feature list locally. Once the real Chargebee fetch returns the same id, the
// local entry is silently superseded — its presence in overrides.json becomes a
// no-op and the caller is told to clean it up.
function mergeReleaseCandidateFeatures(features, overrides) {
    const chargebeeIds = new Set(features.map((f) => f.id));
    const releaseCandidates = overrides.releaseCandidates ?? [];
    const supersededByChargebee = [];
    const added = [];
    for (const id of releaseCandidates) {
        if (chargebeeIds.has(id)) {
            supersededByChargebee.push(id);
        } else {
            added.push({ id, description: '' });
        }
    }
    return { features: [...features, ...added], supersededByChargebee };
}

// Entitlements listed in `removed` have been fully deleted from the frontend
// codebase, so we drop them from the enum even though Chargebee may still
// return them (typically as archived). If Chargebee still reports one as
// active, removing it is almost certainly a mistake — we surface it via
// removedStillActive so the caller can warn, but still honor the override.
function filterRemovedFeatures(features, overrides) {
    const removed = new Set(overrides.removed ?? []);
    const removedStillActive = [];
    const kept = [];
    for (const feature of features) {
        if (!removed.has(feature.id)) {
            kept.push(feature);
            continue;
        }
        if (feature.status === 'active') {
            removedStillActive.push(feature.id);
        }
    }
    return { features: kept, removedStillActive };
}

function compareKeys(a, b) {
    if (a < b) {
        return -1;
    }
    if (a > b) {
        return 1;
    }
    return 0;
}

function jsDocLinesFor(feature, overrides) {
    const description = descriptionFor(feature, overrides);
    const deprecation = deprecationReasonFor(feature);
    if (!description && !deprecation) {
        return [];
    }
    if (description && !deprecation) {
        return [`    /** ${description} */`];
    }
    const lines = ['    /**'];
    if (description) {
        lines.push(`     * ${description}`);
    }
    lines.push(`     * @deprecated ${deprecation}`);
    lines.push('     */');
    return lines;
}

function render(features, overrides) {
    assertUniqueKeys(features, overrides);
    const sorted = [...features].sort((a, b) => compareKeys(enumKeyFor(a.id, overrides), enumKeyFor(b.id, overrides)));
    const lines = [
        '// AUTO-GENERATED FILE — DO NOT EDIT BY HAND.',
        '// Source of truth: Chargebee features.',
        '// Regenerate: `pnpm --filter @proton/payments run generate:entitlement-names`.',
        '// Customize enum keys or descriptions in core/entitlements/scripts/overrides.json.',
        '',
        'export enum EntitlementName {',
    ];
    for (const feature of sorted) {
        const key = enumKeyFor(feature.id, overrides);
        lines.push(...jsDocLinesFor(feature, overrides));
        lines.push(`    ${key} = '${feature.id}',`);
    }
    lines.push('}');
    lines.push('');
    return lines.join('\n');
}

function dropReleaseCandidates(overrides, ids) {
    const dropped = new Set(ids);
    return {
        ...overrides,
        releaseCandidates: (overrides.releaseCandidates ?? []).filter((id) => !dropped.has(id)),
    };
}

const OXFMT_PRINT_WIDTH = 120;
const EXPANDED_FLAT_ARRAY = /\[\n\s+([^[\]{}]*?)\n\s+\]/g;

function inlineArrayLineLength(json, arrayStart, arrayEnd, inlineArray) {
    const lineStart = json.lastIndexOf('\n', arrayStart) + 1;
    const nextNewline = json.indexOf('\n', arrayEnd);
    const lineEnd = nextNewline === -1 ? json.length : nextNewline;
    return arrayStart - lineStart + inlineArray.length + (lineEnd - arrayEnd);
}

function formatOverrides(overrides) {
    const json = JSON.stringify(overrides, null, 4);
    const withInlineArrays = json.replace(EXPANDED_FLAT_ARRAY, (expandedArray, items, arrayStart) => {
        const inlineArray = `[${items.split(/,\n\s+/).join(', ')}]`;
        const arrayEnd = arrayStart + expandedArray.length;
        const fits = inlineArrayLineLength(json, arrayStart, arrayEnd, inlineArray) <= OXFMT_PRINT_WIDTH;
        return fits ? inlineArray : expandedArray;
    });
    return `${withInlineArrays}\n`;
}

const ENUM_MEMBER = /^\s+\w+ = '([^']+)',$/;
const SINGLE_LINE_DESCRIPTION = /^\s+\/\*\* (.*) \*\/$/;
const DEPRECATED_TAG = /^\s+\* @deprecated (.*)$/;
const DESCRIPTION_LINE = /^\s+\* (.*)$/;

function statusForDeprecationReason(reason) {
    return Object.keys(DEPRECATION_REASONS).find((status) => DEPRECATION_REASONS[status] === reason) ?? 'archived';
}

function readGeneratedFeatures(source) {
    const features = [];
    let description = '';
    let status;
    for (const line of source.split('\n')) {
        const member = ENUM_MEMBER.exec(line);
        if (member) {
            features.push({ id: member[1], description, status });
            description = '';
            status = undefined;
            continue;
        }
        const deprecated = DEPRECATED_TAG.exec(line);
        if (deprecated) {
            status = statusForDeprecationReason(deprecated[1]);
            continue;
        }
        const singleLine = SINGLE_LINE_DESCRIPTION.exec(line) ?? DESCRIPTION_LINE.exec(line);
        if (singleLine) {
            description = singleLine[1];
        }
    }
    return features;
}

function readEnumMembers(source) {
    return new Map(readGeneratedFeatures(source).map((feature) => [feature.id, Boolean(feature.status)]));
}

function summarizeEntitlementChanges(currentSource, nextSource) {
    const current = readEnumMembers(currentSource);
    const next = readEnumMembers(nextSource);
    const nextIds = [...next.keys()];
    return {
        added: nextIds.filter((id) => !current.has(id)),
        deprecated: nextIds.filter((id) => current.get(id) === false && next.get(id)),
        removed: [...current.keys()].filter((id) => !next.has(id)),
    };
}

function formatIds(ids) {
    return ids.map((id) => `\`${id}\``).join(', ');
}

function renderSyncDescription({ added, deprecated, removed, droppedReleaseCandidates }) {
    const changeLines = [
        ['New', added],
        ['Archived or deleted in Chargebee, now `@deprecated`', deprecated],
        ['Gone from the enum', removed],
        ['Dropped from `releaseCandidates`, now in prod Chargebee', droppedReleaseCandidates],
    ]
        .filter(([, ids]) => ids.length)
        .map(([label, ids]) => `- ${label}: ${formatIds(ids)}`);

    return [
        '## Why',
        '',
        'The entitlements in prod Chargebee changed, and `entitlement-names.ts` must follow them before code can use them.',
        '',
        '## Changes',
        '',
        ...(changeLines.length ? changeLines : ['- Only descriptions or enum keys changed.']),
        '',
        '## Before merging',
        '',
        '- An awkward enum key gets an entry in `names` in `overrides.json`: regenerate and push both files to this branch.',
        '- Failing type checks mean code still uses an entitlement that Chargebee renamed or removed.',
        '',
    ].join('\n');
}

module.exports = {
    kebabToPascal,
    enumKeyFor,
    sanitizeDescription,
    descriptionFor,
    deprecationReasonFor,
    assertUniqueKeys,
    mergeReleaseCandidateFeatures,
    filterRemovedFeatures,
    jsDocLinesFor,
    compareKeys,
    render,
    dropReleaseCandidates,
    formatOverrides,
    readGeneratedFeatures,
    summarizeEntitlementChanges,
    renderSyncDescription,
};
