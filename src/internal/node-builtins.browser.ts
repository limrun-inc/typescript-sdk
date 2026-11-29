// Browser build of node-builtins.ts; see the comment there. Each module throws when first used.
import type * as NodeBuiltins from './node-builtins';
import { nodeOnlyModule } from './node-only';

type Builtins = typeof NodeBuiltins;

export const child_process = nodeOnlyModule<Builtins['child_process']>('child_process');
export const crypto = nodeOnlyModule<Builtins['crypto']>('crypto');
export const dns = nodeOnlyModule<Builtins['dns']>('dns');
export const fs = nodeOnlyModule<Builtins['fs']>('fs');
export const http = nodeOnlyModule<Builtins['http']>('http');
export const https = nodeOnlyModule<Builtins['https']>('https');
export const net = nodeOnlyModule<Builtins['net']>('net');
export const os = nodeOnlyModule<Builtins['os']>('os');
export const path = nodeOnlyModule<Builtins['path']>('path');
export const stream = nodeOnlyModule<Builtins['stream']>('stream');
export const streamPromises = nodeOnlyModule<Builtins['streamPromises']>('stream/promises');
export const tls = nodeOnlyModule<Builtins['tls']>('tls');
export const url = nodeOnlyModule<Builtins['url']>('url');
export const util = nodeOnlyModule<Builtins['util']>('util');
export const zlib = nodeOnlyModule<Builtins['zlib']>('zlib');
