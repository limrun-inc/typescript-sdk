# Changelog

## [0.92.3](https://github.com/limrun-inc/lim/compare/lim-v0.92.2...lim-v0.92.3) (2027-01-02)


### Bug Fixes

* **cli:** simplify GitHub setup and support CEL overrides across providers ([#1135](https://github.com/limrun-inc/lim/issues/1135)) ([258d76a](https://github.com/limrun-inc/lim/commit/258d76aca6f85673d1a7ece19f875e06be6f5717))

## [0.92.2](https://github.com/limrun-inc/lim/compare/lim-v0.92.1...lim-v0.92.2) (2027-01-02)


### Features

* configure workload identity and inspect permissions from lim ([#1133](https://github.com/limrun-inc/lim/issues/1133)) ([17c6f72](https://github.com/limrun-inc/lim/commit/17c6f72411681a365604b7a25aaa91bddba46904))
* request GitHub Actions OIDC tokens automatically for lim federation bindings ([#1131](https://github.com/limrun-inc/lim/issues/1131)) ([f18c937](https://github.com/limrun-inc/lim/commit/f18c9374b355e5aa5e9546b99befae643514eb76))

### Dependencies

* update @limrun/api to 0.110.5

## [0.92.1](https://github.com/limrun-inc/lim/compare/lim-v0.92.0...lim-v0.92.1) (2026-12-31)


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @limrun/api bumped to 0.110.4
    * @limrun/apple-auth bumped to 0.6.6
    * @limrun/play-auth bumped to 0.4.2

## [0.92.0](https://github.com/limrun-inc/lim/compare/lim-v0.91.1...lim-v0.92.0) (2026-12-31)


### Features

* **cli:** send one telemetry event per command ([#834](https://github.com/limrun-inc/lim/issues/834)) ([70c71fd](https://github.com/limrun-inc/lim/commit/70c71fdc90002f3e8e9b2cdda04956f2f5e7f9b3))


### Bug Fixes

* **cli:** handle links, interrupts and Windows colons in asset pull ([#1104](https://github.com/limrun-inc/lim/issues/1104)) ([1812c8c](https://github.com/limrun-inc/lim/commit/1812c8c176e377b134c2a7da448fef90c5e0605e))
* **cli:** warn when a disk snapshot restore is incomplete ([#1127](https://github.com/limrun-inc/lim/issues/1127)) ([e132dcc](https://github.com/limrun-inc/lim/commit/e132dcc46b2606c9a3ef85fc16d612255cf424dd))

## [0.91.1](https://github.com/limrun-inc/lim/compare/lim-v0.91.0...lim-v0.91.1) (2026-12-31)


### Bug Fixes

* **cli:** warn about an invalid --label instead of failing ([#1124](https://github.com/limrun-inc/lim/issues/1124)) ([53c29f3](https://github.com/limrun-inc/lim/commit/53c29f3c3588f5a1424155c35b098bc13fcbdf7c))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @limrun/api bumped to 0.110.3

## [0.91.0](https://github.com/limrun-inc/lim/compare/lim-v0.90.6...lim-v0.91.0) (2026-12-31)


### Features

* ship the SDK guides in the npm package ([#1099](https://github.com/limrun-inc/lim/issues/1099)) ([0edc3ec](https://github.com/limrun-inc/lim/commit/0edc3ecb2a00b380eb671e54e29a01f1c993a420))


### Bug Fixes

* **cli:** delete every instance that create --rm made, and refuse input that was silently changed ([#1117](https://github.com/limrun-inc/lim/issues/1117)) ([16f2f96](https://github.com/limrun-inc/lim/commit/16f2f968952d8ff7ae1d784bb786671cf6624354))
* **cli:** keep tests out of the npm package and list only real commands in the help ([#1116](https://github.com/limrun-inc/lim/issues/1116)) ([55d43ef](https://github.com/limrun-inc/lim/commit/55d43ef1ee3f89ecc77d084bfd4cf27a7e16a70b))
* **cli:** resolve asset pull names safely and keep files inside --output ([#1009](https://github.com/limrun-inc/lim/issues/1009)) ([67282df](https://github.com/limrun-inc/lim/commit/67282dfe7d547d46825a5189781cadf29a3a643d))
* download files atomically and clean up partial writes ([#1006](https://github.com/limrun-inc/lim/issues/1006)) ([0edc3ec](https://github.com/limrun-inc/lim/commit/0edc3ecb2a00b380eb671e54e29a01f1c993a420))
* honor AbortSignal during retry backoff and drop request listeners ([#1010](https://github.com/limrun-inc/lim/issues/1010)) ([0edc3ec](https://github.com/limrun-inc/lim/commit/0edc3ecb2a00b380eb671e54e29a01f1c993a420))
* validate pushFile input before opening its upload stream ([#1008](https://github.com/limrun-inc/lim/issues/1008)) ([0edc3ec](https://github.com/limrun-inc/lim/commit/0edc3ecb2a00b380eb671e54e29a01f1c993a420))
* watch for folder sync changes during the initial sync ([#1007](https://github.com/limrun-inc/lim/issues/1007)) ([0edc3ec](https://github.com/limrun-inc/lim/commit/0edc3ecb2a00b380eb671e54e29a01f1c993a420))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @limrun/api bumped to 0.110.2
