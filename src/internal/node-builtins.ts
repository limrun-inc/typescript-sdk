/**
 * The Node.js built-in modules the SDK uses, in one place.
 *
 * Browser bundles swap this file for `node-builtins.browser.ts`: the package.json `browser` map points
 * there, so a web app can import the whole SDK. Code that runs in both places must reach Node's
 * built-ins only through this module, and only inside the functions that need them, never at
 * module load. ESLint enforces the first rule; the browser stand-ins throw on first use, which
 * makes the second one show up in the browser tests.
 */
import child_process from 'child_process';
import dns from 'dns';
import fs from 'fs';
import http from 'http';
import https from 'https';
import net from 'net';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import stream from 'stream';
import streamPromises from 'stream/promises';
import tls from 'tls';
import url from 'url';
import util from 'util';
import zlib from 'zlib';

export {
  child_process,
  crypto,
  dns,
  fs,
  http,
  https,
  net,
  os,
  path,
  stream,
  streamPromises,
  tls,
  url,
  util,
  zlib,
};
