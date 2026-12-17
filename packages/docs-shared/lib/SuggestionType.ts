export type SuggestionType =
  | 'insert'
  | 'delete'
  | 'property-change'
  | 'split'
  | 'join'
  | 'link-change'
  | 'style-change'
  | 'image-change'
  | 'indent-change'
  | 'insert-table'
  | 'delete-table'
  | 'insert-table-row'
  | 'duplicate-table-row'
  | 'delete-table-row'
  | 'insert-table-column'
  | 'delete-table-column'
  | 'duplicate-table-column'
  | 'block-type-change'
  | 'clear-formatting'
  | 'align-change'

export type SuggestionSummaryType =
  | SuggestionType
  | 'replace'
  | 'add-link'
  | 'delete-link'
  | 'insert-image'
  | 'delete-image'
  | 'insert-divider'
  | 'delete-divider'

/** The `type` label of `docs_suggestions_created_total`, which groups the editor's suggestion types */
export type SuggestionTypeForMetrics = 'insertion' | 'replacement' | 'deletion' | 'formatting' | 'style' | 'other'

const SuggestionSummaryTypeToSuggestionTypeForMetrics: Record<SuggestionSummaryType, SuggestionTypeForMetrics> = {
  insert: 'insertion',
  delete: 'deletion',
  'property-change': 'style',
  split: 'insertion',
  join: 'deletion',
  'link-change': 'other',
  'style-change': 'style',
  replace: 'replacement',
  'add-link': 'other',
  'delete-link': 'other',
  'image-change': 'other',
  'insert-image': 'insertion',
  'delete-image': 'deletion',
  'indent-change': 'formatting',
  'insert-table': 'insertion',
  'delete-table': 'deletion',
  'insert-table-row': 'insertion',
  'duplicate-table-row': 'insertion',
  'delete-table-row': 'deletion',
  'insert-table-column': 'insertion',
  'delete-table-column': 'deletion',
  'duplicate-table-column': 'insertion',
  'block-type-change': 'other',
  'insert-divider': 'insertion',
  'delete-divider': 'deletion',
  'clear-formatting': 'style',
  'align-change': 'formatting',
}

/** A suggestion's type as `docs_suggestions_created_total` counts it, on both engines; `other` when the editor gave none */
export function getSuggestionTypeForMetrics(type: SuggestionSummaryType | undefined): SuggestionTypeForMetrics {
  return type ? SuggestionSummaryTypeToSuggestionTypeForMetrics[type] : 'other'
}
