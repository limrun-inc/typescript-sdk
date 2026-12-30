import { Args } from '@oclif/core';

const integer = Args.integer({ required: true });

/**
 * The x and y arguments of a `tap` command. An element's name in their place is an easy mistake, so
 * the error names `tapByName`, the command that taps by name.
 */
export function tapCoordinateArgs(unit: string, tapByName: string) {
  const coordinate = (axis: string) =>
    Args.integer({
      description: `${axis} coordinate in ${unit}`,
      required: true,
      parse: async (input, context, options) => {
        // 12.5 and 100,200 are mistyped coordinates, not names.
        if (!/^[\d.,\s-]*$/.test(input)) {
          const name = JSON.stringify(input).replace(/[$`]/g, '\\$&');
          throw new Error(
            `Expected an integer but received: ${input}. To tap an element by name, run \`${tapByName} ${name}\`.`,
          );
        }
        return integer.parse(input, context, options);
      },
    });
  return { x: coordinate('X'), y: coordinate('Y') };
}
