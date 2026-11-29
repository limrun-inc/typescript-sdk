import { LimrunError } from '../core/error';

/** The error an SDK feature throws in a browser when it needs Node.js, naming what it reached for. */
export function nodeOnlyError(what: string): LimrunError {
  return new LimrunError(
    `${what} needs Node.js and is not available in a browser. This SDK feature works with local files, ` +
      'processes or raw TCP sockets; call it from Node.js instead.',
  );
}

/** A function that throws nodeOnlyError when called, for browser stand-ins of Node-only exports. */
export function nodeOnlyFunction(name: string): (...args: any[]) => never {
  return () => {
    throw nodeOnlyError(name);
  };
}

/** A class that throws nodeOnlyError when constructed, for browser stand-ins of Node-only exports. */
export function nodeOnlyClass(name: string): new (...args: any[]) => never {
  return class {
    constructor() {
      throw nodeOnlyError(name);
    }
  } as any;
}

// Properties bundlers, module interop helpers and promise resolution read without meaning to use
// the module. Answering undefined keeps those probes from throwing at load time.
const probeProperties = new Set<PropertyKey>(['__esModule', 'default', 'then', 'toJSON', '$$typeof']);

/** A stand-in for a Node built-in module whose every member throws nodeOnlyError when used. */
export function nodeOnlyModule<T extends object>(name: string): T {
  return new Proxy({} as T, {
    get(_target, prop) {
      if (typeof prop === 'symbol' || probeProperties.has(prop)) return undefined;
      throw nodeOnlyError(`${name}.${prop}`);
    },
    has() {
      return false;
    },
  });
}
