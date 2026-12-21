import type { ReactNode } from 'react';
import { memo } from 'react';

import { escapeRegex, getMatches } from '@proton/shared/lib/helpers/regex';
import { normalize } from '@proton/shared/lib/helpers/string';

import { Marks } from '../Marks/Marks';

interface Props {
    children?: ReactNode;
    value?: string;
}

export const Mark = memo(function Mark({ children: text, value: search }: Props) {
    if (!search || typeof text !== 'string') {
        return <>{text}</>;
    }
    const normalizedSearchText = normalize(search, true);
    const normalizedText = normalize(text, true);
    const regex = new RegExp(escapeRegex(normalizedSearchText), 'gi');
    const chunks = getMatches(regex, normalizedText);
    return <Marks chunks={chunks}>{text}</Marks>;
});
