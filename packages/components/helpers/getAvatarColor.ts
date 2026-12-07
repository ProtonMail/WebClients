const AVATAR_COLORS = [
    '#2E8378',
    '#34A48A',
    '#52CD96',
    '#51BE50',
    '#3F8B8E',
    '#764AC4',
    '#9E66FC',
    '#9C89FF',
    '#A1439F',
    '#7B3185',
    '#495EA9',
    '#4E7ABB',
    '#4989FF',
    '#3FB0D9',
    '#4F66DF',
];

const HASH_MODULO = 65537;

export const getAvatarColor = (name: string) => {
    let hash = 0;

    for (const char of name) {
        hash = (char.codePointAt(0)! + ((hash << 5) - hash)) % HASH_MODULO;
    }

    return AVATAR_COLORS[hash % AVATAR_COLORS.length];
};
