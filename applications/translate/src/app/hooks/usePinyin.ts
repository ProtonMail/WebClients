import { useDeferredValue, useEffect, useMemo, useState } from 'react';

import type { Language } from '../lib/languages';
import type * as PinyinLibrary from '../lib/pinyin';

type PinyinModule = typeof PinyinLibrary;

const CHINESE: Language[] = ['zh-Hans', 'zh-Hant'];

let loading: Promise<PinyinModule> | undefined;

const loadPinyin = () => {
    loading ??= import(/* webpackChunkName: "pinyin" */ '../lib/pinyin').catch((error: unknown) => {
        // Tried again next time: a chunk that didn't load is no reason to never show pinyin.
        loading = undefined;
        throw error;
    });
    return loading;
};

/**
 * The pinyin of a Chinese text, or nothing for a text in another language. Its dictionary is loaded the first time
 * it is needed, and it follows a text that is being written a little behind, so the text itself isn't slowed down.
 */
export const usePinyin = (text: string, language: Language | undefined) => {
    const isChinese = language !== undefined && CHINESE.includes(language);
    const [module, setModule] = useState<PinyinModule>();
    const deferredText = useDeferredValue(text);

    useEffect(() => {
        if (!isChinese || module) {
            return;
        }
        let isCurrent = true;
        loadPinyin()
            .then((loaded) => {
                if (isCurrent) {
                    setModule(loaded);
                }
            })
            .catch(() => {
                // Without pinyin, the translation is still all there.
            });
        return () => {
            isCurrent = false;
        };
    }, [isChinese, module]);

    return useMemo(() => {
        if (!isChinese || !module || !module.hasChinese(deferredText)) {
            return undefined;
        }
        return module.toPinyin(deferredText);
    }, [isChinese, module, deferredText]);
};
