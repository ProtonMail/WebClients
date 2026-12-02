/**
 * Base class for immutable value objects, compared by their props.
 * Copied from @standardnotes/domain-core, so we no longer depend on it.
 */
export abstract class ValueObject<T extends object> {
  readonly props: T

  constructor(props: T) {
    this.props = Object.freeze(props)
  }

  equals(vo?: ValueObject<T>): boolean {
    if (vo === null || vo === undefined) {
      return false
    }

    return JSON.stringify(this.props) === JSON.stringify(vo.props)
  }
}
