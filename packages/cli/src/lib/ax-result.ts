/** The fields of an iOS or macOS element tree node that name it. */
type NamedElement = {
  type: string;
  AXLabel?: string | null;
  title?: string | null;
  AXUniqueId?: string | null;
};

/** A human line for an ax action's result, such as `Focused "Email"`. */
export function describeAxResult(verb: string, result: { element?: NamedElement | null }): string {
  const element = result.element;
  const name = element?.AXLabel || element?.title || element?.AXUniqueId;
  if (name) return `${verb} "${name}"`;
  return element ? `${verb} the ${element.type}` : `${verb} the element`;
}
