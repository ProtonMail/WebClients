import { type Dispatch, type SetStateAction, useState } from 'react'

import type { WordCountInfoCollection } from '@proton/docs-shared/WordCount/WordCountTypes'

/** The counts the editor last reported, and whether the editor draws its word count pill. */
export type WordCount = WordCountInfoCollection & {
  isShown: boolean
  setIsShown: Dispatch<SetStateAction<boolean>>
}

/** The word count state, and the setter for the counts the editor reports. */
export function useWordCountState(): [WordCount, (counts: WordCountInfoCollection) => void] {
  const [counts, setCounts] = useState<WordCountInfoCollection>({})
  const [isShown, setIsShown] = useState(false)
  return [{ ...counts, isShown, setIsShown }, setCounts]
}
