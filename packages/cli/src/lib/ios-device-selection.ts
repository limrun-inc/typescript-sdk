import type { XcodeClient } from '@limrun/api';
import { type IosInstanceCreateParams } from '@limrun/api/resources/ios-instances';

/** The spec fields that select a simulator: its model and an OSVersion clue. */
export type IosDeviceSelection = NonNullable<Parameters<XcodeClient['attachNewSimulator']>[0]>;

export type IosModel = NonNullable<IosInstanceCreateParams.Spec['model']>;

/** How a Limrun model appears to simctl and Xcode. */
export type IosModelDevice = {
  /** The simulator device type name, as `simctl list devicetypes` shows it. */
  name: string;
  /** The CoreSimulator device type identifier. */
  identifier: string;
  productFamily: 'iPhone' | 'iPad' | 'Apple Watch';
  /** The simulator platform, which names its runtimes: iOS or watchOS. */
  platform: 'iOS' | 'watchOS';
  /** Major OS versions the model runs on Limrun, oldest first. */
  osVersions: string[];
};

/**
 * Every model Limrun runs, with the simulator device type behind it and the OS versions it runs.
 * This is the one place that maps Limrun models to simctl device types; keep it in step with the
 * model and OSVersion descriptions in the API.
 */
export const IOS_MODEL_DEVICES: Record<IosModel, IosModelDevice> = {
  iphone: {
    name: 'iPhone 16 Pro',
    identifier: 'com.apple.CoreSimulator.SimDeviceType.iPhone-16-Pro',
    productFamily: 'iPhone',
    platform: 'iOS',
    osVersions: ['18', '26', '27'],
  },
  'iphone-se': {
    name: 'iPhone SE (3rd generation)',
    identifier: 'com.apple.CoreSimulator.SimDeviceType.iPhone-SE-3rd-generation',
    productFamily: 'iPhone',
    platform: 'iOS',
    osVersions: ['27'],
  },
  'iphone-17e': {
    name: 'iPhone 17e',
    identifier: 'com.apple.CoreSimulator.SimDeviceType.iPhone-17e',
    productFamily: 'iPhone',
    platform: 'iOS',
    osVersions: ['27'],
  },
  'iphone-16-pro-max': {
    name: 'iPhone 16 Pro Max',
    identifier: 'com.apple.CoreSimulator.SimDeviceType.iPhone-16-Pro-Max',
    productFamily: 'iPhone',
    platform: 'iOS',
    osVersions: ['27'],
  },
  'ipad-pro-13': {
    name: 'iPad Pro 13-inch (M4)',
    identifier: 'com.apple.CoreSimulator.SimDeviceType.iPad-Pro-13-inch-M4-8GB',
    productFamily: 'iPad',
    platform: 'iOS',
    osVersions: ['27'],
  },
  'iphone-duo': {
    name: 'iPhone Duo',
    identifier: 'com.apple.CoreSimulator.SimDeviceType.iPhone-Duo',
    productFamily: 'iPhone',
    platform: 'iOS',
    osVersions: ['27'],
  },
  ipad: {
    name: 'iPad Pro 11-inch (M4)',
    identifier: 'com.apple.CoreSimulator.SimDeviceType.iPad-Pro-11-inch-M4-8GB',
    productFamily: 'iPad',
    platform: 'iOS',
    osVersions: ['26', '27'],
  },
  watch: {
    name: 'Apple Watch Series 11 (46mm)',
    identifier: 'com.apple.CoreSimulator.SimDeviceType.Apple-Watch-Series-11-46mm',
    productFamily: 'Apple Watch',
    platform: 'watchOS',
    osVersions: ['26'],
  },
};

/** iOS models and major versions the --model and --os-version flags accept. */
export const IOS_MODELS = Object.keys(IOS_MODEL_DEVICES) as IosModel[];
// iPhone also runs 17, as an iPhone 15 Pro, for organizations with dedicated iOS 17 capacity. The
// model table leaves it out, so simctl shows iOS 17 for none of the shared device types.
export const IOS_OS_VERSIONS = ['17', '18', '26', '27'];

/** Maps the --os-version and --model flag values to the spec fields that select the simulator. */
export function iosDeviceSelection(osVersion?: string, model?: string): IosDeviceSelection {
  const spec: IosDeviceSelection = {};
  if (osVersion) {
    spec.clues = [{ kind: 'OSVersion', osVersion }];
  }
  if (model) {
    spec.model = model as NonNullable<IosDeviceSelection['model']>;
  }
  return spec;
}
