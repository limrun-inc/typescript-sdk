/**
 * The fields of an element tree node that name it: an iOS or macOS node's AX keys, or a Windows
 * node's UI Automation properties.
 */
type NamedElement = {
  type?: string;
  AXLabel?: string | null;
  title?: string | null;
  AXUniqueId?: string | null;
  ControlType?: string;
  Name?: string;
  AutomationId?: string;
};

/** A human line for an ax action's result, such as `Focused "Email"`. */
export function describeAxResult(verb: string, result: { element?: NamedElement | null }): string {
  const element = result.element;
  const name =
    element?.AXLabel || element?.title || element?.AXUniqueId || element?.Name || element?.AutomationId;
  if (name) return `${verb} "${name}"`;
  const kind = element?.type ?? element?.ControlType;
  return kind ? `${verb} the ${kind}` : `${verb} the element`;
}
