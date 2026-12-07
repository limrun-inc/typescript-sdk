import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { hasIosTarget, hasMacosTarget } from './project-detection';

describe('hasMacosTarget', () => {
  let projectDir: string;

  beforeEach(() => {
    projectDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lim-macos-target-'));
  });

  afterEach(() => {
    fs.rmSync(projectDir, { recursive: true, force: true });
  });

  function writePbxproj(relativeDir: string, settings: string): void {
    const xcodeproj = path.join(projectDir, relativeDir, 'App.xcodeproj');
    fs.mkdirSync(xcodeproj, { recursive: true });
    fs.writeFileSync(
      path.join(xcodeproj, 'project.pbxproj'),
      `buildSettings = {\n\t\t\t\t${settings}\n\t\t\t};\n`,
    );
  }

  it.each([
    ['a macosx SDKROOT', 'SDKROOT = macosx;'],
    ['a quoted macosx SDKROOT', 'SDKROOT = "macosx";'],
    [
      'a multiplatform target',
      'SDKROOT = auto;\n\t\t\t\tSUPPORTED_PLATFORMS = "iphoneos iphonesimulator macosx";',
    ],
  ])('finds %s', (_name, settings) => {
    writePbxproj('.', settings);
    expect(hasMacosTarget(projectDir)).toBe(true);
  });

  it.each([
    ['an iOS target', 'SDKROOT = iphoneos;'],
    ['a Mac Catalyst target', 'SDKROOT = iphoneos;\n\t\t\t\tSUPPORTS_MACCATALYST = YES;'],
  ])('ignores %s', (_name, settings) => {
    writePbxproj('.', settings);
    expect(hasMacosTarget(projectDir)).toBe(false);
  });

  it('finds a Mac target in a nested project', () => {
    writePbxproj('apps/mac', 'SDKROOT = macosx;');
    expect(hasMacosTarget(projectDir)).toBe(true);
  });

  it.each([
    ['platform: macOS', true],
    ['platform: [iOS, macOS]', true],
    ['platform: iOS', false],
  ])('reads an XcodeGen project.yml with %s', (platform, expected) => {
    fs.writeFileSync(
      path.join(projectDir, 'project.yml'),
      `name: App\ntargets:\n  App:\n    type: application\n    ${platform}\n`,
    );
    expect(hasMacosTarget(projectDir)).toBe(expected);
  });

  it('is false without a project', () => {
    expect(hasMacosTarget(projectDir)).toBe(false);
    expect(hasIosTarget(projectDir)).toBe(false);
  });

  it.each([
    ['SDKROOT = iphoneos;', true],
    ['SDKROOT = auto;\n\t\t\t\tSUPPORTED_PLATFORMS = "iphoneos iphonesimulator macosx";', true],
    ['SDKROOT = macosx;', false],
  ])('hasIosTarget reads %s', (settings, expected) => {
    writePbxproj('.', settings);
    expect(hasIosTarget(projectDir)).toBe(expected);
  });
});
