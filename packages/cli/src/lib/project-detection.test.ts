import { androidSyncRoot } from './project-detection';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { detectAndroidProject, hasIosTarget, hasMacosTarget } from './project-detection';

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

describe('detectAndroidProject', () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'lim-android-project-'));
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  function write(relativePath: string, content = ''): void {
    const file = path.join(root, relativePath);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }

  it('skips plugin dependencies and unapplied declarations in build logic', () => {
    write('settings.gradle.kts');
    write(
      'build-logic/build.gradle.kts',
      'implementation("com.android.application:com.android.application.gradle.plugin:8.0.0")',
    );
    write(
      'build.gradle.kts',
      'plugins { id("com.android.application") version "8.0.0"\n apply false }\n// id("com.android.application")',
    );
    expect(detectAndroidProject(root)).toBeUndefined();
    write('mobile/build.gradle.kts', 'plugins { id("com.android.application") }');
    expect(detectAndroidProject(root)).toBe(root);
  });

  it('detects a Kotlin Multiplatform application but ignores plugin declarations', () => {
    write('settings.gradle.kts');
    write('build.gradle.kts', 'alias(libs.plugins.androidApplication) apply false');
    expect(detectAndroidProject(root)).toBeUndefined();
    write('mobile/composeApp/build.gradle.kts', 'alias(libs.plugins.androidApplication)');
    expect(detectAndroidProject(root)).toBe(root);
  });

  it('includes React Native dependencies only within the selected directory', () => {
    write('package.json', JSON.stringify({ dependencies: { 'react-native': '0.83.0' } }));
    const android = path.join(root, 'android');
    expect(androidSyncRoot(android, root)).toBe(root);
    expect(androidSyncRoot(android, android)).toBe(android);
  });

  it('finds an app module applied through the version catalog', () => {
    write('settings.gradle.kts', 'include(":app")\n');
    write('app/build.gradle.kts', 'plugins {\n    alias(libs.plugins.android.application)\n}\n');
    expect(detectAndroidProject(root)).toBe(root);
  });

  it('finds a Groovy app in a subfolder', () => {
    write('android/settings.gradle', "include ':app'\n");
    write('android/app/build.gradle', "apply plugin: 'com.android.application'\n");
    expect(detectAndroidProject(root)).toBe(path.join(root, 'android'));
  });

  it('ignores a Gradle project without an Android app', () => {
    write('settings.gradle.kts', 'include(":lib")\n');
    write('lib/build.gradle.kts', 'plugins { kotlin("jvm") }\n');
    expect(detectAndroidProject(root)).toBeUndefined();
  });

  it("leaves an Expo app's generated android folder to the Expo flow", () => {
    write('package.json', JSON.stringify({ dependencies: { expo: '56.0.0' } }));
    write('app.json', '{}');
    write('android/settings.gradle', '');
    write('android/app/build.gradle', "apply plugin: 'com.android.application'\n");
    expect(detectAndroidProject(root)).toBeUndefined();
  });
});
