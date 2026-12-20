import { useEffect, useState } from 'react';

import { addCustomLanguage, loadCustomLanguages, saveCustomLanguages } from '../lib/customLanguages';
import type { CustomLanguage, Language, SourceLanguage } from '../lib/languages';
import { AUTO_DETECT, isCustomLanguage, isSameLanguage } from '../lib/languages';
import type { RecentLanguages } from '../lib/recentLanguages';
import {
    addRecentLanguage,
    fillQuickLanguages,
    getInitialQuickLanguages,
    getSuggestedLanguages,
    loadRecentLanguages,
    saveRecentLanguages,
    updateQuickLanguages,
} from '../lib/recentLanguages';

export type LanguageSide = 'source' | 'target';

export interface LanguageSelection {
    source: SourceLanguage;
    target: Language;
    quick: RecentLanguages;
    /** Recently used languages for each side, most recent first. */
    recent: RecentLanguages;
    custom: CustomLanguage[];
    setSource: (source: SourceLanguage) => void;
    setTarget: (target: Language) => void;
    setPair: (source: Language, target: Language) => void;
    fallbackTarget: Language;
    removeCustomLanguage: (language: CustomLanguage) => void;
}

interface Options {
    source: SourceLanguage;
    target: Language;
    onChange: (pair: { source: SourceLanguage; target: Language }) => void;
}

const getBrowserLanguages = (): readonly string[] =>
    typeof navigator === 'undefined' ? [] : (navigator.languages ?? [navigator.language]);

const isCustom = (language: SourceLanguage): language is CustomLanguage =>
    language !== AUTO_DETECT && isCustomLanguage(language);

export const useLanguageSelection = ({ source, target, onChange }: Options): LanguageSelection => {
    const [recent, setRecent] = useState<RecentLanguages>(() => {
        const stored = loadRecentLanguages();
        // The languages in use when the app opens count as used, so their shortcuts aren't the first to go.
        return {
            source: source === AUTO_DETECT ? stored.source : addRecentLanguage(stored.source, source),
            target: addRecentLanguage(stored.target, target),
        };
    });
    const [quick, setQuick] = useState<RecentLanguages>(() => {
        const suggested = getSuggestedLanguages(getBrowserLanguages());
        return {
            source: getInitialQuickLanguages(source === AUTO_DETECT ? undefined : source, recent.source, suggested),
            target: getInitialQuickLanguages(target, recent.target, suggested),
        };
    });

    const [custom, setCustom] = useState<CustomLanguage[]>(() =>
        // The ones in use or recently used are part of the list, also when they were chosen before it existed.
        [...recent.target, ...recent.source, target, source]
            .filter(isCustom)
            .reduce(addCustomLanguage, loadCustomLanguages())
    );

    useEffect(() => saveRecentLanguages(recent), [recent]);
    useEffect(() => saveCustomLanguages(custom), [custom]);

    const select = (nextSource: SourceLanguage, nextTarget: Language) => {
        const nextRecent = { ...recent };
        const nextQuick = { ...quick };
        const markUsed = (side: LanguageSide, language: Language) => {
            nextRecent[side] = addRecentLanguage(recent[side], language);
            nextQuick[side] = updateQuickLanguages(quick[side], nextRecent[side], language);
        };
        if (nextSource !== AUTO_DETECT && nextSource !== source) {
            markUsed('source', nextSource);
        }
        if (nextTarget !== target) {
            markUsed('target', nextTarget);
        }
        setRecent(nextRecent);
        setQuick(nextQuick);
        setCustom((previous) => [nextSource, nextTarget].filter(isCustom).reduce(addCustomLanguage, previous));
        onChange({ source: nextSource, target: nextTarget });
    };

    const getOtherTarget = (...avoid: Language[]): Language => {
        const isFree = (language: Language) => !avoid.some((avoided) => isSameLanguage(language, avoided));
        return [...recent.target, ...quick.target, 'en' as const, 'es' as const, 'fr' as const].find(isFree) ?? 'en';
    };

    const removeCustomLanguage = (language: CustomLanguage) => {
        const without = (list: Language[]) => list.filter((item) => item !== language);
        const suggested = getSuggestedLanguages(getBrowserLanguages());
        // In use, it gives way: the source goes back to being detected, the target to the language before it.
        const nextSource = source === language ? AUTO_DETECT : source;
        const nextTarget =
            target === language
                ? getOtherTarget(language, ...(nextSource === AUTO_DETECT ? [] : [nextSource]))
                : target;
        const nextRecent = {
            source: without(recent.source),
            target:
                nextTarget === target ? without(recent.target) : addRecentLanguage(without(recent.target), nextTarget),
        };
        const quickTarget = fillQuickLanguages(without(quick.target), suggested);

        setCustom((previous) => previous.filter((item) => item !== language));
        setRecent(nextRecent);
        setQuick({
            source: fillQuickLanguages(without(quick.source), suggested),
            target: updateQuickLanguages(quickTarget, nextRecent.target, nextTarget),
        });
        if (nextSource !== source || nextTarget !== target) {
            onChange({ source: nextSource, target: nextTarget });
        }
    };

    return {
        source,
        target,
        quick,
        recent,
        custom,
        // A language is never translated into itself: the other side takes the language this one had.
        setSource: (next) => {
            if (next !== AUTO_DETECT && isSameLanguage(next, target)) {
                select(next, source !== AUTO_DETECT ? source : getOtherTarget(next));
            } else {
                select(next, target);
            }
        },
        setTarget: (next) => select(source !== AUTO_DETECT && isSameLanguage(next, source) ? target : source, next),
        setPair: select,
        fallbackTarget: getOtherTarget(target),
        removeCustomLanguage,
    };
};
