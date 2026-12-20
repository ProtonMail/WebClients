/**
 * Small words of languages in Latin letters. A word in more than one list tells nothing and is left out, and so are
 * single letters, which code and abbreviations are full of.
 */
const SMALL_WORDS: Record<string, string> = {
    en: 'the of and to is that for it with as was on are be by this from or an not which have has were been their they would there',
    fr: 'le la les des du et est une que qui dans pour pas sur aux avec ce cette sont ne il elle nous vous leur leurs mais ou être été',
    de: 'der die das und ist nicht ein eine zu den von mit sich des auf für im dem auch es wird werden sind oder bei nach wie wurde',
    es: 'el los las y que una es por con para no se del al lo como más su sus pero está son entre cuando muy sin sobre',
    it: 'il di che e un una per non con del della gli è sono dei nel alla anche come più ma questo questa essere stato',
    pt: 'o os do da em um uma para com não dos das no na ao mais pela pelo como mas foi são ser também seu sua',
    nl: 'het een van is dat niet te op voor zijn er ook aan bij worden wordt deze door naar maar heeft hebben',
    pl: 'na się nie do że to jest jak przez od za po oraz jego jej są być ich tym',
    cs: 'se na je že do to jako pro by jsou ve od ale jeho jejich tak také',
    sv: 'och att det som en är av för på med till den har inte om ett var de jag men från',
};

const WORDS = (() => {
    const lists = Object.entries(SMALL_WORDS).map(([language, words]) => [language, words.split(' ')] as const);
    const seen = new Map<string, number>();
    for (const [, words] of lists) {
        for (const word of new Set(words)) {
            seen.set(word, (seen.get(word) ?? 0) + 1);
        }
    }
    return new Map(
        lists.map(([language, words]) => [
            language,
            new Set(words.filter((word) => word.length > 1 && seen.get(word) === 1)),
        ])
    );
})();

const SCRIPTS: [script: string, letters: RegExp, languages: string[]][] = [
    ['Arabic', /\p{Script=Arabic}/u, ['ar', 'fa', 'ur', 'ps']],
    ['Hebrew', /\p{Script=Hebrew}/u, ['he', 'yi']],
    ['Cyrillic', /\p{Script=Cyrillic}/u, ['ru', 'uk', 'bg', 'be', 'mk', 'kk', 'ky', 'mn', 'tg']],
    ['Greek', /\p{Script=Greek}/u, ['el']],
    ['Han', /\p{Script=Han}/u, ['zh']],
    ['Kana', /[\p{Script=Hiragana}\p{Script=Katakana}]/u, ['ja']],
    ['Hangul', /\p{Script=Hangul}/u, ['ko']],
    ['Devanagari', /\p{Script=Devanagari}/u, ['hi', 'mr', 'ne']],
    ['Thai', /\p{Script=Thai}/u, ['th']],
];
const LATIN = /\p{Script=Latin}/u;
const MIN_LETTERS = 60;
const MIN_WORDS = 4;
/** The share of letters a script needs to be the text's own */
const MAIN_SCRIPT = 0.6;

const getBase = (language: string) => language.toLowerCase().split(/[-_]/)[0];

const getScript = (language: string) => {
    const base = getBase(language);
    // Japanese is written in kana and Chinese characters both: its text has kana.
    return SCRIPTS.find(([, , languages]) => languages.includes(base))?.[0] ?? 'Latin';
};

interface Found {
    script?: string;
    /** For text in Latin letters, the language it is clearly in */
    language?: string;
}

export const findTextLanguage = (text: string): Found => {
    const counts = new Map<string, number>();
    let letters = 0;
    for (const letter of text.match(/\p{L}/gu) ?? []) {
        letters++;
        const script = LATIN.test(letter) ? 'Latin' : SCRIPTS.find(([, pattern]) => pattern.test(letter))?.[0];
        if (script) {
            counts.set(script, (counts.get(script) ?? 0) + 1);
        }
    }
    if (letters < MIN_LETTERS) {
        return {};
    }
    // Japanese text mixes kana with Chinese characters.
    if ((counts.get('Kana') ?? 0) > letters * 0.1) {
        return { script: 'Kana' };
    }
    const [main] = [...counts].filter(([, count]) => count >= letters * MAIN_SCRIPT);
    if (!main) {
        return {};
    }
    if (main[0] !== 'Latin') {
        return { script: main[0] };
    }
    const hits = new Map<string, number>();
    for (const word of text.toLowerCase().split(/[^\p{L}]+/u)) {
        for (const [language, words] of WORDS) {
            if (words.has(word)) {
                hits.set(language, (hits.get(language) ?? 0) + 1);
            }
        }
    }
    const [first, second] = [...hits].sort((a, b) => b[1] - a[1]);
    const isClear = first && first[1] >= MIN_WORDS && first[1] >= 2 * (second?.[1] ?? 0) + 1;
    return { script: 'Latin', language: isClear ? first[0] : undefined };
};

/**
 * Whether a translation is clearly in a third language: neither the one asked for, nor the original's, which a text
 * keeps where it is a name, code or a quotation. Languages in Latin letters are told apart only where the one asked for
 * has its small words here: without them, a language close to one that has them would look like it.
 */
export const isInOtherLanguage = (translation: string, target: string, original: string) => {
    const found = findTextLanguage(translation);
    if (!found.script) {
        return false;
    }
    const before = findTextLanguage(original);
    if (found.script !== getScript(target)) {
        // In the original's letters, it may still be another language than the original's.
        return (
            found.script !== before.script ||
            (found.language !== undefined && before.language !== undefined && found.language !== before.language)
        );
    }
    return (
        found.script === 'Latin' &&
        WORDS.has(getBase(target)) &&
        found.language !== undefined &&
        found.language !== getBase(target) &&
        found.language !== before.language
    );
};
