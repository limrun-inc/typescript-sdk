# Changelog

## [0.110.5](https://github.com/limrun-inc/lim/compare/v0.110.4...v0.110.5) (2027-01-02)


### Documentation

* explain how GitHub Actions authentication works in the CLI and TypeScript SDK

## [0.110.4](https://github.com/limrun-inc/lim/compare/v0.110.3...v0.110.4) (2026-12-31)


### Documentation

* give every npm package a cover and a clear intro ([#1128](https://github.com/limrun-inc/lim/issues/1128)) ([a8ebc98](https://github.com/limrun-inc/lim/commit/a8ebc98e1032c10c1f76c6ada68b4776ae96f5f8))

## [0.110.3](https://github.com/limrun-inc/lim/compare/v0.110.2...v0.110.3) (2026-12-31)


### Bug Fixes

* **cli:** warn about an invalid --label instead of failing ([#1124](https://github.com/limrun-inc/lim/issues/1124)) ([53c29f3](https://github.com/limrun-inc/lim/commit/53c29f3c3588f5a1424155c35b098bc13fcbdf7c))

## [0.110.2](https://github.com/limrun-inc/lim/compare/v0.110.1...v0.110.2) (2026-12-31)


### Features

* ship the SDK guides in the npm package ([#1099](https://github.com/limrun-inc/lim/issues/1099)) ([0edc3ec](https://github.com/limrun-inc/lim/commit/0edc3ecb2a00b380eb671e54e29a01f1c993a420))


### Bug Fixes

* download files atomically and clean up partial writes ([#1006](https://github.com/limrun-inc/lim/issues/1006)) ([0edc3ec](https://github.com/limrun-inc/lim/commit/0edc3ecb2a00b380eb671e54e29a01f1c993a420))
* honor AbortSignal during retry backoff and drop request listeners ([#1010](https://github.com/limrun-inc/lim/issues/1010)) ([0edc3ec](https://github.com/limrun-inc/lim/commit/0edc3ecb2a00b380eb671e54e29a01f1c993a420))
* install fewer packages with the SDK ([#1120](https://github.com/limrun-inc/lim/issues/1120)) ([59f521a](https://github.com/limrun-inc/lim/commit/59f521acb19e5abe7145ccaed4412599addfa9a8))
* validate pushFile input before opening its upload stream ([#1008](https://github.com/limrun-inc/lim/issues/1008)) ([0edc3ec](https://github.com/limrun-inc/lim/commit/0edc3ecb2a00b380eb671e54e29a01f1c993a420))
* watch for folder sync changes during the initial sync ([#1007](https://github.com/limrun-inc/lim/issues/1007)) ([0edc3ec](https://github.com/limrun-inc/lim/commit/0edc3ecb2a00b380eb671e54e29a01f1c993a420))
* write every byte when a downloaded folder is unpacked ([#1119](https://github.com/limrun-inc/lim/issues/1119)) ([98c652f](https://github.com/limrun-inc/lim/commit/98c652f7829905dc3785769a684bb948df75c390))

## [0.110.1](https://github.com/limrun-inc/lim/compare/v0.110.0...v0.110.1) (2026-12-30)


### Bug Fixes

* **apple-auth:** send the first sign-in step once more when Apple refuses it with -900007 ([#1078](https://github.com/limrun-inc/lim/issues/1078)) ([ae2abcc](https://github.com/limrun-inc/lim/commit/ae2abcc5cfae26c768189edc821781c671749878))


### Chores

* **cli:** release 0.90.4 with SDK 0.110.0 ([#1086](https://github.com/limrun-inc/lim/issues/1086)) ([99d77ea](https://github.com/limrun-inc/lim/commit/99d77ea6703cc8f8faed24353c44ae544fadd004))
* **cli:** release 0.90.5 with apple-auth 0.6.4 ([#1088](https://github.com/limrun-inc/lim/issues/1088)) ([3296c07](https://github.com/limrun-inc/lim/commit/3296c07c41e2f0dd9191be5294b47fcd0c4e92c9))

## [0.110.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.109.1...v0.110.0) (2026-12-30)


### Features

* let instance clients and tunnels renew their token ([#1080](https://github.com/limrun-inc/typescript-sdk/issues/1080)) ([f6629d3](https://github.com/limrun-inc/typescript-sdk/commit/f6629d36ff1bafb47f156f0a0be7b1630e622f9f))


### Bug Fixes

* **cli:** renew an instance token that expired ([#1077](https://github.com/limrun-inc/typescript-sdk/issues/1077)) ([3d7d7a1](https://github.com/limrun-inc/typescript-sdk/commit/3d7d7a1d2dd22830b74f6be97876bf7521e9f1a2))
* **cli:** say what to run next in three common errors ([#1084](https://github.com/limrun-inc/typescript-sdk/issues/1084)) ([79e85e9](https://github.com/limrun-inc/typescript-sdk/commit/79e85e99d38fd4b15ad002a5e8b9bbd3aa788d59))


### Chores

* **cli:** release 0.90.1 with SDK 0.109.1 ([#1081](https://github.com/limrun-inc/typescript-sdk/issues/1081)) ([0312be0](https://github.com/limrun-inc/typescript-sdk/commit/0312be0270802127edfa04f55f7db79e6bb9e65b))
* **cli:** release 0.90.2 ([#1083](https://github.com/limrun-inc/typescript-sdk/issues/1083)) ([42cfa47](https://github.com/limrun-inc/typescript-sdk/commit/42cfa47da4f34253471972cdf5abaa2504fd3307))
* **cli:** release 0.90.3 ([#1085](https://github.com/limrun-inc/typescript-sdk/issues/1085)) ([b42958f](https://github.com/limrun-inc/typescript-sdk/commit/b42958f450bc30f9111269510f4904bbd9555a0c))

## [0.109.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.109.0...v0.109.1) (2026-12-29)


### Features

* agent-device and T3 Code on instances, and VoiceOver on iOS ([#1067](https://github.com/limrun-inc/typescript-sdk/issues/1067)) ([dc19a96](https://github.com/limrun-inc/typescript-sdk/commit/dc19a96bd4313b6d68880953e4b2b06bb505707e))


### Chores

* **cli:** release 0.90.0 with SDK 0.109.0 ([#1075](https://github.com/limrun-inc/typescript-sdk/issues/1075)) ([1644e4f](https://github.com/limrun-inc/typescript-sdk/commit/1644e4f6ca2680a40f3b1bbdfda46a718b0597ac))

## [0.109.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.108.0...v0.109.0) (2026-12-29)


### Features

* **chrome:** block domains on Chrome instances ([#1049](https://github.com/limrun-inc/typescript-sdk/issues/1049)) ([2007bbe](https://github.com/limrun-inc/typescript-sdk/commit/2007bbe70edf34dbe2553de13faf55de813114bf))


### Chores

* **cli:** release 0.89.2 with SDK 0.108.0 ([#1070](https://github.com/limrun-inc/typescript-sdk/issues/1070)) ([fab311b](https://github.com/limrun-inc/typescript-sdk/commit/fab311bfc635ba55bebf1e242fe4df140308559c))
* **ui:** release 0.34.0 ([#1072](https://github.com/limrun-inc/typescript-sdk/issues/1072)) ([e7c8fad](https://github.com/limrun-inc/typescript-sdk/commit/e7c8fad97e3580f08f2e90132a28aae689b1e412))

## [0.108.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.107.0...v0.108.0) (2026-12-29)


### Features

* **ui:** show the pointer shape a Chrome instance reports ([#1064](https://github.com/limrun-inc/typescript-sdk/issues/1064)) ([f3f0128](https://github.com/limrun-inc/typescript-sdk/commit/f3f0128a00a566e79d3d52ed8c6810d337bc4f46))


### Bug Fixes

* **cli:** exit with 255 on Windows too when the remote process was killed ([c163087](https://github.com/limrun-inc/typescript-sdk/commit/c16308792fd8ec167118d67ba11e0e061989d7a3))
* **cli:** keep the command's exit code when its instance has ended ([52500f5](https://github.com/limrun-inc/typescript-sdk/commit/52500f572fefc0bb3e897ad962d5b0d32fcff41a))
* **cli:** say why an instance ended in every get command ([ac98645](https://github.com/limrun-inc/typescript-sdk/commit/ac98645a86d5427822f1735a317b2cebb3b3e5c9))
* **cli:** say why the instance ended when that killed the command ([9b944ff](https://github.com/limrun-inc/typescript-sdk/commit/9b944ffb078e3bf957f58100ce22b68facae4462))
* **cli:** say why the instance ended with --json too ([f691191](https://github.com/limrun-inc/typescript-sdk/commit/f691191a4dba25207699e702c9556acef6a916c2))
* stop scripts from acting on the wrong instance, and keep file paths and forwarded responses whole ([#1068](https://github.com/limrun-inc/typescript-sdk/issues/1068)) ([1dfa88c](https://github.com/limrun-inc/typescript-sdk/commit/1dfa88caf4b18d41862dc20254cdd9a3f42a45cb))
* **ui:** type as the viewer's own computer does in desktop guests ([#1063](https://github.com/limrun-inc/typescript-sdk/issues/1063)) ([41f8d17](https://github.com/limrun-inc/typescript-sdk/commit/41f8d17aeb62ba9f6e7b8ce4bdbcc4ae69cd3c67))


### Chores

* **cli:** release 0.89.0 with SDK 0.107.0 ([#1059](https://github.com/limrun-inc/typescript-sdk/issues/1059)) ([26f2d1a](https://github.com/limrun-inc/typescript-sdk/commit/26f2d1ac79987afc7f4563510d08bf063cff9001))
* **cli:** release 0.89.1 with SDK 0.107.0 ([02afa56](https://github.com/limrun-inc/typescript-sdk/commit/02afa56bc8cf54e796041e78fab965b7eff7c35d))


### Documentation

* say which keys Android pressKey takes and that a digit types itself ([#1048](https://github.com/limrun-inc/typescript-sdk/issues/1048)) ([afd0ed2](https://github.com/limrun-inc/typescript-sdk/commit/afd0ed20a06a0181e6d838ed2f84c5e5c17df15b))

## [0.107.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.106.1...v0.107.0) (2026-12-27)


### Features

* **chrome:** stealth option at create, and lim chrome create --stealth ([#1058](https://github.com/limrun-inc/typescript-sdk/issues/1058)) ([0245027](https://github.com/limrun-inc/typescript-sdk/commit/02450274ecebe5dba7bad6a2749003b27059dd25))


### Bug Fixes

* **cli:** attach a new simulator for --ios when the old one has ended ([#1050](https://github.com/limrun-inc/typescript-sdk/issues/1050)) ([7ffff6b](https://github.com/limrun-inc/typescript-sdk/commit/7ffff6b83b2fee138912800a0e7249f185e28291))
* **cli:** bound the waits on an instance that no longer answers ([d20a5fc](https://github.com/limrun-inc/typescript-sdk/commit/d20a5fc3437dba72fa89e4bc095987fc779f105f))
* **cli:** create nothing in gradle attach-emulator ([4fbbc82](https://github.com/limrun-inc/typescript-sdk/commit/4fbbc821a1495fb8679a48188bb3b3b3081a5058))
* **cli:** end a long-running command when its instance is gone ([e9e2b49](https://github.com/limrun-inc/typescript-sdk/commit/e9e2b49997f0e2ffb1c1992f9e911ad0fea790cd))
* **cli:** find a lost connection behind a command's own words ([81c79b8](https://github.com/limrun-inc/typescript-sdk/commit/81c79b8f5b56d3edb8210fbc32785b4c5ba83b5d))
* **cli:** keep the cause when lim deletes the instance it created ([3a38720](https://github.com/limrun-inc/typescript-sdk/commit/3a38720d49dbf2919953d14f43abd3960e4faf8d))
* **cli:** log why a detached tunnel ended ([88ed25f](https://github.com/limrun-inc/typescript-sdk/commit/88ed25fb7be3d44b64d9acab3202ff938595e03d))
* **cli:** recognize more errors of an ended instance ([c5850f7](https://github.com/limrun-inc/typescript-sdk/commit/c5850f7f68e9ed5fea2b311f0eff287d05f604f5))
* **cli:** reconnect a background session that gave up ([314ce26](https://github.com/limrun-inc/typescript-sdk/commit/314ce266193170c3931912904f8957ca49fa786b))
* **cli:** report an ended instance only when its record says so ([c76d86b](https://github.com/limrun-inc/typescript-sdk/commit/c76d86b23a0063013dbc6e5eeeaab9e53a0648dd))
* **cli:** report why an instance ended while a build was running ([#1042](https://github.com/limrun-inc/typescript-sdk/issues/1042)) ([87213c3](https://github.com/limrun-inc/typescript-sdk/commit/87213c33d7b430eb2cef80fa78b6d3ce7a838c90))
* **cli:** say that a device or desktop instance has ended, and why ([a0d555d](https://github.com/limrun-inc/typescript-sdk/commit/a0d555de821110b4de7eb57c6618f63cc3d4aba0))
* **cli:** say that an instance has ended, and why ([8534394](https://github.com/limrun-inc/typescript-sdk/commit/8534394fd241454d4b0ee7edd8a84677ffefdbf8))
* **cli:** say why a forward or tunnel lost its instance ([daebdaf](https://github.com/limrun-inc/typescript-sdk/commit/daebdafc4fe0a0119c4717b3d7712092ca57253a))
* **cli:** stop watching the connection when the user stops the command ([142cd2c](https://github.com/limrun-inc/typescript-sdk/commit/142cd2c8d49a40d1579d4b2ce073ab5f1685b0e6))
* **cli:** tell a lost connection by its type, not by its text ([672b1d9](https://github.com/limrun-inc/typescript-sdk/commit/672b1d99ed4280539ba3ea185a93537bfba17ed5))


### Chores

* **cli:** release 0.88.1 with SDK 0.106.1 ([#1044](https://github.com/limrun-inc/typescript-sdk/issues/1044)) ([ea01e1c](https://github.com/limrun-inc/typescript-sdk/commit/ea01e1c2470306daace7177f35f82a185ef82cc3))
* **cli:** release 0.88.2 with SDK 0.106.1 ([#1051](https://github.com/limrun-inc/typescript-sdk/issues/1051)) ([0157f16](https://github.com/limrun-inc/typescript-sdk/commit/0157f16a2d7f5f9a0a4da697fbae890e8c2abe65))
* **cli:** release 0.88.3 with SDK 0.106.1 ([22fac83](https://github.com/limrun-inc/typescript-sdk/commit/22fac83e56a7be0ce4203bd8d0c1047873fa9f58))
* **cli:** release 0.88.4 with SDK 0.106.1 ([1d77909](https://github.com/limrun-inc/typescript-sdk/commit/1d779099c97421ac27df3067a569371db338811d))
* **deps:** update semver in the CLI lockfile ([#1056](https://github.com/limrun-inc/typescript-sdk/issues/1056)) ([952b193](https://github.com/limrun-inc/typescript-sdk/commit/952b1933f39578bc2386ed38048ef94a98b06603))

## [0.106.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.106.0...v0.106.1) (2026-12-24)


### Bug Fixes

* **cli:** wait for a login until its link expires ([#1039](https://github.com/limrun-inc/typescript-sdk/issues/1039)) ([70909e7](https://github.com/limrun-inc/typescript-sdk/commit/70909e7f40dc86dc601b9e61a06814b6bf191c23))
* report why an instance ended when a build's event stream dies ([#1023](https://github.com/limrun-inc/typescript-sdk/issues/1023)) ([2f2f5b3](https://github.com/limrun-inc/typescript-sdk/commit/2f2f5b3fb0787bf238a62c27cdb91ec8a9785f2e))


### Chores

* **cli:** release 0.88.0 with SDK 0.106.0 ([#1040](https://github.com/limrun-inc/typescript-sdk/issues/1040)) ([e0deb9b](https://github.com/limrun-inc/typescript-sdk/commit/e0deb9bb7d8939ee7b54c57cecfc007f3d44d305))


### Documentation

* **cli:** shorten the README and add a cover ([#1038](https://github.com/limrun-inc/typescript-sdk/issues/1038)) ([68cbe26](https://github.com/limrun-inc/typescript-sdk/commit/68cbe26251d023ba7eefff0e4296c323e45fe7af))

## [0.106.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.105.1...v0.106.0) (2026-12-23)


### Features

* Android hang reports, memory reports, heap dumps and janky frames ([#1037](https://github.com/limrun-inc/typescript-sdk/issues/1037)) ([d6e8e90](https://github.com/limrun-inc/typescript-sdk/commit/d6e8e9099ac0ce524a59ef6dbbf637538d9ffc3e))
* **cli:** show iOS app install times in list-apps ([#1035](https://github.com/limrun-inc/typescript-sdk/issues/1035)) ([d7e8c06](https://github.com/limrun-inc/typescript-sdk/commit/d7e8c06ec5cdfe7cdd92bec4e69465e64c38e991))
* report proxy startup failures in the SDK and CLI ([#1034](https://github.com/limrun-inc/typescript-sdk/issues/1034)) ([dc776cf](https://github.com/limrun-inc/typescript-sdk/commit/dc776cff504f99cae1be251d5bc42f7502daf4a9))
* saved proxies and the managed proxy on Windows ([#997](https://github.com/limrun-inc/typescript-sdk/issues/997)) ([8bfc0b8](https://github.com/limrun-inc/typescript-sdk/commit/8bfc0b8811601064053ac965144c7d80014f5022))


### Bug Fixes

* keep app archive extraction inside the app bundle ([6322593](https://github.com/limrun-inc/typescript-sdk/commit/632259378ae69e3989cee3f01fed793f081b5ae3))
* keep app archive extraction inside the app bundle ([d84b266](https://github.com/limrun-inc/typescript-sdk/commit/d84b26667c40c8f01829129caafd2416412c1576))
* keep owner access to directories extracted from an app archive ([db82cbc](https://github.com/limrun-inc/typescript-sdk/commit/db82cbc6fc2e9c03dc2c081580aa96bed18664ea))
* refuse a dangling symlink that leaves the app bundle ([7a6668a](https://github.com/limrun-inc/typescript-sdk/commit/7a6668a8f8e104cd73e989ebbbfdba2d4b8d8626))


### Chores

* **cli:** release 0.87.1 with SDK 0.105.1 ([f512790](https://github.com/limrun-inc/typescript-sdk/commit/f512790a08b31580a04d48d58f8c3014b2763d45))

## [0.105.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.105.0...v0.105.1) (2026-12-23)


### Bug Fixes

* **android:** reject a failed first connect with its error ([#1030](https://github.com/limrun-inc/typescript-sdk/issues/1030)) ([44f5c5f](https://github.com/limrun-inc/typescript-sdk/commit/44f5c5fc0f573610fa3ad701364baa2bdb439caa))
* **cli:** report how a deleted instance's save ended ([#1029](https://github.com/limrun-inc/typescript-sdk/issues/1029)) ([b649624](https://github.com/limrun-inc/typescript-sdk/commit/b649624134a27647f517d26b860bf3f54dfae9e0))
* **cli:** state Chrome's one recording and which instances take an all-traffic proxy ([#1028](https://github.com/limrun-inc/typescript-sdk/issues/1028)) ([a296452](https://github.com/limrun-inc/typescript-sdk/commit/a2964527a07a9916718d2f9203b7cad6c15655d1))
* **tunnel:** let the open's timer report the last address's timeout ([d078261](https://github.com/limrun-inc/typescript-sdk/commit/d0782612493792ad59288d240a3cfe947788f63d))
* **tunnel:** share the connect time between a name's addresses ([2d122f5](https://github.com/limrun-inc/typescript-sdk/commit/2d122f58886567ee95ea35f0c43e5fc80f636a0e))
* **tunnel:** time the connect over every address tried ([52a35ed](https://github.com/limrun-inc/typescript-sdk/commit/52a35edea96979fd13a4c70e3e74b4ca65b0afa8))
* **tunnel:** try every address a tunnel name resolves to ([48a01f8](https://github.com/limrun-inc/typescript-sdk/commit/48a01f82e3aa82f62430a1e94980200539a8d695))


### Chores

* **cli:** release 0.87.0 with SDK 0.105.0 ([#1026](https://github.com/limrun-inc/typescript-sdk/issues/1026)) ([b2a34f6](https://github.com/limrun-inc/typescript-sdk/commit/b2a34f6c65ba1848690bdad94e296e2c326b948b))

## [0.105.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.104.0...v0.105.0) (2026-12-22)


### Features

* **chrome:** capture the browser's console and network ([#1013](https://github.com/limrun-inc/typescript-sdk/issues/1013)) ([2fca18e](https://github.com/limrun-inc/typescript-sdk/commit/2fca18e5564cfe08d4f33b03a13ee42c69ac3c7f))
* **chrome:** keep a browser profile between instances ([#1017](https://github.com/limrun-inc/typescript-sdk/issues/1017)) ([997e16c](https://github.com/limrun-inc/typescript-sdk/commit/997e16c93f32fdac187dd9fd27c26bc26a461b4d))
* **chrome:** move files in and out of the browser's folder ([#1011](https://github.com/limrun-inc/typescript-sdk/issues/1011)) ([#1024](https://github.com/limrun-inc/typescript-sdk/issues/1024)) ([219f815](https://github.com/limrun-inc/typescript-sdk/commit/219f8158ad4c42f4135c6131da3f45dbee326b46))
* **chrome:** proxies and a tunnel to localhost ([#1014](https://github.com/limrun-inc/typescript-sdk/issues/1014)) ([b11a63e](https://github.com/limrun-inc/typescript-sdk/commit/b11a63ebee4a7708d76b19a7d6749439928e3a3c))
* **chrome:** screen size, locale, timezone and extensions at create ([#1012](https://github.com/limrun-inc/typescript-sdk/issues/1012)) ([21b3868](https://github.com/limrun-inc/typescript-sdk/commit/21b38682458e871ca4f7663338340a9e3b93a9f7))


### Chores

* **cli:** release 0.86.0 with SDK 0.104.0 ([#1021](https://github.com/limrun-inc/typescript-sdk/issues/1021)) ([19e1fe2](https://github.com/limrun-inc/typescript-sdk/commit/19e1fe25491b19b72961cdf233e004e9bf8d1e73))

## [0.104.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.103.0...v0.104.0) (2026-12-21)


### Features

* **cli:** drive, record and open URLs in Chrome instances ([#1000](https://github.com/limrun-inc/typescript-sdk/issues/1000)) ([5cec85a](https://github.com/limrun-inc/typescript-sdk/commit/5cec85ae72bada9071251dc37def4ce1ac7865a3))
* **cli:** show upload progress during iOS and Android installs ([#1018](https://github.com/limrun-inc/typescript-sdk/issues/1018)) ([e98db71](https://github.com/limrun-inc/typescript-sdk/commit/e98db7141d2edbf4dacb57feec085ab468930550))
* **ui:** frame every iPhone, iPad and Apple Watch simulator ([#998](https://github.com/limrun-inc/typescript-sdk/issues/998)) ([4503364](https://github.com/limrun-inc/typescript-sdk/commit/4503364dc13368987fd5b0f03fca1bb0d60005a8))


### Bug Fixes

* **tunnel:** send resetsInactivityTimeout whenever the caller sets it ([#1020](https://github.com/limrun-inc/typescript-sdk/issues/1020)) ([ca95d8f](https://github.com/limrun-inc/typescript-sdk/commit/ca95d8fecd12791eec7058c6c6c2421e93de9d8b))


### Chores

* **cli:** release 0.85.0 with SDK 0.103.0 ([#1015](https://github.com/limrun-inc/typescript-sdk/issues/1015)) ([22e2816](https://github.com/limrun-inc/typescript-sdk/commit/22e2816963105199468c402c273025af39ab26da))

## [0.103.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.102.0...v0.103.0) (2026-12-18)


### Features

* choose the managed proxy's exit country ([#994](https://github.com/limrun-inc/typescript-sdk/issues/994)) ([e22d3ee](https://github.com/limrun-inc/typescript-sdk/commit/e22d3ee7b7e8bc0c600b20ad37aedc09f1fe3796))
* **cli:** --proxy managed, and a proxy of your own on iOS ([#992](https://github.com/limrun-inc/typescript-sdk/issues/992)) ([27059b9](https://github.com/limrun-inc/typescript-sdk/commit/27059b9336d338cf54e43018273d3123f34d549f))
* **cli:** print the Console URL for Chrome instances ([#999](https://github.com/limrun-inc/typescript-sdk/issues/999)) ([c625fe7](https://github.com/limrun-inc/typescript-sdk/commit/c625fe76274bb31a0421e1f320924751091b3d8c))
* send an iOS simulator's proxied traffic through a residential proxy that Limrun runs ([#988](https://github.com/limrun-inc/typescript-sdk/issues/988)) ([b7de1f2](https://github.com/limrun-inc/typescript-sdk/commit/b7de1f2e83ca257004d41162b81066c2eab99fcb))
* the managed proxy and a proxy for all traffic on Android ([#996](https://github.com/limrun-inc/typescript-sdk/issues/996)) ([84ba8bf](https://github.com/limrun-inc/typescript-sdk/commit/84ba8bf28bda72960de875afacede9de2c04a11f))
* **ui:** frame iPads and Apple Watches, release 0.32.0 ([#993](https://github.com/limrun-inc/typescript-sdk/issues/993)) ([6d2f2f1](https://github.com/limrun-inc/typescript-sdk/commit/6d2f2f17b703ae0107e8cb652af2aa2beed638fc))


### Bug Fixes

* **cli:** build every record command's persist flags from one helper ([4cde98f](https://github.com/limrun-inc/typescript-sdk/commit/4cde98fd53311d6974d7bcd15a6421cbadbd755f))
* **cli:** refuse every misused record flag before reaching the instance ([0dd2ee4](https://github.com/limrun-inc/typescript-sdk/commit/0dd2ee4670d684ecba5ddbf2157ec3dd0ddbd8ee))
* **cli:** send telemetry under the user who logged in ([#953](https://github.com/limrun-inc/typescript-sdk/issues/953)) ([5df6790](https://github.com/limrun-inc/typescript-sdk/commit/5df67907cf68fc816bc85579d4e3bfde0c7e32eb))


### Chores

* **cli:** build macOS and Windows recordings from one desktop command ([ba05817](https://github.com/limrun-inc/typescript-sdk/commit/ba05817c310b98de9fa0e4a173cce0b2013a0b83))
* **cli:** release 0.84.0 with lim windows recordings and SDK 0.102.0 ([4910e59](https://github.com/limrun-inc/typescript-sdk/commit/4910e599acae55c6492f6fdb6b74dcfe552d89a8))
* **cli:** say which .exe installers run as is and which install as portable apps ([55480bc](https://github.com/limrun-inc/typescript-sdk/commit/55480bcb95947c7bb3c33d5df86ee7e8cef83d0c))


### Documentation

* say that an iOS instance takes the residential proxy, not a proxy of your own ([#989](https://github.com/limrun-inc/typescript-sdk/issues/989)) ([7155994](https://github.com/limrun-inc/typescript-sdk/commit/7155994e2ad115821b2801dacbdaa1311f5719e2))

## [0.102.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.101.0...v0.102.0) (2026-12-16)


### Features

* **windows:** keep screen recordings after the instance ends ([54b7004](https://github.com/limrun-inc/typescript-sdk/commit/54b70045c25056445e483a2eebfb5bd36361dfaa))


### Bug Fixes

* **windows:** keep the recording filter when the caller passes a query ([020afb4](https://github.com/limrun-inc/typescript-sdk/commit/020afb4e0b599bb6f7090b867e9865283028256a))


### Chores

* **cli:** release 0.83.0 with SDK 0.101.0 ([#983](https://github.com/limrun-inc/typescript-sdk/issues/983)) ([905db36](https://github.com/limrun-inc/typescript-sdk/commit/905db363c7f7aa7500b81fd384acaf19b1dc6141))

## [0.101.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.100.0...v0.101.0) (2026-12-16)


### Features

* send a Mac's traffic through a residential proxy that Limrun runs ([#981](https://github.com/limrun-inc/typescript-sdk/issues/981)) ([8ac95ae](https://github.com/limrun-inc/typescript-sdk/commit/8ac95ae3beecc9e54dcb8e3439af3bb901ddd271))
* **xcode:** encrypt Xcode snapshots with a key the caller holds ([#972](https://github.com/limrun-inc/typescript-sdk/issues/972)) ([49d6dec](https://github.com/limrun-inc/typescript-sdk/commit/49d6decff01e147a3f3e7ced5aba1aa6c6e868be))


### Chores

* **cli:** release 0.82.0 with lim windows record and installs from assets ([bd9f5c5](https://github.com/limrun-inc/typescript-sdk/commit/bd9f5c5acaa725e4eb57e87b43ea6173b07a291c))

## [0.100.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.99.0...v0.100.0) (2026-12-16)


### Features

* **cli:** lim chrome commands for Chrome instances ([#967](https://github.com/limrun-inc/typescript-sdk/issues/967)) ([e3689d9](https://github.com/limrun-inc/typescript-sdk/commit/e3689d90d651033e5ba1869afc685d49738b32d5))
* **ui:** frame Chrome instances in a browser window, release 0.30.0 ([#973](https://github.com/limrun-inc/typescript-sdk/issues/973)) ([2d318dc](https://github.com/limrun-inc/typescript-sdk/commit/2d318dcf207f3c2fff5b6cda43027a33ede93ab2))
* **ui:** paste the viewer's clipboard into Chrome instances, release 0.31.0 ([#975](https://github.com/limrun-inc/typescript-sdk/issues/975)) ([e2e1d74](https://github.com/limrun-inc/typescript-sdk/commit/e2e1d746ab51a2314f3eb4d5596a0d045a23ab9d))
* **windows:** install apps from assets and app archives ([072d487](https://github.com/limrun-inc/typescript-sdk/commit/072d487b9c373f9b5c73e1df4ef65c7f0c407de5))
* **windows:** record a Windows instance's screen ([a0b0752](https://github.com/limrun-inc/typescript-sdk/commit/a0b0752007806efb195a325559914027161a5634))


### Chores

* **cli:** release 0.80.0 with SDK 0.99.0 ([#969](https://github.com/limrun-inc/typescript-sdk/issues/969)) ([435b13a](https://github.com/limrun-inc/typescript-sdk/commit/435b13a5a2316e146834c538ef27c8f5bf157bd5))
* **cli:** release 0.81.0 with lim chrome ([#971](https://github.com/limrun-inc/typescript-sdk/issues/971)) ([4621e3c](https://github.com/limrun-inc/typescript-sdk/commit/4621e3c0fd6d7d7087d7fe5f17f7f6d0e01a6946))

## [0.99.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.98.0...v0.99.0) (2026-12-15)


### Features

* **chrome:** rename Linux Chrome instances to Chrome instances ([#965](https://github.com/limrun-inc/typescript-sdk/issues/965)) ([5e7aacd](https://github.com/limrun-inc/typescript-sdk/commit/5e7aacd35702597ded118f1c03daf97da6cc24f3))
* **ios:** configure simulator snapshots as spec.snapshot, like Xcode and Gradle ([#798](https://github.com/limrun-inc/typescript-sdk/issues/798)) ([d8516a7](https://github.com/limrun-inc/typescript-sdk/commit/d8516a7935e4ac96f81f145d9dabfe0ebf90796b))
* **ios:** encrypt simulator snapshots with a key the caller holds ([#968](https://github.com/limrun-inc/typescript-sdk/issues/968)) ([835313c](https://github.com/limrun-inc/typescript-sdk/commit/835313c6cce4d23f052359a5bbefabce17cb594a))
* **linux-chrome:** Linux Chrome instances in the SDK ([#961](https://github.com/limrun-inc/typescript-sdk/issues/961)) ([b847bd5](https://github.com/limrun-inc/typescript-sdk/commit/b847bd52a41a44ea0e9ca018f0c77d1335b645e4))
* send chosen domains, or all of a Mac's traffic, through your own proxy ([#964](https://github.com/limrun-inc/typescript-sdk/issues/964)) ([87d2546](https://github.com/limrun-inc/typescript-sdk/commit/87d254675f6373c7b041c20eb6df1348b0f6fdf0))
* **ui:** drive Linux Chrome instances with desktop input, release 0.27.0 ([#959](https://github.com/limrun-inc/typescript-sdk/issues/959)) ([2cc88af](https://github.com/limrun-inc/typescript-sdk/commit/2cc88afb0ab6b6a2d17205f97509a39eb5049b57))
* **ui:** put text copied in a guest on the viewer's clipboard, release 0.28.0 ([#962](https://github.com/limrun-inc/typescript-sdk/issues/962)) ([c406cc8](https://github.com/limrun-inc/typescript-sdk/commit/c406cc81be704aa1a1caab004e3b91f39a2117c1))
* **ui:** stream Chrome instances under their new chrome_ IDs, release 0.29.0 ([#966](https://github.com/limrun-inc/typescript-sdk/issues/966)) ([29d97af](https://github.com/limrun-inc/typescript-sdk/commit/29d97af75ee323d6c0d0d7a2bf5f8c908f3b0b24))


### Bug Fixes

* **cli:** keep repeated arguments after -- in the order typed ([7ac2e88](https://github.com/limrun-inc/typescript-sdk/commit/7ac2e88a5180b310c52750d3e58b92e55d0d9c91))
* **cli:** sample stacks and report memory without the control WebSocket ([21e17cc](https://github.com/limrun-inc/typescript-sdk/commit/21e17cc0fe405df48134e568206ef8fc1d7885f2))
* **cli:** type the iOS connection as the SDK's InstanceAddress ([37063c4](https://github.com/limrun-inc/typescript-sdk/commit/37063c479bf83a92c0f6019ec65cda774f95e0a9))


### Chores

* **cli:** release 0.79.1 with SDK 0.98.0 ([53fd4d3](https://github.com/limrun-inc/typescript-sdk/commit/53fd4d37dd9a984f710c83d93e2f93611fbc8fb4))

## [0.98.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.97.0...v0.98.0) (2026-12-14)


### Features

* **ios:** export the instance address type and check standalone results ([dc55ef9](https://github.com/limrun-inc/typescript-sdk/commit/dc55ef94252cae1ac3341199da195aa2d8b290a5))
* **ios:** sample stacks and report memory with only the apiUrl and token ([fc513b6](https://github.com/limrun-inc/typescript-sdk/commit/fc513b68f9654d286352f793c1af6fab5d7bdb7d))


### Bug Fixes

* **cli:** report an instance the API lists as terminated as not found, not as an old runtime ([a5083a7](https://github.com/limrun-inc/typescript-sdk/commit/a5083a74adcd9311999368a970a121a2dd5a05eb))
* **cli:** upload local files given to lim ios simctl addmedia and push ([7237361](https://github.com/limrun-inc/typescript-sdk/commit/7237361c75e3b0616834e2f1c7a332d37439fe15))
* **cli:** validate a cached rbe sandbox with the shared gone check ([fab8067](https://github.com/limrun-inc/typescript-sdk/commit/fab8067b581f4d6b95c36b4703b71be18de46253))
* **ui:** frame Windows guests in a laptop, in 2D and 3D, release 0.26.0 ([ec35b4a](https://github.com/limrun-inc/typescript-sdk/commit/ec35b4add9cd49b44d40b22edefabbc199b80354))
* **ui:** make room for the 2D and 3D switch only when it shows ([44134ad](https://github.com/limrun-inc/typescript-sdk/commit/44134ad331074d29e91178997b32ef642d5ce657))
* **ui:** name the laptop and Windows in 3D, and never draw a MacBook around Windows ([b445b9a](https://github.com/limrun-inc/typescript-sdk/commit/b445b9aec10e9d15de0222650c91e1e2098aa2c1))


### Chores

* **cli:** release 0.79.0 with SDK 0.97.0 ([fb78a80](https://github.com/limrun-inc/typescript-sdk/commit/fb78a807beae7cd02a699733ad087927949ae520))

## [0.97.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.96.0...v0.97.0) (2026-12-14)


### Features

* **windows:** disk snapshots on Windows instances ([cc427e4](https://github.com/limrun-inc/typescript-sdk/commit/cc427e47c033e802383157dfc327756b21a7131f))


### Bug Fixes

* **cli:** keep the API key out of project files and argv; accept --id on get and delete ([#929](https://github.com/limrun-inc/typescript-sdk/issues/929)) ([a8227c5](https://github.com/limrun-inc/typescript-sdk/commit/a8227c5e103502862d8a2c8349c113abe16c1b90))
* **cli:** stop at a snapshot restore that may still run ([e3b8015](https://github.com/limrun-inc/typescript-sdk/commit/e3b801560e940b38c58bdf91b654ddbf010db753))
* **cli:** warn only when the instance takes no snapshot requests ([c4c2c17](https://github.com/limrun-inc/typescript-sdk/commit/c4c2c172203d407b10855835fd79a6acf07fcc03))
* **windows:** name a gone instance in the snapshot 404 error ([aed8b5e](https://github.com/limrun-inc/typescript-sdk/commit/aed8b5e18fd61653bf804a0f5c07de00492687e5))
* **windows:** wait out a Windows restore, check the encryption key first, keep a created instance ([026c340](https://github.com/limrun-inc/typescript-sdk/commit/026c34023be3c1317c131ec9b98a09d3dfc2e379))


### Chores

* **cli:** release 0.78.5 with SDK 0.96.0 ([#945](https://github.com/limrun-inc/typescript-sdk/issues/945)) ([ba4338b](https://github.com/limrun-inc/typescript-sdk/commit/ba4338b62a8e91d81c1a3b1b85da486d0286318f))

## [0.96.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.95.0...v0.96.0) (2026-12-14)


### Features

* **cli:** --enable-identity-token gives a new instance identity tokens ([#939](https://github.com/limrun-inc/typescript-sdk/issues/939)) ([fef6ccb](https://github.com/limrun-inc/typescript-sdk/commit/fef6ccb921c051b2e93665876a86f5e322534d4e))
* **cli:** read secrets with a macOS instance's role inside the instance ([#868](https://github.com/limrun-inc/typescript-sdk/issues/868)) ([ce0b523](https://github.com/limrun-inc/typescript-sdk/commit/ce0b523090b81dffd11060b033207df7bd26a9e4))
* **windows:** an element's actions include the text actions ([3904cd4](https://github.com/limrun-inc/typescript-sdk/commit/3904cd4f82d176c10b83833b0101aaa290e1c04b))


### Bug Fixes

* **cli:** lim windows create accepts --permission ([#937](https://github.com/limrun-inc/typescript-sdk/issues/937)) ([6854b3e](https://github.com/limrun-inc/typescript-sdk/commit/6854b3e9dcf00fda541c88bddaa178c3bd6a8692))
* **sync:** warn when --ignore drops a file tracked in git ([#944](https://github.com/limrun-inc/typescript-sdk/issues/944)) ([99549d9](https://github.com/limrun-inc/typescript-sdk/commit/99549d902b267f6974e76159ec8eddb803840556))
* **ui:** keep the browser pointer visible over Windows streams, release 0.25.2 ([#935](https://github.com/limrun-inc/typescript-sdk/issues/935)) ([221559e](https://github.com/limrun-inc/typescript-sdk/commit/221559e9302170afacdecfe3836e67f404cc05ca))


### Chores

* **cli:** release 0.78.1 with SDK 0.95.0 ([#932](https://github.com/limrun-inc/typescript-sdk/issues/932)) ([e7ff865](https://github.com/limrun-inc/typescript-sdk/commit/e7ff86552ff386bbe5f5d84ccddedbf6f8f9b3ac))

## [0.95.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.94.0...v0.95.0) (2026-12-12)


### Features

* **cli:** list a macOS instance's iOS simulators and drive one with lim ios ([#925](https://github.com/limrun-inc/typescript-sdk/issues/925)) ([893d681](https://github.com/limrun-inc/typescript-sdk/commit/893d681e5f06c52627b61b9036b9efaf8e17cf3b))
* **ui:** paste the viewer's clipboard into macOS instances ([#924](https://github.com/limrun-inc/typescript-sdk/issues/924)) ([181e85f](https://github.com/limrun-inc/typescript-sdk/commit/181e85f50a525ca15d949f82aa5f5c60c1f3922d))


### Bug Fixes

* **cli:** build lim 0.78.0 on @limrun/api 0.94.0 ([2f5a04e](https://github.com/limrun-inc/typescript-sdk/commit/2f5a04e095afd77132f57c47da06bdc7e143e02d))
* setenv for variables every later sandbox command gets ([#931](https://github.com/limrun-inc/typescript-sdk/issues/931)) ([786e073](https://github.com/limrun-inc/typescript-sdk/commit/786e073f95a5fd660c6ac09afecf263771fcf156))


### Documentation

* **ui:** a booting guest simulator streams ([#930](https://github.com/limrun-inc/typescript-sdk/issues/930)) ([916f316](https://github.com/limrun-inc/typescript-sdk/commit/916f31601d930945cdc91fd1df86a9f2f55d33b0))

## [0.94.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.93.0...v0.94.0) (2026-12-11)


### Features

* **cli:** route lim macos commands through the session daemon ([#922](https://github.com/limrun-inc/typescript-sdk/issues/922)) ([e538a6f](https://github.com/limrun-inc/typescript-sdk/commit/e538a6f215c2ae723ba3ce2da6357e61401165ce))
* list and stream the iOS simulators booted inside a macOS instance ([#914](https://github.com/limrun-inc/typescript-sdk/issues/914)) ([0cda507](https://github.com/limrun-inc/typescript-sdk/commit/0cda5072bb8027180eebc2dfbc57c354769a8a94))
* **windows:** native UI Automation keys for Windows elements ([49f3b0d](https://github.com/limrun-inc/typescript-sdk/commit/49f3b0dcb567a8ee58a916566cbfe9f16348df5c))


### Bug Fixes

* **cli:** add lim windows ax ([97693ec](https://github.com/limrun-inc/typescript-sdk/commit/97693ecd7b62dad61670735d68f51f3f312e22f6))
* **cli:** native UI Automation keys for lim windows ax ([f4578de](https://github.com/limrun-inc/typescript-sdk/commit/f4578deccb143514e548394944fc87ac2886578a))
* **cli:** quote a key path with spaces in the printed ssh command and expand ~\ in --public-key ([ff14949](https://github.com/limrun-inc/typescript-sdk/commit/ff14949a443fd8ef6a07684c85a045b03aae3734))
* **cli:** quote Windows paths in examples and give each platform its own ax examples ([e9bcd2e](https://github.com/limrun-inc/typescript-sdk/commit/e9bcd2eab6974e87693b17243de68f4cc1532f48))
* **cli:** ssh, forward, sync and file commands for Windows; lim windows run streams ([2e183dd](https://github.com/limrun-inc/typescript-sdk/commit/2e183dd643c3fb20330ac950d671b14de1c5352c))


### Chores

* **cli:** release 0.77.0 with SDK 0.93.0 ([606e3c6](https://github.com/limrun-inc/typescript-sdk/commit/606e3c606134fce3de003a270b8e9a1f11ec706c))
* **cli:** release 0.78.0 ([#923](https://github.com/limrun-inc/typescript-sdk/issues/923)) ([87554c7](https://github.com/limrun-inc/typescript-sdk/commit/87554c73bb226b1e6fb7e288237ee8c93c319c79))


### Documentation

* **cli:** document the lim windows guest and ax commands ([197efea](https://github.com/limrun-inc/typescript-sdk/commit/197efeae0de5dcd1e7a8863e492950e2825b145b))

## [0.93.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.92.0...v0.93.0) (2026-12-11)


### Features

* **ui:** stream Android foldables on one track with their own frame ([#911](https://github.com/limrun-inc/typescript-sdk/issues/911)) ([f482050](https://github.com/limrun-inc/typescript-sdk/commit/f482050438f0035d1ef311c32c351ec8580aa564))
* **windows:** read and act on elements through UI Automation ([45dd03d](https://github.com/limrun-inc/typescript-sdk/commit/45dd03d87d9ef0357624cd43da9f76737e85875f))
* **windows:** run, files, folder sync, port forwarding and SSH in the Windows client ([4aced94](https://github.com/limrun-inc/typescript-sdk/commit/4aced94d6623cf9d17e9e06d496d1fab89216ba8))


### Bug Fixes

* **ai-sdk:** accept @limrun/api 0.92 ([#909](https://github.com/limrun-inc/typescript-sdk/issues/909)) ([0ba4c03](https://github.com/limrun-inc/typescript-sdk/commit/0ba4c032ec1f7fc91ac50b8317a8940160250f60))
* **cli:** add lim ios perf-stacks and perf-memory ([4a14c16](https://github.com/limrun-inc/typescript-sdk/commit/4a14c16fe81aef1b879c3f7e5156187c79aefe6d))
* **cli:** tell a deleted instance from an older runtime in perf-stacks and perf-memory ([78fb3e4](https://github.com/limrun-inc/typescript-sdk/commit/78fb3e42074aa17454968b1c924e00abd47c86fb))
* **ui:** keep the page's pointer over a macOS guest's screen, release 0.24.1 ([#915](https://github.com/limrun-inc/typescript-sdk/issues/915)) ([5672e4b](https://github.com/limrun-inc/typescript-sdk/commit/5672e4be2b45f9344af570639f34c99919726b89))


### Chores

* **cli:** release 0.76.0 with SDK 0.92.0 ([#908](https://github.com/limrun-inc/typescript-sdk/issues/908)) ([0be767e](https://github.com/limrun-inc/typescript-sdk/commit/0be767e6a94ee7723ffea6d8f8569d109dad9473))
* release @limrun/ui 0.24.0 ([#912](https://github.com/limrun-inc/typescript-sdk/issues/912)) ([9bcb4ee](https://github.com/limrun-inc/typescript-sdk/commit/9bcb4eee7aa1bdc71a85d4c013f06548b54a16c3))


### Documentation

* **windows:** an element's role description can be absent; values match as text ([bab0cbb](https://github.com/limrun-inc/typescript-sdk/commit/bab0cbb2a815c413e49987b0bbc4a7cece0a09f9))
* **windows:** say the guest refuses drive-relative and rooted paths ([5c5c022](https://github.com/limrun-inc/typescript-sdk/commit/5c5c0223d80e6c38813e4c985fd0a55984917a55))

## [0.92.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.91.0...v0.92.0) (2026-12-10)


### Features

* **ai-sdk:** let limrunTools give the model tools for chosen platforms only ([#854](https://github.com/limrun-inc/typescript-sdk/issues/854)) ([9d31032](https://github.com/limrun-inc/typescript-sdk/commit/9d31032cfc7fe1756c17a425989566faab11be56))
* **cli:** create Android 16 and 17 instances, and foldables on 14 to 17 ([#906](https://github.com/limrun-inc/typescript-sdk/issues/906)) ([3cce24d](https://github.com/limrun-inc/typescript-sdk/commit/3cce24df39be0441622fd0cd2f53ec24335ecdda))
* foldable Android model ([#895](https://github.com/limrun-inc/typescript-sdk/issues/895)) ([f0c0f8e](https://github.com/limrun-inc/typescript-sdk/commit/f0c0f8ebdb93057b98e10272aa3b50c9f2bc0efb))
* **ios:** sample an app's call stacks and report its memory ([7395487](https://github.com/limrun-inc/typescript-sdk/commit/73954877e8d57974936bf9c422c84bde2f2ecab3))


### Bug Fixes

* **ai-sdk:** accept only @limrun/api versions before 0.92.0 ([#859](https://github.com/limrun-inc/typescript-sdk/issues/859)) ([b51ebb9](https://github.com/limrun-inc/typescript-sdk/commit/b51ebb99d5113007de2d33a066a65bcd2d7ec5a0))
* **ai-sdk:** build against @limrun/api 0.91 and require 0.88.1 ([#903](https://github.com/limrun-inc/typescript-sdk/issues/903)) ([c8837fc](https://github.com/limrun-inc/typescript-sdk/commit/c8837fc13dc25b6cfa9eee6a7d87864318ce0ed2))
* **cli:** accept --os-version 17 for iPhone ([9500b0d](https://github.com/limrun-inc/typescript-sdk/commit/9500b0d36e9b39e82cbb653d8e4a6dc2a0f5d4fa))
* **cli:** describe iOS 17 as open to every organization ([2741b57](https://github.com/limrun-inc/typescript-sdk/commit/2741b57c700ab7eec7abc29713231f3ad165f54a))
* leave a Windows guest's size to the API, as for a Mac ([2ee4f69](https://github.com/limrun-inc/typescript-sdk/commit/2ee4f69b373dc671676c3d2405de46d5e5b8bb6d))


### Chores

* **cli:** release 0.75.0 with SDK 0.91.0 ([#901](https://github.com/limrun-inc/typescript-sdk/issues/901)) ([eb7bf8f](https://github.com/limrun-inc/typescript-sdk/commit/eb7bf8f17b850143135e38dad610c3e43b9df605))
* **cli:** release 0.75.1 ([1681752](https://github.com/limrun-inc/typescript-sdk/commit/16817525e01328310b2fe739af1aa6f6f0614cc5))


### Refactors

* **ai-sdk:** share the iOS and macOS app tools ([#851](https://github.com/limrun-inc/typescript-sdk/issues/851)) ([3ce0218](https://github.com/limrun-inc/typescript-sdk/commit/3ce02182b26336da0029d37a1b88340fdd32aa3e))

## [0.91.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.90.1...v0.91.0) (2026-12-09)


### Features

* Android battery estimate in `lim android perf --battery` and saved battery captures ([#882](https://github.com/limrun-inc/typescript-sdk/issues/882)) ([6e3e56f](https://github.com/limrun-inc/typescript-sdk/commit/6e3e56f78ff4404b35085c0cc135bd10e7f672ba))


### Bug Fixes

* **cli:** lim windows create, list, get, delete and guest commands; release 0.75.0 ([6fed1fd](https://github.com/limrun-inc/typescript-sdk/commit/6fed1fd7075717ef57bd6f257e783a0bcc228e6c))
* **cli:** offer lim windows create in one size, 4c15g ([d0ef972](https://github.com/limrun-inc/typescript-sdk/commit/d0ef972e9d6d54bdd219f626d2f14cf151c2629c))
* **cli:** offer lim windows create in the us and eu jurisdictions only ([e2175f5](https://github.com/limrun-inc/typescript-sdk/commit/e2175f566aa388107632f07d222841dfc65478c2))
* **cli:** quote lim windows run arguments and tighten scroll, install and terminate-app ([4afecdb](https://github.com/limrun-inc/typescript-sdk/commit/4afecdb6c69d8279988c8e3a70a5213c8302d09a))
* **cli:** refuse a split lim windows run command instead of quoting it ([df46c56](https://github.com/limrun-inc/typescript-sdk/commit/df46c56e01a03f24d14d80fdf17e20623c1e11ae))
* **cli:** refuse an empty word in a split lim windows run command ([20429a3](https://github.com/limrun-inc/typescript-sdk/commit/20429a368804acf266def87b6e760116591d4ce0))
* **windows:** offer Windows instances in one size, 4c15g ([01ac42e](https://github.com/limrun-inc/typescript-sdk/commit/01ac42e112f357784e90ed71630b07deb6b94a4e))


### Chores

* **cli:** release 0.74.1 with SDK 0.90.1 ([#897](https://github.com/limrun-inc/typescript-sdk/issues/897)) ([c2a0d4b](https://github.com/limrun-inc/typescript-sdk/commit/c2a0d4bc078560c03af491777e0a376983eca9ab))

## [0.90.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.90.0...v0.90.1) (2026-12-09)


### Features

* **cli:** add lim ios simctl --compat and lim ios xctest ([#838](https://github.com/limrun-inc/typescript-sdk/issues/838)) ([b806ef8](https://github.com/limrun-inc/typescript-sdk/commit/b806ef86060fe45ceacc88366b4773a67f99ea42))
* **cli:** give a new Xcode sandbox an iOS folder by default ([#878](https://github.com/limrun-inc/typescript-sdk/issues/878)) ([5c6e308](https://github.com/limrun-inc/typescript-sdk/commit/5c6e3081b1c6489b9619ac3bd0437dbe61883ba9))


### Chores

* release @limrun/ui 0.23.0 ([e5f2f4c](https://github.com/limrun-inc/typescript-sdk/commit/e5f2f4c3dd847b4233d245489ddc08a29a5393a8))
* release 0.90.1 ([#896](https://github.com/limrun-inc/typescript-sdk/issues/896)) ([3ca112b](https://github.com/limrun-inc/typescript-sdk/commit/3ca112bbb6dd8a29419225f3038aea887eabaf74))

## [0.90.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.89.0...v0.90.0) (2026-12-08)


### Features

* **windows:** Windows instances in the SDK and RemoteControl ([19d8ea3](https://github.com/limrun-inc/typescript-sdk/commit/19d8ea38a9318cecb8603b973e37e0757ad2e2e9))


### Chores

* **cli:** release 0.74.0 with SDK 0.89.0 ([#889](https://github.com/limrun-inc/typescript-sdk/issues/889)) ([01f3b3f](https://github.com/limrun-inc/typescript-sdk/commit/01f3b3fb79b9f78f2fe08d2b0d7fa5f955761ffe))


### Documentation

* add a cover image to the README ([#858](https://github.com/limrun-inc/typescript-sdk/issues/858)) ([cf2729f](https://github.com/limrun-inc/typescript-sdk/commit/cf2729fce86af9812a0097216ecd84bd63016464))

## [0.89.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.88.1...v0.89.0) (2026-12-07)


### Features

* performActions with raw touches on Android ([#885](https://github.com/limrun-inc/typescript-sdk/issues/885)) ([678fc03](https://github.com/limrun-inc/typescript-sdk/commit/678fc03c3b7f2a7106b0a380da774106c7fd1a4d))


### Chores

* **cli:** release 0.73.1 with SDK 0.88.1 ([#887](https://github.com/limrun-inc/typescript-sdk/issues/887)) ([5164b7a](https://github.com/limrun-inc/typescript-sdk/commit/5164b7abeda8a390aea3f3b30c1229e2239c5667))

## [0.88.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.88.0...v0.88.1) (2026-12-07)


### Features

* **cli:** lim run ios|macos [--id], with a macOS flow ([#801](https://github.com/limrun-inc/typescript-sdk/issues/801)) ([f7aaeae](https://github.com/limrun-inc/typescript-sdk/commit/f7aaeaed47fad26b005e1c7c2acfc82bd55e887b))
* **macos:** read and act on a Mac's element tree ([#879](https://github.com/limrun-inc/typescript-sdk/issues/879)) ([2339db1](https://github.com/limrun-inc/typescript-sdk/commit/2339db1890a3c04870bf656f254c7ec9f7dcb3e3))


### Chores

* **cli:** release 0.73.0 with SDK 0.88.0 ([431f5d9](https://github.com/limrun-inc/typescript-sdk/commit/431f5d9a845d3d4dade637e3d617c6ac2115b280))
* release 0.88.1 ([#886](https://github.com/limrun-inc/typescript-sdk/issues/886)) ([84b8e0d](https://github.com/limrun-inc/typescript-sdk/commit/84b8e0d859377d6ce39c124ed83ba35889e95deb))

## [0.88.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.87.0...v0.88.0) (2026-12-07)


### ⚠ BREAKING CHANGES

* macOS egress headers on the running instance, and header secrets ([#823](https://github.com/limrun-inc/typescript-sdk/issues/823))

### Features

* macOS egress headers on the running instance, and header secrets ([#823](https://github.com/limrun-inc/typescript-sdk/issues/823)) ([4058862](https://github.com/limrun-inc/typescript-sdk/commit/4058862a66b7e9fbfe7b4170e4794a9e7dc8b9d8))
* name a private tunnel on Xcode instances ([7be9e98](https://github.com/limrun-inc/typescript-sdk/commit/7be9e98345916636b4de54d8c742f7b322fcbaf6))


### Bug Fixes

* **cli:** note a missing adb instead of warning when create starts the ADB tunnel ([#874](https://github.com/limrun-inc/typescript-sdk/issues/874)) ([c8326ec](https://github.com/limrun-inc/typescript-sdk/commit/c8326ec82776e7fecdfbc0fbaeb23136c4d43518))
* **cli:** trim --tunnel on create and share the creation check ([2525231](https://github.com/limrun-inc/typescript-sdk/commit/2525231afa28e868ece6e306e0716841ec44e452))


### Chores

* **cli:** note the shared creation-flag check as a follow-up ([1d563b9](https://github.com/limrun-inc/typescript-sdk/commit/1d563b9512f21ef5ad738c9b036db44dd483b40c))
* **cli:** release 0.72.1 with SDK 0.87.0 ([#876](https://github.com/limrun-inc/typescript-sdk/issues/876)) ([d1f6e2e](https://github.com/limrun-inc/typescript-sdk/commit/d1f6e2eea40808a5aaff0e03fc570403d521239f))
* **deps:** keep Jest 29's glob 7 at the root ([fe034d1](https://github.com/limrun-inc/typescript-sdk/commit/fe034d1237fc08956786698cf209c566bdfd1996))
* **deps:** patch open security advisories in the lockfiles ([c18c332](https://github.com/limrun-inc/typescript-sdk/commit/c18c332fc00106b9db04c624b958bba0b1d7e391))

## [0.87.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.86.0...v0.87.0) (2026-12-05)


### Features

* **cli:** revoke App Store Connect API keys with revoke-api-key ([#873](https://github.com/limrun-inc/typescript-sdk/issues/873)) ([cfd73fd](https://github.com/limrun-inc/typescript-sdk/commit/cfd73fdf74d376f2e61612b6f1883714e0fa638e))
* **macos:** grant and revoke guest privacy permissions with setPermissions ([#869](https://github.com/limrun-inc/typescript-sdk/issues/869)) ([2d9a483](https://github.com/limrun-inc/typescript-sdk/commit/2d9a4836a32b21ffa173b592ec3a2e99ec8a9cda))


### Bug Fixes

* **cli:** reach the Apple session from agent shells; sign-in no longer creates keys ([#865](https://github.com/limrun-inc/typescript-sdk/issues/865)) ([61b20a4](https://github.com/limrun-inc/typescript-sdk/commit/61b20a43e7833a66491b7600da69bc6a34994139))


### Chores

* **cli:** release 0.72.0 with SDK 0.86.0 ([2584121](https://github.com/limrun-inc/typescript-sdk/commit/258412111298c6cf034dbe7ba27fffca106fb679))

## [0.86.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.85.0...v0.86.0) (2026-12-05)


### Features

* name a private tunnel on Gradle instances ([0f38252](https://github.com/limrun-inc/typescript-sdk/commit/0f3825255234db5b7b7fad5faa4b30c9bdd53f19))


### Bug Fixes

* **cli:** reuse the last Gradle sandbox when it names the same tunnel ([977b7c0](https://github.com/limrun-inc/typescript-sdk/commit/977b7c0270bae96116ae5f51a236fb3739a7f178))


### Chores

* **cli:** release 0.71.2 with SDK 0.85.0 ([#866](https://github.com/limrun-inc/typescript-sdk/issues/866)) ([d4b75e9](https://github.com/limrun-inc/typescript-sdk/commit/d4b75e9117bf1f7581857af67817ef56aa0bd365))

## [0.85.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.84.0...v0.85.0) (2026-12-04)


### Features

* **cli:** keep the Apple sign-in open for 15 minutes ([#861](https://github.com/limrun-inc/typescript-sdk/issues/861)) ([23bb918](https://github.com/limrun-inc/typescript-sdk/commit/23bb918899067eb596574e662bba3ed7947b9627))
* **macos:** answer the guest's password prompt with acceptAuthDialog ([#864](https://github.com/limrun-inc/typescript-sdk/issues/864)) ([81e2323](https://github.com/limrun-inc/typescript-sdk/commit/81e23234430cef6afdfddc9647fc9729ff70c3d5))

## [0.84.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.83.0...v0.84.0) (2026-12-04)


### Features

* **ai-sdk:** let the model create and drive devices with limrunTools ([#835](https://github.com/limrun-inc/typescript-sdk/issues/835)) ([33d0617](https://github.com/limrun-inc/typescript-sdk/commit/33d0617faabe004d58ad30b2323d016d6181d0a0))
* **macos:** exclude paths from a disk snapshot save ([#842](https://github.com/limrun-inc/typescript-sdk/issues/842)) ([1b7fd5d](https://github.com/limrun-inc/typescript-sdk/commit/1b7fd5dd6a000bf081edf760af0c480421d806b0))


### Chores

* **cli:** release 0.71.0 with SDK 0.83.0 ([#845](https://github.com/limrun-inc/typescript-sdk/issues/845)) ([131bf66](https://github.com/limrun-inc/typescript-sdk/commit/131bf66e95c8f63f17b8f82fe6d918701965b523))

## [0.83.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.82.0...v0.83.0) (2026-12-04)


### ⚠ BREAKING CHANGES

* **ai-sdk:** bind tools to one device client the caller owns ([#833](https://github.com/limrun-inc/typescript-sdk/issues/833))

### Features

* **ai-sdk:** add Limrun tools for the Vercel AI SDK ([#824](https://github.com/limrun-inc/typescript-sdk/issues/824)) ([3592b24](https://github.com/limrun-inc/typescript-sdk/commit/3592b24a499d1c87126083fabf334fc0383f9f02))
* **ai-sdk:** bind tools to one device client the caller owns ([#833](https://github.com/limrun-inc/typescript-sdk/issues/833)) ([ad8496e](https://github.com/limrun-inc/typescript-sdk/commit/ad8496e3fe02665b01b99c872e87d154cde39af8))
* **cli:** add lim agent-feedback for agents to report problems with Limrun tools ([#830](https://github.com/limrun-inc/typescript-sdk/issues/830)) ([2fa390f](https://github.com/limrun-inc/typescript-sdk/commit/2fa390f8ccf37beeada56f178a8c7b66b8b768b0))
* **cli:** save Android app performance with lim android create --perf ([#804](https://github.com/limrun-inc/typescript-sdk/issues/804)) ([332bee2](https://github.com/limrun-inc/typescript-sdk/commit/332bee2b78af8823a3268c0fafc119b5d507af5e))
* **cli:** show Gradle snapshot download progress ([#820](https://github.com/limrun-inc/typescript-sdk/issues/820)) ([0f3f0f1](https://github.com/limrun-inc/typescript-sdk/commit/0f3f0f175b102850e5f4aadac453dd99f36850b7))
* follow snapshot restores over the instance's event stream ([#819](https://github.com/limrun-inc/typescript-sdk/issues/819)) ([db6090a](https://github.com/limrun-inc/typescript-sdk/commit/db6090a827c259b422173d3b5df49feca765f843))
* **ui:** send typed characters as text so non-US layouts type correctly ([#809](https://github.com/limrun-inc/typescript-sdk/issues/809)) ([9cb9886](https://github.com/limrun-inc/typescript-sdk/commit/9cb98865846128ecb2a6799e84f52eb7cbe8065b))


### Bug Fixes

* **ai-sdk:** keep signed URLs out of install-app output and allow require() ([#831](https://github.com/limrun-inc/typescript-sdk/issues/831)) ([0d3f525](https://github.com/limrun-inc/typescript-sdk/commit/0d3f5256b81920e8aa7afc6cf335f6e87d08fb5b))
* **cli:** describe --result-bundle as downloading the bundle only ([3e55a19](https://github.com/limrun-inc/typescript-sdk/commit/3e55a19a42a646742187d6ce06f7d3ff4633d38d))


### Chores

* **cli:** release 0.69.0 with SDK 0.82.0 ([#813](https://github.com/limrun-inc/typescript-sdk/issues/813)) ([0281005](https://github.com/limrun-inc/typescript-sdk/commit/028100565ca8a9d6bca9f0ca572f08216d3aa57b))
* **cli:** release 0.70.0 with SDK 0.82.0 ([#832](https://github.com/limrun-inc/typescript-sdk/issues/832)) ([59664b8](https://github.com/limrun-inc/typescript-sdk/commit/59664b830a8ee4e4e7426be1fcd1c04444813d51))
* release @limrun/ui 0.22.8 ([#818](https://github.com/limrun-inc/typescript-sdk/issues/818)) ([0bb8eb1](https://github.com/limrun-inc/typescript-sdk/commit/0bb8eb1fcece3f9ebcac6a527d16a5a801012abc))
* remove leftover Stainless references ([#829](https://github.com/limrun-inc/typescript-sdk/issues/829)) ([f49e34c](https://github.com/limrun-inc/typescript-sdk/commit/f49e34c6e7e592685506c249e01ffd9530cff1a0))

## [0.82.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.81.0...v0.82.0) (2026-12-02)


### Features

* **android:** save app performance samples as performance captures ([#803](https://github.com/limrun-inc/typescript-sdk/issues/803)) ([4fe6b46](https://github.com/limrun-inc/typescript-sdk/commit/4fe6b4638f4701c394969e092684da98ea2fbb22))
* **assets:** accept the macos platform ([#795](https://github.com/limrun-inc/typescript-sdk/issues/795)) ([e999769](https://github.com/limrun-inc/typescript-sdk/commit/e99976991fc9dfb2299a87fa0c222e318f14307c))
* **cli:** add lim macos set-instance ([#808](https://github.com/limrun-inc/typescript-sdk/issues/808)) ([202d576](https://github.com/limrun-inc/typescript-sdk/commit/202d57637677c0f163b879ec25bfe7cffc48a26b))
* **cli:** open macOS instances in the browser on create ([#799](https://github.com/limrun-inc/typescript-sdk/issues/799)) ([428bfb0](https://github.com/limrun-inc/typescript-sdk/commit/428bfb09e8f97962e2d8ae9bcec22b231bbc6dfa))
* egressHeaders on macOS instances and lim macos create ([#810](https://github.com/limrun-inc/typescript-sdk/issues/810)) ([e668937](https://github.com/limrun-inc/typescript-sdk/commit/e668937f95e2555f398a8eb3355076b47210258e))


### Bug Fixes

* **cli:** honor --adb-path in android connect and create ([199c182](https://github.com/limrun-inc/typescript-sdk/commit/199c1827c50217bf12c39735a04b728be7856a13))
* **cli:** honor --adb-path in android connect and create ([4ae2056](https://github.com/limrun-inc/typescript-sdk/commit/4ae2056b918495526f2fee1cb871b70294437161))


### Chores

* **cli:** release 0.67.0 with SDK 0.81.0 ([#796](https://github.com/limrun-inc/typescript-sdk/issues/796)) ([3a52fc3](https://github.com/limrun-inc/typescript-sdk/commit/3a52fc36720577fc01951d87274826d5f1ecd527))
* **cli:** release 0.68.0 with SDK 0.81.0 ([df8ba18](https://github.com/limrun-inc/typescript-sdk/commit/df8ba18aee195bd7200a9404fc169729d5b2845f))
* **cli:** release 0.68.0 with SDK 0.81.0 ([584766a](https://github.com/limrun-inc/typescript-sdk/commit/584766a3221ca350e3420031312c72607adf410e))

## [0.81.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.80.1...v0.81.0) (2026-11-30)


### ⚠ BREAKING CHANGES

* **ios:** lim ios create --xcode --snapshot-key used to set the Xcode sandbox's disk snapshot; use --xcode-snapshot-key for that now.

### Features

* **cli:** show Android app performance with lim android perf ([#789](https://github.com/limrun-inc/typescript-sdk/issues/789)) ([ec7732d](https://github.com/limrun-inc/typescript-sdk/commit/ec7732ded9e462f2f151448f1a86b4713c57c65e))
* encrypt Gradle disk snapshots with a key the caller holds ([#790](https://github.com/limrun-inc/typescript-sdk/issues/790)) ([dbc9072](https://github.com/limrun-inc/typescript-sdk/commit/dbc9072a2e6343fcf4ad72893a9641c91670b27c))
* **ios:** lim ios create --snapshot-key restores and saves the simulator ([#794](https://github.com/limrun-inc/typescript-sdk/issues/794)) ([272b8fe](https://github.com/limrun-inc/typescript-sdk/commit/272b8fede94915433852b919c3d5058bc214d18b))


### Chores

* **cli:** release 0.66.1 with SDK 0.80.1 ([#792](https://github.com/limrun-inc/typescript-sdk/issues/792)) ([4127c32](https://github.com/limrun-inc/typescript-sdk/commit/4127c32ee35ad9640391e2d57ff7095a6468273d))

## [0.80.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.80.0...v0.80.1) (2026-11-30)


### Features

* **android:** stream app performance samples ([#788](https://github.com/limrun-inc/typescript-sdk/issues/788)) ([bba095d](https://github.com/limrun-inc/typescript-sdk/commit/bba095de0c6418d25b9052160d3a479fe4543380))
* **macos:** install Mac apps on a running instance ([#787](https://github.com/limrun-inc/typescript-sdk/issues/787)) ([49d5002](https://github.com/limrun-inc/typescript-sdk/commit/49d5002c95889584aab59a0a16bfe5f17c5ac481))


### Bug Fixes

* **assets:** type the SDK a build targets, and release @limrun/api 0.80.1 ([#791](https://github.com/limrun-inc/typescript-sdk/issues/791)) ([6661bdb](https://github.com/limrun-inc/typescript-sdk/commit/6661bdb92ad6ec9fcfca3c96cb2f7532b4a4c1bc))


### Chores

* **cli:** release 0.66.0 with SDK 0.80.0 ([#785](https://github.com/limrun-inc/typescript-sdk/issues/785)) ([9a22b97](https://github.com/limrun-inc/typescript-sdk/commit/9a22b97f3b381c0e2d53c0838ea2ec4b43614a85))

## [0.80.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.79.6...v0.80.0) (2026-11-30)


### Features

* **cli:** submit feedback and support requests from the terminal ([#704](https://github.com/limrun-inc/typescript-sdk/issues/704)) ([ff615d8](https://github.com/limrun-inc/typescript-sdk/commit/ff615d8af7e1f22ee93aa8db940dc38936e9c225))
* install named assets from SDK clients and CLI ([#667](https://github.com/limrun-inc/typescript-sdk/issues/667)) ([0338e0c](https://github.com/limrun-inc/typescript-sdk/commit/0338e0c5b37803295e4dc0d614703ba092fa2a8a))
* **macos:** list a macOS instance's apps from the SDK and CLI ([#783](https://github.com/limrun-inc/typescript-sdk/issues/783)) ([6606cc2](https://github.com/limrun-inc/typescript-sdk/commit/6606cc20bc812b9243fe8b7a482c8f64c2eced7c))
* **macos:** sync folders and push, pull, list and delete guest files ([#784](https://github.com/limrun-inc/typescript-sdk/issues/784)) ([85a2198](https://github.com/limrun-inc/typescript-sdk/commit/85a21987e7a16f2fa0e78c62046e5361943e3e43))
* mint and revoke access tokens at the Limrun token service ([#683](https://github.com/limrun-inc/typescript-sdk/issues/683)) ([3f5c4c9](https://github.com/limrun-inc/typescript-sdk/commit/3f5c4c90c57acd35cea3096e0c8cd1dd1029afe1))
* **xcode:** hot reload Mac apps on an attached macOS instance ([#780](https://github.com/limrun-inc/typescript-sdk/issues/780)) ([e63285f](https://github.com/limrun-inc/typescript-sdk/commit/e63285fa8d37089e0359437cf2e86f0548581d67))


### Bug Fixes

* **cli:** type the feedback error body so the CLI builds ([#781](https://github.com/limrun-inc/typescript-sdk/issues/781)) ([d467cce](https://github.com/limrun-inc/typescript-sdk/commit/d467cced622dcd2a08fa6860b9f7e49165c8c2e1))
* exchange Limrun workload identities at the region's token service ([#779](https://github.com/limrun-inc/typescript-sdk/issues/779)) ([3b2c0f1](https://github.com/limrun-inc/typescript-sdk/commit/3b2c0f1c117fb5dde46c72e2f622a6c6b215eea2))


### Chores

* **cli:** release 0.65.5 with SDK 0.79.6 ([#777](https://github.com/limrun-inc/typescript-sdk/issues/777)) ([63858a3](https://github.com/limrun-inc/typescript-sdk/commit/63858a32dff190de24a7845f4c513cb6cd0e16c9))

## [0.79.6](https://github.com/limrun-inc/typescript-sdk/compare/v0.79.5...v0.79.6) (2026-11-28)


### Features

* record the speaker on iOS and macOS ([#774](https://github.com/limrun-inc/typescript-sdk/issues/774)) ([3781d28](https://github.com/limrun-inc/typescript-sdk/commit/3781d280e18c68c89455a7563a289e43b89a81dc))
* **ui:** play iOS simulator speaker audio on request ([#693](https://github.com/limrun-inc/typescript-sdk/issues/693)) ([0bdbfa4](https://github.com/limrun-inc/typescript-sdk/commit/0bdbfa469a381c52707d61e207d0d114c1e9fce0))
* **ui:** play speaker audio on every platform ([#772](https://github.com/limrun-inc/typescript-sdk/issues/772)) ([328aa4c](https://github.com/limrun-inc/typescript-sdk/commit/328aa4c317d1249dbbb9be16219ee5a68998b26d))


### Chores

* **cli:** release 0.65.4 with SDK 0.79.5 ([#770](https://github.com/limrun-inc/typescript-sdk/issues/770)) ([51acf69](https://github.com/limrun-inc/typescript-sdk/commit/51acf692e8f1bfba37e9dbffa3df8ebb740204aa))
* release @limrun/api 0.79.6 and @limrun/ui 0.22.7 ([#776](https://github.com/limrun-inc/typescript-sdk/issues/776)) ([a0de613](https://github.com/limrun-inc/typescript-sdk/commit/a0de61328cddf71b4de3601b08839e18d5301adf))

## [0.79.5](https://github.com/limrun-inc/typescript-sdk/compare/v0.79.4...v0.79.5) (2026-11-28)


### Features

* **xcode:** hot reload Swift edits into the running simulator app ([#769](https://github.com/limrun-inc/typescript-sdk/issues/769)) ([6b73686](https://github.com/limrun-inc/typescript-sdk/commit/6b73686fde060c193d8766223d97a1e77704b397))


### Chores

* **cli:** release 0.65.3 with SDK 0.79.4 ([#767](https://github.com/limrun-inc/typescript-sdk/issues/767)) ([625c2fa](https://github.com/limrun-inc/typescript-sdk/commit/625c2fa5b709c10ccaeaf6892bddfdade181caec))

## [0.79.4](https://github.com/limrun-inc/typescript-sdk/compare/v0.79.3...v0.79.4) (2026-11-27)


### Features

* **ui:** frame a 2D macOS stream in the MacBook's lid alone ([#765](https://github.com/limrun-inc/typescript-sdk/issues/765)) ([5835980](https://github.com/limrun-inc/typescript-sdk/commit/583598021e17f59edeba5c27a654d66472d0a108))
* **ui:** frame a macOS stream in the MacBook's lid alone ([#762](https://github.com/limrun-inc/typescript-sdk/issues/762)) ([7fd1d15](https://github.com/limrun-inc/typescript-sdk/commit/7fd1d15ba86f5bdfdc0aba7eceaeaa2298346993))
* **xcode:** attach a macOS instance and build Mac apps ([#766](https://github.com/limrun-inc/typescript-sdk/issues/766)) ([0a5b703](https://github.com/limrun-inc/typescript-sdk/commit/0a5b703feeaf7ebdc87391dca10515a0ae53f54c))


### Chores

* **cli:** release 0.65.2 with SDK 0.79.3 ([#763](https://github.com/limrun-inc/typescript-sdk/issues/763)) ([3a7fefe](https://github.com/limrun-inc/typescript-sdk/commit/3a7fefe748df4d741f5160621b2cdef25929656c))

## [0.79.3](https://github.com/limrun-inc/typescript-sdk/compare/v0.79.2...v0.79.3) (2026-11-27)


### Features

* **ui:** start a macOS stream at the top of the MacBook's screen, under the notch ([#758](https://github.com/limrun-inc/typescript-sdk/issues/758)) ([b24894d](https://github.com/limrun-inc/typescript-sdk/commit/b24894de965c2d6249325f5b7a2afd852c860b67))


### Bug Fixes

* **cli:** run on Node.js 20.9 by parsing .env files without Node 20.12 APIs ([#759](https://github.com/limrun-inc/typescript-sdk/issues/759)) ([dd45508](https://github.com/limrun-inc/typescript-sdk/commit/dd45508a018b5a64ac648074818f545f6d8ae514))
* **ui:** load the 3D MacBook under a content security policy without WebAssembly ([#757](https://github.com/limrun-inc/typescript-sdk/issues/757)) ([678aede](https://github.com/limrun-inc/typescript-sdk/commit/678aede5a413f32c92ed5a3db21839271aa2c29e))


### Chores

* **cli:** release 0.65.1 with SDK 0.79.2 ([#752](https://github.com/limrun-inc/typescript-sdk/issues/752)) ([a66df28](https://github.com/limrun-inc/typescript-sdk/commit/a66df284c17a5020b6903851486659f1a4d6b73b))
* release 0.79.3 ([#761](https://github.com/limrun-inc/typescript-sdk/issues/761)) ([6ba96fc](https://github.com/limrun-inc/typescript-sdk/commit/6ba96fc873679b7433d738318bd7e3a76502faed))

## [0.79.2](https://github.com/limrun-inc/typescript-sdk/compare/v0.79.1...v0.79.2) (2026-11-26)


### Bug Fixes

* let browsers import the SDK without Node's net module ([#755](https://github.com/limrun-inc/typescript-sdk/issues/755)) ([d99e582](https://github.com/limrun-inc/typescript-sdk/commit/d99e582771b87555504e1f022865f9c40d20c933))


### Documentation

* **cli:** say --reuse-if-exists matches the exact label set ([#753](https://github.com/limrun-inc/typescript-sdk/issues/753)) ([ac50a1f](https://github.com/limrun-inc/typescript-sdk/commit/ac50a1f0fca0eb1d20d099db0fc55361c8f3fe62))

## [0.79.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.79.0...v0.79.1) (2026-11-26)


### Features

* **macos:** send macOS commands over the signaling WebSocket ([#740](https://github.com/limrun-inc/typescript-sdk/issues/740)) ([50be035](https://github.com/limrun-inc/typescript-sdk/commit/50be03589bdf26aa13a55ba01fa0f2864ef76026))


### Chores

* **cli:** release 0.65.0 with SDK 0.79.0 ([e4478e2](https://github.com/limrun-inc/typescript-sdk/commit/e4478e28462153867b0fb2aaec1569b1f5df9628))
* release 0.79.1 ([11818d9](https://github.com/limrun-inc/typescript-sdk/commit/11818d9b86308c9fd16778614cd234684ee34b60))
* release 0.79.1 ([fe41110](https://github.com/limrun-inc/typescript-sdk/commit/fe41110c406868efe1640915f53d28b8a04ace5b))

## [0.79.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.78.1...v0.79.0) (2026-11-26)


### Features

* **cli:** --tunnel-header on ios, android and macos create ([8586708](https://github.com/limrun-inc/typescript-sdk/commit/85867085ad1bce3e5c72e4dddd6fd7706bd83634))
* send per-instance headers through tunnels ([2285b49](https://github.com/limrun-inc/typescript-sdk/commit/2285b49c6a581d6d82e1b31ea764b82f983d31ec))


### Chores

* **cli:** release 0.64.0 with SDK 0.78.1 ([184c345](https://github.com/limrun-inc/typescript-sdk/commit/184c3452c8e310122ff05882d8586fedbe18f9d5))

## [0.78.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.78.0...v0.78.1) (2026-11-26)


### Bug Fixes

* **xcode:** sync a project into the same folder from every worktree ([#741](https://github.com/limrun-inc/typescript-sdk/issues/741)) ([ff45f21](https://github.com/limrun-inc/typescript-sdk/commit/ff45f21f4c4406760bea7303fccdfa3aa55aebde))


### Chores

* **cli:** release 0.64.0 with SDK 0.78.0 ([89bd9ca](https://github.com/limrun-inc/typescript-sdk/commit/89bd9ca1746789cd1fab31828f83af88f73a5038))

## [0.78.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.77.3...v0.78.0) (2026-11-26)


### Features

* **cli:** lim macos guest commands on the macOS guest client ([#737](https://github.com/limrun-inc/typescript-sdk/issues/737)) ([41892c9](https://github.com/limrun-inc/typescript-sdk/commit/41892c983311668ec7c7bbd70f4cdf7fda25d613))
* **ios:** element tree source, idle wait, focused element and command error codes ([5a58c09](https://github.com/limrun-inc/typescript-sdk/commit/5a58c09478aea25473f27037b027914c96823075))
* **ui:** frame macOS guests in a MacBook Pro ([#733](https://github.com/limrun-inc/typescript-sdk/issues/733)) ([c9c4cd1](https://github.com/limrun-inc/typescript-sdk/commit/c9c4cd1820e679ab5402f480042f5c7af7078151))


### Refactors

* **ui:** one 3D stage for the iPhone Duo and the MacBook ([#739](https://github.com/limrun-inc/typescript-sdk/issues/739)) ([13e9b6f](https://github.com/limrun-inc/typescript-sdk/commit/13e9b6fb1dedc728b6377802e1017b395f0535a9))

## [0.77.3](https://github.com/limrun-inc/typescript-sdk/compare/v0.77.2...v0.77.3) (2026-11-24)


### Features

* macOS guest client and disk snapshots ([#725](https://github.com/limrun-inc/typescript-sdk/issues/725)) ([2a5dff6](https://github.com/limrun-inc/typescript-sdk/commit/2a5dff6134e596548f6502b957dec51fd0c67042))

## [0.77.2](https://github.com/limrun-inc/typescript-sdk/compare/v0.77.1...v0.77.2) (2026-11-24)


### Features

* authenticate with workload identity federation from a token file, a JWT, or a proxy-injected token ([#686](https://github.com/limrun-inc/typescript-sdk/issues/686)) ([f3d5d75](https://github.com/limrun-inc/typescript-sdk/commit/f3d5d757b4bea85f962799be545e47f0b8f02047))
* **cli:** lim macos create, list, get and delete; release 0.62.0 ([#722](https://github.com/limrun-inc/typescript-sdk/issues/722)) ([5b55e14](https://github.com/limrun-inc/typescript-sdk/commit/5b55e144c4ad19a07b43ae9c46290f52791621f8))
* copy support ticket replies to CC addresses with ccEmails and supportTickets.setCC ([#730](https://github.com/limrun-inc/typescript-sdk/issues/730)) ([e953ff1](https://github.com/limrun-inc/typescript-sdk/commit/e953ff12a73f62e80716920b3db3a3c4c0c2a8fe))


### Bug Fixes

* **cli:** accept iOS 18 for --os-version ([9c0b869](https://github.com/limrun-inc/typescript-sdk/commit/9c0b8697598a852ba16d2578109b922a18ca998a))


### Chores

* **cli:** release 0.62.1 ([c708d0c](https://github.com/limrun-inc/typescript-sdk/commit/c708d0cb9bcc7e34d9db29e806b6b15ca892e633))
* update the Appium iOS example for driver 12.22.8 ([#724](https://github.com/limrun-inc/typescript-sdk/issues/724)) ([4fbac0b](https://github.com/limrun-inc/typescript-sdk/commit/4fbac0ba0c3a7c38ee0b532816dcf313db14c67b))

## [0.77.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.77.0...v0.77.1) (2026-11-23)


### Features

* macOS instances in the SDK and RemoteControl ([#713](https://github.com/limrun-inc/typescript-sdk/issues/713)) ([609aa19](https://github.com/limrun-inc/typescript-sdk/commit/609aa19a10eedf8d81313ca10736fc03c2479a9a))


### Chores

* **cli:** release 0.61.0 with SDK 0.77.0 ([#719](https://github.com/limrun-inc/typescript-sdk/issues/719)) ([82bbd6d](https://github.com/limrun-inc/typescript-sdk/commit/82bbd6d7d5a9357703571b38636c224170b78726))


### Documentation

* show macOS instances in the README ([#721](https://github.com/limrun-inc/typescript-sdk/issues/721)) ([502da7b](https://github.com/limrun-inc/typescript-sdk/commit/502da7bd2da7ac36f4e139b4fcdcd1ddd9a994c0))

## [0.77.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.76.0...v0.77.0) (2026-11-23)


### Features

* **ios:** drive a remote simulator with Argent through lim ios argent ([#715](https://github.com/limrun-inc/typescript-sdk/issues/715)) ([086b238](https://github.com/limrun-inc/typescript-sdk/commit/086b238fdafa906713025f122a079f825567c07a))


### Chores

* **cli:** release 0.60.0 with SDK 0.76.0 ([#717](https://github.com/limrun-inc/typescript-sdk/issues/717)) ([82963f3](https://github.com/limrun-inc/typescript-sdk/commit/82963f3eec7d15aa8740260d6e7ba1e31aad2e4f))

## [0.76.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.75.0...v0.76.0) (2026-11-23)


### Features

* **ios:** permissions, service restarts, keychain reset, raw HID usages and all orientations in the SDK and CLI ([#714](https://github.com/limrun-inc/typescript-sdk/issues/714)) ([82e62c5](https://github.com/limrun-inc/typescript-sdk/commit/82e62c5949bbc92ae035395dd12ec5040d9d7502))
* **ios:** support large App Store screenshot models in the SDK and CLI ([#716](https://github.com/limrun-inc/typescript-sdk/issues/716)) ([bb35eae](https://github.com/limrun-inc/typescript-sdk/commit/bb35eae6011bb0af51b6e5189cbd000702287e9b))


### Bug Fixes

* **cli:** never replace an instance named by ID ([#703](https://github.com/limrun-inc/typescript-sdk/issues/703)) ([accf76c](https://github.com/limrun-inc/typescript-sdk/commit/accf76ccd4b54373d29794cf2ba9de85a221a0ad))


### Chores

* **cli:** release 0.59.0 with SDK 0.75.0 ([#711](https://github.com/limrun-inc/typescript-sdk/issues/711)) ([45770a5](https://github.com/limrun-inc/typescript-sdk/commit/45770a5f1a043d0828b2212f75354f343e3934bd))

## [0.75.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.74.0...v0.75.0) (2026-11-23)


### Features

* Gradle disk snapshots in the SDK and CLI ([#701](https://github.com/limrun-inc/typescript-sdk/issues/701)) ([f34ef9b](https://github.com/limrun-inc/typescript-sdk/commit/f34ef9bd4050e022c35f3042faf418018425d799))

## [0.74.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.73.4...v0.74.0) (2026-11-22)


### Features

* **ui:** frame the iPhone SE and iPhone 17e simulators ([796c78a](https://github.com/limrun-inc/typescript-sdk/commit/796c78afa564d56d7e158065993f47a06f3e85e7))
* **ui:** slim the iPhone SE frame's side bezels to 18 points ([9b2b7f0](https://github.com/limrun-inc/typescript-sdk/commit/9b2b7f0e2c2799e13bb1ef98d9f7105e4f21c083))


### Bug Fixes

* **ios:** forget a simctl execution before reporting its exit ([#708](https://github.com/limrun-inc/typescript-sdk/issues/708)) ([b50a244](https://github.com/limrun-inc/typescript-sdk/commit/b50a244ce887a555eba43fec836e60475a7df5cb))
* **ui:** draw the iPhone SE and iPhone 17e frames ourselves ([d7b52da](https://github.com/limrun-inc/typescript-sdk/commit/d7b52da114ea16f3e557aef91c61cc6fa23b593b))
* **ui:** keep the live stream when only the frame model changes ([d3ede18](https://github.com/limrun-inc/typescript-sdk/commit/d3ede186ae6216b0ca98766a7f924d5dd8789b54))
* **ui:** let drags released over the home button lift their finger ([a30a7af](https://github.com/limrun-inc/typescript-sdk/commit/a30a7affba913c4702e0cdfce5e012bc9649be7a))
* **ui:** press home from the iPhone SE frame's home button ([5310512](https://github.com/limrun-inc/typescript-sdk/commit/53105129c5c9d714b3422d3da05915368071dc92))
* **ui:** press home on a tap of the iPhone SE home button ([602bf75](https://github.com/limrun-inc/typescript-sdk/commit/602bf75d63dc35962f06908cbe055f32633b11cd))


### Chores

* **cli:** release 0.58.1 with SDK 0.73.4 ([84f4c21](https://github.com/limrun-inc/typescript-sdk/commit/84f4c21e98d1dc12c6d0578cc79ebbcceee90651))

## [0.73.4](https://github.com/limrun-inc/typescript-sdk/compare/v0.73.3...v0.73.4) (2026-11-20)


### Features

* offer iPhone SE and iPhone 17e simulator models ([198849e](https://github.com/limrun-inc/typescript-sdk/commit/198849ef752984cebe544c0a81b376dc14b66944))


### Chores

* **cli:** release 0.57.4 with SDK 0.73.3 ([#691](https://github.com/limrun-inc/typescript-sdk/issues/691)) ([eb87e85](https://github.com/limrun-inc/typescript-sdk/commit/eb87e8571f98674f22567a98b9c861b37bd501cf))

## [0.73.3](https://github.com/limrun-inc/typescript-sdk/compare/v0.73.2...v0.73.3) (2026-11-18)


### Features

* **cli:** compress remote cache transfers on the build plane ([#682](https://github.com/limrun-inc/typescript-sdk/issues/682)) ([9a9ba3f](https://github.com/limrun-inc/typescript-sdk/commit/9a9ba3f35e2a0fc7d2b40def7464bab66fa78125))
* derive the target HTTP port URL from the instance API URL in the SDK ([#688](https://github.com/limrun-inc/typescript-sdk/issues/688)) ([01a539d](https://github.com/limrun-inc/typescript-sdk/commit/01a539d1f65506768da10c0479846dfe96f4ae9d))


### Bug Fixes

* **analytics:** add exact credit and lifetime fields to analytics types ([#684](https://github.com/limrun-inc/typescript-sdk/issues/684)) ([4e3d9ba](https://github.com/limrun-inc/typescript-sdk/commit/4e3d9bae39c3e94f6f6550fc93052fd5c367f4a1))
* **cli:** disable swiftc's plugin sandbox on the build plane ([#679](https://github.com/limrun-inc/typescript-sdk/issues/679)) ([1026252](https://github.com/limrun-inc/typescript-sdk/commit/1026252994a1696e61eb451b168ee55ae45682b0))
* **ui:** keep the stream playing when the token changes ([#685](https://github.com/limrun-inc/typescript-sdk/issues/685)) ([1d3df95](https://github.com/limrun-inc/typescript-sdk/commit/1d3df95b910f341989616e8182f10f7a3f04c714))


### Chores

* **cli:** release 0.57.2 with SDK 0.73.2 ([#680](https://github.com/limrun-inc/typescript-sdk/issues/680)) ([7c42bbe](https://github.com/limrun-inc/typescript-sdk/commit/7c42bbe7ddfb86ef37e3c638bb6ef758604147a0))

## [0.73.2](https://github.com/limrun-inc/typescript-sdk/compare/v0.73.1...v0.73.2) (2026-11-14)


### Features

* **ios:** expose running app PIDs in list-apps ([#678](https://github.com/limrun-inc/typescript-sdk/issues/678)) ([37b036d](https://github.com/limrun-inc/typescript-sdk/commit/37b036d1f39ffa0ff154236d4e9314daa5ee75d2))


### Bug Fixes

* **ui:** fit Android tablet video inside its frame ([#676](https://github.com/limrun-inc/typescript-sdk/issues/676)) ([43b7944](https://github.com/limrun-inc/typescript-sdk/commit/43b7944c602a548aea63e3437b416ec450c9c74b))


### Chores

* **cli:** release 0.57.1 with SDK 0.73.1 ([56958e9](https://github.com/limrun-inc/typescript-sdk/commit/56958e9a1e991a7854a414ff664efdfece245f6d))

## [0.73.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.73.0...v0.73.1) (2026-11-13)


### Features

* **cli:** add ios lldb ([3f9e892](https://github.com/limrun-inc/typescript-sdk/commit/3f9e892922041a52b0416b1d99a561ea54b3b7f5))
* **cli:** give a live ios lldb session a prompt ([e60b1e2](https://github.com/limrun-inc/typescript-sdk/commit/e60b1e248f5289d99166ad61ce557349765c0e16))
* **cli:** load the symbols of an Xcode build in ios lldb ([e629b92](https://github.com/limrun-inc/typescript-sdk/commit/e629b92ad1912e2a8f0bc38da5ed57647b419d46))
* **xcode:** upload a simulator build's debug symbols to the simulator ([31a9727](https://github.com/limrun-inc/typescript-sdk/commit/31a9727900b68c8d0f3e44a5337f26e779413c6d))


### Bug Fixes

* **cli:** leave a live ios lldb session on a second Ctrl-C ([65aa1e0](https://github.com/limrun-inc/typescript-sdk/commit/65aa1e09888713de2466eb900b3dbfa4582be0e1))
* **cli:** let quit end a live ios lldb session ([4a58100](https://github.com/limrun-inc/typescript-sdk/commit/4a581006f37e6419d581884866f62674bd5d7b77))
* **cli:** tighten ios lldb input handling and echo filtering ([02a15a2](https://github.com/limrun-inc/typescript-sdk/commit/02a15a28ac4db602d5251a92b3e2d086a9fbc05d))
* **xcode:** tell an instance without debug symbol support from a missing one ([974316e](https://github.com/limrun-inc/typescript-sdk/commit/974316e4488f04af5d575dc1142e4eee9406685b))


### Chores

* **cli:** release 0.57.0 with SDK 0.73.0 ([6897842](https://github.com/limrun-inc/typescript-sdk/commit/6897842f5d1303020128afcb4f1165252796ba72))


### Documentation

* **cli:** state the limits of ios lldb ([1b01b2f](https://github.com/limrun-inc/typescript-sdk/commit/1b01b2f9b14f731fb68e4a4e31c9be8a036119d1))

## [0.73.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.72.0...v0.73.0) (2026-11-12)


### Features

* **ios:** run LLDB sessions inside the simulator ([721bd62](https://github.com/limrun-inc/typescript-sdk/commit/721bd623f3226a9299fbee25d5fb4db9e19d06df))


### Bug Fixes

* **ios:** hold LLDB input until the session has started ([6d41107](https://github.com/limrun-inc/typescript-sdk/commit/6d41107809a0a0a11ee99f2dffa0b9eec955c0af))
* **ios:** ignore a stop for an LLDB session that already ended ([ade5370](https://github.com/limrun-inc/typescript-sdk/commit/ade5370a571d619ecc4d31916a87e29ca20b365f))
* **ios:** number LLDB input so the instance applies it in order ([6380985](https://github.com/limrun-inc/typescript-sdk/commit/63809858ff8f641db6ace387bbdece41f02c10f9))
* **ios:** report the exit of an LLDB session that was stopped ([dc89e72](https://github.com/limrun-inc/typescript-sdk/commit/dc89e72f0fbed2ba62a824a5002aae335fb8dff2))


### Chores

* **cli:** release 0.56.0 with SDK 0.72.0 ([#664](https://github.com/limrun-inc/typescript-sdk/issues/664)) ([3854c4f](https://github.com/limrun-inc/typescript-sdk/commit/3854c4f9778b89210beaf4aa96855a5807e1de0c))

## [0.72.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.71.1...v0.72.0) (2026-11-12)


### Features

* **cli:** add ios forward and release 0.55.0 ([#663](https://github.com/limrun-inc/typescript-sdk/issues/663)) ([a2260db](https://github.com/limrun-inc/typescript-sdk/commit/a2260db10f94fa1c22efd1c59bacaac0935d5146))
* **ios:** add visible trees and fresh display info to SDK and CLI ([#653](https://github.com/limrun-inc/typescript-sdk/issues/653)) ([d3042ad](https://github.com/limrun-inc/typescript-sdk/commit/d3042ad183c7dd4893177bbc1583c9067e71726f))


### Bug Fixes

* **cli:** keep the replay pause under the one-second sample interval ([2e4be44](https://github.com/limrun-inc/typescript-sdk/commit/2e4be44ba16bd1ae6449ae1e23cefc27c38b30f7))
* **cli:** open the perf stream once connected and tell a deleted instance from an old runtime ([86d2ffc](https://github.com/limrun-inc/typescript-sdk/commit/86d2ffcc48580378c9d10914202aab0a9daa6406))
* **cli:** read performance over SSE alone, end the replay on its signal, explain a 404 ([4c22ac9](https://github.com/limrun-inc/typescript-sdk/commit/4c22ac9cc1abe505cf92cc3e1f06deca305f4089))


### Chores

* **cli:** release 0.54.1 with SDK 0.71.1 ([d84fdf7](https://github.com/limrun-inc/typescript-sdk/commit/d84fdf7d04a38e6e37a24c2e44fc93df9981da13))
* **cli:** use SDK 0.71.1 ([68b1801](https://github.com/limrun-inc/typescript-sdk/commit/68b1801d98b7cf889eaa2bf8471f38af11b79911))


### Refactors

* **cli:** pass the perf connection straight to the stream and name its type once ([2efb16a](https://github.com/limrun-inc/typescript-sdk/commit/2efb16ad146a2d668084c047e992d75567f3eb5b))

## [0.71.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.71.0...v0.71.1) (2026-11-11)


### Features

* **cli:** show iOS app performance with lim ios perf ([8b4d2d9](https://github.com/limrun-inc/typescript-sdk/commit/8b4d2d9f5a4fb1e7f091b9b63c7c3bf3a71ee934))
* report the end of session replays, close streams on 404, stream performance without a WebSocket ([31b8142](https://github.com/limrun-inc/typescript-sdk/commit/31b81427cc3fbbaa76c93c94081576844683ed14))


### Bug Fixes

* **cli:** end the perf replay on its pause and window on the local clock ([2a5b34f](https://github.com/limrun-inc/typescript-sdk/commit/2a5b34faea16e2ff4e2799781c208ed4fc8dd447))
* refuse session streams on client errors like the exec client ([6fe19a4](https://github.com/limrun-inc/typescript-sdk/commit/6fe19a462a80a81fc0c2091e32c89028f0a67543))
* **ui:** skip RemoteControl re-renders when a resize leaves the video style unchanged ([8f6f9e0](https://github.com/limrun-inc/typescript-sdk/commit/8f6f9e0e6d59215638172191adb8dffdcac615a7))


### Chores

* **cli:** release 0.54.0 with SDK 0.71.0 ([87c9076](https://github.com/limrun-inc/typescript-sdk/commit/87c907668cf2cb2a0ff87df76eb7a2554092490a))


### Refactors

* **cli:** keep perf captures out of the shared helper and share byte formatting ([4f2353a](https://github.com/limrun-inc/typescript-sdk/commit/4f2353ab0e3cdd61eaa60b8de30fc97f34523721))
* share the stream refusal rule and skip overlay geometry outside inspection ([c27cce3](https://github.com/limrun-inc/typescript-sdk/commit/c27cce333a2b824487d5cdd51a7b0b4880110d5f))

## [0.71.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.70.2...v0.71.0) (2026-11-11)


### Features

* **cli:** add secret management and workload bindings ([9cdd99b](https://github.com/limrun-inc/typescript-sdk/commit/9cdd99b7f3ee2c75e16225653f39fb9ad3b63dc4))
* **sdk:** add the terminating instance state ([199b7a0](https://github.com/limrun-inc/typescript-sdk/commit/199b7a0ad1a28dad2551f04d5b1fb99947b67f02))
* **sdk:** add the terminating instance state ([29bc1e5](https://github.com/limrun-inc/typescript-sdk/commit/29bc1e594e52ab8929c3e1549d485b36442d9ea6))
* stream and save iOS app performance samples ([6fdf91f](https://github.com/limrun-inc/typescript-sdk/commit/6fdf91fad1a7a9fd6c31d23182801609c90393e7))


### Bug Fixes

* **cli:** apply new secret bindings after removals ([d92806c](https://github.com/limrun-inc/typescript-sdk/commit/d92806cc989540ff5c9387a88eb28f0b14f268e2))
* **cli:** keep stdin values out of positional argument parsing ([a9bdfc5](https://github.com/limrun-inc/typescript-sdk/commit/a9bdfc5cd6ef8a47520d072cf29fb4e26eeddddd))
* give capture stops time to upload and tidy performance docs ([ee9fd29](https://github.com/limrun-inc/typescript-sdk/commit/ee9fd292d66afccd855f0300581b2363c3c54604))


### Chores

* **cli:** release 0.53.1 with SDK 0.70.2 ([d54dc6e](https://github.com/limrun-inc/typescript-sdk/commit/d54dc6ed1ed01f1a41b9d8d241451e17e824d332))

## [0.70.2](https://github.com/limrun-inc/typescript-sdk/compare/v0.70.1...v0.70.2) (2026-11-10)


### Features

* add secret store and workload binding clients ([bfb36f6](https://github.com/limrun-inc/typescript-sdk/commit/bfb36f694f42608ad0e06efe3da533955748b4cc))


### Chores

* **cli:** release 0.53.0 with SDK 0.70.1 ([ae2c884](https://github.com/limrun-inc/typescript-sdk/commit/ae2c884c9ef31c641571e82ad9858e6ff2ac40fd))

## [0.70.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.70.0...v0.70.1) (2026-11-10)


### Features

* **xcode:** result bundles, coverage and reruns without building for lim xcode test ([6dcda03](https://github.com/limrun-inc/typescript-sdk/commit/6dcda03932fcbba39cd224ee7e297c678ba9c243))


### Bug Fixes

* **cli:** keep the sandbox Xcode on test reruns ([2b5b3d3](https://github.com/limrun-inc/typescript-sdk/commit/2b5b3d3bbb93451f97fa8a223072742a9f110be0))
* **cli:** never create a sandbox for a rerun of tests already built ([cf20fb6](https://github.com/limrun-inc/typescript-sdk/commit/cf20fb64e1911127a578a4ea9b37ed7e72839d89))
* **xcode:** keep the test result when the result bundle download fails ([f3b8368](https://github.com/limrun-inc/typescript-sdk/commit/f3b8368799bed5a7ef7fa82bbb4143c7979758b7))


### Refactors

* **xcode:** lean on oclif and withAuth for reruns, share the testing-action check ([66bb9bb](https://github.com/limrun-inc/typescript-sdk/commit/66bb9bb4da73b3c12e06aa67509dd9d89aba778c))

## [0.70.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.69.4...v0.70.0) (2026-11-10)


### Features

* block domains on iOS and Android instances ([456525f](https://github.com/limrun-inc/typescript-sdk/commit/456525f714f7839deea1a65706cadf8edaa5ad3f))
* **cli:** block domains with --blocked-domain and blocked-domains set|list ([116a857](https://github.com/limrun-inc/typescript-sdk/commit/116a85793d7509e6de56a258893b2b051f4fd9e2))
* **cli:** edit the blocklist with lim ios|android blocklist add|remove|list|clear ([206cc53](https://github.com/limrun-inc/typescript-sdk/commit/206cc5338215ff1933cd1f1b731075876b9a4b89))


### Bug Fixes

* **ui:** reconnect dropped sessions by default ([#640](https://github.com/limrun-inc/typescript-sdk/issues/640)) ([fa2a5de](https://github.com/limrun-inc/typescript-sdk/commit/fa2a5de570e3e637551cbfcfb4a9418b353b8f74))
* **ui:** regenerate stream session IDs when credentials change ([#636](https://github.com/limrun-inc/typescript-sdk/issues/636)) ([49d6bd0](https://github.com/limrun-inc/typescript-sdk/commit/49d6bd030a8d9bd055cc73aa0ff42887f7b0b9f0))


### Chores

* **cli:** release 0.52.3 with SDK 0.69.4 ([#637](https://github.com/limrun-inc/typescript-sdk/issues/637)) ([28a3a49](https://github.com/limrun-inc/typescript-sdk/commit/28a3a4941625991a787bbe8c65661367e99af74f))
* **ui:** release 0.20.3 ([#639](https://github.com/limrun-inc/typescript-sdk/issues/639)) ([431c610](https://github.com/limrun-inc/typescript-sdk/commit/431c610c16f51f60777278fbbe917d9d307eb73c))
* **ui:** release 0.20.4 ([#641](https://github.com/limrun-inc/typescript-sdk/issues/641)) ([1130a4b](https://github.com/limrun-inc/typescript-sdk/commit/1130a4ba8281d794e93459662fced9659b6c0bef))

## [0.69.4](https://github.com/limrun-inc/typescript-sdk/compare/v0.69.3...v0.69.4) (2026-11-08)


### Bug Fixes

* add device detach to SDK and CLI ([#635](https://github.com/limrun-inc/typescript-sdk/issues/635)) ([2032fac](https://github.com/limrun-inc/typescript-sdk/commit/2032facf89a705f3f0ea30cfddaf19ab27ea49e2))
* **ui:** fetch Duo orientation before its first rotation ([55a83cf](https://github.com/limrun-inc/typescript-sdk/commit/55a83cfdbdcf7e99184fcd2a607cc114c53677d6))
* **ui:** preserve Duo startup error handling across reconnects ([a09cd3f](https://github.com/limrun-inc/typescript-sdk/commit/a09cd3f51eb9bc2840ea11dd3c7f0a49c6faae8a))
* **ui:** route iOS hardware controls through native actions ([c11866a](https://github.com/limrun-inc/typescript-sdk/commit/c11866a63082fd55a98d70b9f5c945f986f8022e))
* **ui:** send native iOS hardware controls from core ([686eb7c](https://github.com/limrun-inc/typescript-sdk/commit/686eb7cba327b642a756f738f8cb49c3cbbf5a6f))
* **ui:** share the initial Duo state request with rotation ([48529b6](https://github.com/limrun-inc/typescript-sdk/commit/48529b610804fd3129f8b3bd26d4fe1981c64aff))


### Reverts

* **ui:** handle hardware controls in limulator ([7305741](https://github.com/limrun-inc/typescript-sdk/commit/7305741b9b5198c6297532302f4c18496c1f4b94))
* **ui:** keep hardware control decoding on the server ([38719cd](https://github.com/limrun-inc/typescript-sdk/commit/38719cd376da997481fb50e05e1ab16e412b0d2b))


### Chores

* **cli:** release 0.52.2 with SDK 0.69.3 ([9b0aab4](https://github.com/limrun-inc/typescript-sdk/commit/9b0aab46837ff51755bc95358cc04f3455b8dabf))
* **cli:** release 0.52.2 with SDK 0.69.3 ([3d6b7ed](https://github.com/limrun-inc/typescript-sdk/commit/3d6b7ed10127c9ea261b7f002d2aec8dfe6d7544))

## [0.69.3](https://github.com/limrun-inc/typescript-sdk/compare/v0.69.2...v0.69.3) (2026-11-07)


### Features

* **ui:** extract shared headless device streaming core ([ec9e624](https://github.com/limrun-inc/typescript-sdk/commit/ec9e624b5d7a1a9f4aeb60eef2ac8ad50b1a00c1))
* **ui:** share device streaming through a headless core ([f206040](https://github.com/limrun-inc/typescript-sdk/commit/f206040fb701f9cc588b3ef16ccbcaf062d94cb3))


### Bug Fixes

* **cli:** say iOS app log captures record an app however it starts ([3492613](https://github.com/limrun-inc/typescript-sdk/commit/3492613da112df9ead7d4e416dd2334a30062698))
* **ui:** build core exports for Git installs ([2f86aae](https://github.com/limrun-inc/typescript-sdk/commit/2f86aae474e2383ff957fcb7e795749169794f31))
* **ui:** preserve RemoteControl behavior through the stream core ([bf666c5](https://github.com/limrun-inc/typescript-sdk/commit/bf666c5a238006c4b6c19ce0618c9ae1a7c60f94))
* **ui:** preserve RemoteControl callbacks and error layout ([41f63b6](https://github.com/limrun-inc/typescript-sdk/commit/41f63b6bf65d1fab3fbed4753d5d8cb4659e4135))
* **ui:** preserve stream lifecycle across retries and visibility changes ([a2e443d](https://github.com/limrun-inc/typescript-sdk/commit/a2e443dabed663a6e096a81a56765d5c4b9ef0b5))
* **ui:** reset geometry across devices and prepare 0.20.0 ([05ebdd6](https://github.com/limrun-inc/typescript-sdk/commit/05ebdd634d9dd5ac280e250a40ac68aed840a59f))
* **ui:** retain video geometry when releasing the stream ([2d29525](https://github.com/limrun-inc/typescript-sdk/commit/2d29525a81d3ccad10670a5a83d1e589e026b1f2))
* **ui:** support stream IDs on HTTP origins ([2a27cb8](https://github.com/limrun-inc/typescript-sdk/commit/2a27cb8744ebe145cf1bc0a3c52d717dc9d9b349))
* **ui:** use secure randomness for viewer session IDs ([10b2981](https://github.com/limrun-inc/typescript-sdk/commit/10b29813928aba764316ec4f3c0afa47aa3a102a))


### Chores

* **cli:** release 0.52.1 with SDK 0.69.2 ([#621](https://github.com/limrun-inc/typescript-sdk/issues/621)) ([ffbdb2d](https://github.com/limrun-inc/typescript-sdk/commit/ffbdb2d4682917c3c2f180fab232b86276a3591d))

## [0.69.2](https://github.com/limrun-inc/typescript-sdk/compare/v0.69.1...v0.69.2) (2026-11-06)


### Features

* **cli:** add access-token create and revoke commands ([#611](https://github.com/limrun-inc/typescript-sdk/issues/611)) ([319078e](https://github.com/limrun-inc/typescript-sdk/commit/319078ef75a7f8a4e1abf36b73570ff11064453d))


### Bug Fixes

* **cli:** allow preserving Expo native directories during prebuild ([05e5ea1](https://github.com/limrun-inc/typescript-sdk/commit/05e5ea1b8bad31ad10d047828db42d261cfbe62c))
* **cli:** keep the compilation cache out of the --snapshot-paths help ([1649988](https://github.com/limrun-inc/typescript-sdk/commit/16499881b3eb7e59477428c55b1f441a475a3c0a))
* **cli:** name the compilation cache as the DerivedData part that works anywhere ([66a805e](https://github.com/limrun-inc/typescript-sdk/commit/66a805ed3e5b26ea6beccec6ed2c69fccd76106f))
* **cli:** steer --snapshot-paths away from path-keyed folders ([9d09ddb](https://github.com/limrun-inc/typescript-sdk/commit/9d09ddb76ba1bf6ffd0b073a15c340e51ce55cd0))
* **deps:** resolve patched minimatch with compatible glob consumers ([#617](https://github.com/limrun-inc/typescript-sdk/issues/617)) ([a22f4b9](https://github.com/limrun-inc/typescript-sdk/commit/a22f4b98438f9bed85a57423e532c19a16a21cca))
* **sdk:** document access-token permissions and terminology ([#612](https://github.com/limrun-inc/typescript-sdk/issues/612)) ([2a8fdfa](https://github.com/limrun-inc/typescript-sdk/commit/2a8fdfa88869178c815df6f7dcfcf1184bebde90))

## [0.69.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.69.0...v0.69.1) (2026-11-04)


### Features

* support install-only app sync on iOS and Android ([#610](https://github.com/limrun-inc/typescript-sdk/issues/610)) ([5ea9360](https://github.com/limrun-inc/typescript-sdk/commit/5ea9360487571f79b565fbde41bcc51ca2776a7b))


### Chores

* **cli:** release 0.51.0 on SDK 0.69.0 ([684e8ff](https://github.com/limrun-inc/typescript-sdk/commit/684e8ff4e403f97ea7c811227be023f56eea2ff6))

## [0.69.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.68.1...v0.69.0) (2026-11-02)


### ⚠ BREAKING CHANGES

* **ios:** remove keychain archive encryption ([#605](https://github.com/limrun-inc/typescript-sdk/issues/605))

### Features

* choose the xcode test simulator and show where failures happened ([4c95870](https://github.com/limrun-inc/typescript-sdk/commit/4c958702bf7443597d27d00b5bc74331fe987cda))
* **ios:** remove keychain archive encryption ([#605](https://github.com/limrun-inc/typescript-sdk/issues/605)) ([4e1da30](https://github.com/limrun-inc/typescript-sdk/commit/4e1da30c6c06ec9e97de6fa3ebef5c70c90933aa))
* manage saved snapshots through SDK and CLI ([#606](https://github.com/limrun-inc/typescript-sdk/issues/606)) ([6a4a36b](https://github.com/limrun-inc/typescript-sdk/commit/6a4a36b37814677fbdc4b6d683bc17260077f315))


### Bug Fixes

* **cli:** pass the xcode test simulator choice explicitly and keep auxiliary simulators permissionless ([c99e89a](https://github.com/limrun-inc/typescript-sdk/commit/c99e89af0429a5c070a34b83a0262f2303122bbc))
* **cli:** recognize Xcode aliases when granting upload permissions ([3582d71](https://github.com/limrun-inc/typescript-sdk/commit/3582d718cc10dc6780f1b7c5593cdebb20287b14))
* **cli:** update live workload permissions for named uploads ([738be4a](https://github.com/limrun-inc/typescript-sdk/commit/738be4a8b90e5a97fe9e344b39fc190053540975))


### Chores

* **cli:** release 0.50.1 on SDK 0.68.1 ([271d0d9](https://github.com/limrun-inc/typescript-sdk/commit/271d0d99a864ea81875e7be47b87a803e3c66826))


### Refactors

* **cli:** share the iOS model list and selection type, tighten xcode test checks ([e9daa41](https://github.com/limrun-inc/typescript-sdk/commit/e9daa41213c0db25498abced47460df290a0d200))

## [0.68.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.68.0...v0.68.1) (2026-10-30)


### Features

* **sdk:** allow conditional instance label updates ([041ed31](https://github.com/limrun-inc/typescript-sdk/commit/041ed31a4ad3d4c73f832fb3b153ace9554a3a32))
* support live instance labels and permissions ([#600](https://github.com/limrun-inc/typescript-sdk/issues/600)) ([49db827](https://github.com/limrun-inc/typescript-sdk/commit/49db8270f46885057cb1674718d86b545503603a))
* **ui:** add optional playback jitter buffer target ([#587](https://github.com/limrun-inc/typescript-sdk/issues/587)) ([ba6c8bd](https://github.com/limrun-inc/typescript-sdk/commit/ba6c8bda68a9adfd0e9f170812cd045db26bbe17))


### Chores

* **cli:** release 0.50.0 on SDK 0.68.0 ([1ba6d65](https://github.com/limrun-inc/typescript-sdk/commit/1ba6d6543711a3bfba9cf0f5facbcd0f1c1342b7))


### Documentation

* **sdk:** keep live update guidance in customer docs ([ccdeb4c](https://github.com/limrun-inc/typescript-sdk/commit/ccdeb4c1fc32ed994ac291dbadcd8d8e547c2112))

## [0.68.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.67.1...v0.68.0) (2026-10-30)


### Features

* **cli:** add --no-reset-inactivity-timeout to tunnel commands ([f9d723b](https://github.com/limrun-inc/typescript-sdk/commit/f9d723b7b133b3d1f26de49c18e8b1abd2b68159))
* **tunnel:** let destination tunnels opt out of resetting the inactivity timeout ([cb36fef](https://github.com/limrun-inc/typescript-sdk/commit/cb36fefcd9f1103e39b361afbfdb4d550d99136a))


### Chores

* **cli:** release 0.49.2 on SDK 0.67.1 ([367dd8f](https://github.com/limrun-inc/typescript-sdk/commit/367dd8f84586b77411b70049771675621b3956d3))
* **cli:** release 0.49.2 on SDK 0.67.1 ([e5bdd4b](https://github.com/limrun-inc/typescript-sdk/commit/e5bdd4b1e18f5398c014a54ac403a29cdfb70cd2))


### Refactors

* **tunnel:** keep the inactivity opt-out wire rule in the encoder ([8e2ae21](https://github.com/limrun-inc/typescript-sdk/commit/8e2ae211185f795a05528ce3d92e08c74c196f35))
* **tunnel:** simplify the inactivity opt-out plumbing ([7022513](https://github.com/limrun-inc/typescript-sdk/commit/702251332f5c6a7c941035d15cba497f328e2815))

## [0.67.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.67.0...v0.67.1) (2026-10-29)


### Features

* **cli:** assign delegated permissions for workload uploads ([6f36ec3](https://github.com/limrun-inc/typescript-sdk/commit/6f36ec31a2e44d84baed9782f8a84bf882f552b3))


### Bug Fixes

* **sdk:** expose the access-token revocation response type and clarify legacy token compatibility ([#571](https://github.com/limrun-inc/typescript-sdk/pull/571)).

* **cli:** prevent create reuse from skipping requested permissions ([7462435](https://github.com/limrun-inc/typescript-sdk/commit/74624357daab6e89f483eb4a1f0ed0453ce1ce5a))


### Chores

* **cli:** prepare 0.49.0 with published SDK 0.67.0 ([5caec44](https://github.com/limrun-inc/typescript-sdk/commit/5caec449ff14e2aeae5442afcfdfde2c2842a500))

## [0.67.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.66.0...v0.67.0) (2026-10-29)


### Features

* **sdk:** add delegated workload permissions ([d17a020](https://github.com/limrun-inc/typescript-sdk/commit/d17a0206d46b98596590100201b679a3684c7265))
* **sdk:** separate workload permissions from CLI adoption ([1f70537](https://github.com/limrun-inc/typescript-sdk/commit/1f70537fe34ef3029e8c5a2e22600701f77e5194))


### Bug Fixes

* **sdk:** preserve workload exchange transport settings ([ed9bc84](https://github.com/limrun-inc/typescript-sdk/commit/ed9bc84cb8e4114dd5a7bad8f39a26ba54fe63e7))
* **ui:** forward video frames in a worker ([5df57e1](https://github.com/limrun-inc/typescript-sdk/commit/5df57e1c6945a5112064b13d07bb83b0856c8631))
* **ui:** improve video playback responsiveness ([0523e25](https://github.com/limrun-inc/typescript-sdk/commit/0523e2564276fce8ad6445fa478a3f13e8d93894))
* **ui:** improve video playback responsiveness ([#589](https://github.com/limrun-inc/typescript-sdk/issues/589)) ([d02292f](https://github.com/limrun-inc/typescript-sdk/commit/d02292f115b99296207c8fd25d768ef7d0eb5f79))


### Chores

* **cli:** release 0.48.0 with iOS hang reports ([1e9069f](https://github.com/limrun-inc/typescript-sdk/commit/1e9069f9370cb6e96c77e4fff70f2e8d8d44fb6e))
* **deps-dev:** bump vite from 7.3.6 to 7.3.7 in /packages/play-auth ([#559](https://github.com/limrun-inc/typescript-sdk/issues/559)) ([3344d9c](https://github.com/limrun-inc/typescript-sdk/commit/3344d9c9fca7360a902f0fda46fa8f45cce72226))
* **deps-dev:** bump vite from 7.3.6 to 7.3.7 in /packages/ui ([#560](https://github.com/limrun-inc/typescript-sdk/issues/560)) ([37b42a7](https://github.com/limrun-inc/typescript-sdk/commit/37b42a7f1301edf2cf975bff8a88633c016473d5))
* **deps:** bump fast-uri from 3.1.7 to 3.1.9 in /packages/ui ([#578](https://github.com/limrun-inc/typescript-sdk/issues/578)) ([3e11b13](https://github.com/limrun-inc/typescript-sdk/commit/3e11b13faac4f1ee1c7b9d889fd88508dac9971a))
* **deps:** bump hono in /examples/ios-with-xcode ([#555](https://github.com/limrun-inc/typescript-sdk/issues/555)) ([02806a8](https://github.com/limrun-inc/typescript-sdk/commit/02806a8376569aa336e99926d8f81c2fce3511a6))
* **deps:** bump ip-address in /examples/ios-with-xcode ([#562](https://github.com/limrun-inc/typescript-sdk/issues/562)) ([fd194ec](https://github.com/limrun-inc/typescript-sdk/commit/fd194ec7515eac00871d1b648b2e2d9803216f63))
* **deps:** bump undici from 7.29.1 to 7.30.1 ([#577](https://github.com/limrun-inc/typescript-sdk/issues/577)) ([44d2ff1](https://github.com/limrun-inc/typescript-sdk/commit/44d2ff1c1347804ca319f904d0b461086fc5610a))
* **ui:** bump version to 0.18.0 ([6d316b7](https://github.com/limrun-inc/typescript-sdk/commit/6d316b7807e3f13f1f642e32c67243e53f8a3cf7))

## [0.66.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.65.1...v0.66.0) (2026-10-26)


### Features

* **cli:** add build pull-file commands on SDK 0.65.1 ([ce4a6e9](https://github.com/limrun-inc/typescript-sdk/commit/ce4a6e9c97c8538b18af71cf5895af63d53d0dae))
* **cli:** add build sandbox pull-file commands ([9cc36d3](https://github.com/limrun-inc/typescript-sdk/commit/9cc36d3ff0be1f8efe50c1ee50d05f0190675be6))
* replace watchHangs with monitorApp and deprecate watchApp ([4d9ad74](https://github.com/limrun-inc/typescript-sdk/commit/4d9ad74b9e8cf6c884e4916b06fe991ad6d34a71))
* report iOS app main-thread hangs with watchHangs and launchApp onHang ([3701dd5](https://github.com/limrun-inc/typescript-sdk/commit/3701dd5c8b9d4ebc19ed35f4e045b8762980dc20))


### Bug Fixes

* ask the launch itself for its hang reports ([094db86](https://github.com/limrun-inc/typescript-sdk/commit/094db862d8ebd8a6889e01105aa0a7de65e0519e))
* **cli:** show executed commands in build output ([dbc110a](https://github.com/limrun-inc/typescript-sdk/commit/dbc110ae0c512dd46ecad18f32c2b572120371db))
* **cli:** show executed commands in build output ([5b125cd](https://github.com/limrun-inc/typescript-sdk/commit/5b125cdbd80aabebdae61009b532b2c311b37e40))
* launch without hang reports on simulators that predate hang watches ([9c3c7c2](https://github.com/limrun-inc/typescript-sdk/commit/9c3c7c217d203bb61e0ca9dfd222c228995fac8c))


### Chores

* **cli:** bump patch version to 0.47.1 ([8b5268f](https://github.com/limrun-inc/typescript-sdk/commit/8b5268f1ce1d8164d5f856c3cc275831f28448b1))

## [0.65.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.65.0...v0.65.1) (2026-10-26)


### Features

* **sdk:** add build sandbox pullFile downloads ([5b8fc1a](https://github.com/limrun-inc/typescript-sdk/commit/5b8fc1ad2bfe358f74d8b0321a513d4431b3faa8))
* **sdk:** stream build sandbox files to local paths ([376936e](https://github.com/limrun-inc/typescript-sdk/commit/376936ea43a9f4cff118729d8d5d475bb1446cfb))


### Chores

* **cli:** release 0.47.0 with concurrent recordings ([#563](https://github.com/limrun-inc/typescript-sdk/issues/563)) ([3d453f4](https://github.com/limrun-inc/typescript-sdk/commit/3d453f48db43ebbadc50e0130d8a22252e681dc4))

## [0.65.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.64.2...v0.65.0) (2026-10-22)


### Features

* add independent recordings with optional IDs to the SDK and CLI ([#556](https://github.com/limrun-inc/typescript-sdk/issues/556)) ([feea714](https://github.com/limrun-inc/typescript-sdk/commit/feea714f6c15772414282c2ec12d2060cce224c2))


### Bug Fixes

* **ui:** allow initial WebRTC negotiation to recover before retrying ([09270fa](https://github.com/limrun-inc/typescript-sdk/commit/09270fa099622ff9cd456bf334440e12faccdc50))
* **ui:** force relay-only browser ICE ([973beeb](https://github.com/limrun-inc/typescript-sdk/commit/973beeb019c82a06dff4bb26766a9006fbc54cf4))
* **ui:** force relay-only ICE and prepare 0.17.0 ([7148be9](https://github.com/limrun-inc/typescript-sdk/commit/7148be96ee4c68856e151fa63b0ff3b1ca2e0e13))
* **ui:** let initial WebRTC negotiation reach its deadline ([976ce89](https://github.com/limrun-inc/typescript-sdk/commit/976ce89b3f4b9d2d500a3570296f98ca30308969))


### Chores

* **ui:** bump version to 0.17.1 ([4909927](https://github.com/limrun-inc/typescript-sdk/commit/4909927098a605b03a2e3f6245592e3e3a465b44))
* **ui:** prepare stable 0.17.0 release ([df518ed](https://github.com/limrun-inc/typescript-sdk/commit/df518ed1fa81b115639b125a34c2d29bf2d9487e))
* **ui:** remove connection lifecycle tests from fix ([d3a1bb6](https://github.com/limrun-inc/typescript-sdk/commit/d3a1bb6cfcfe80f9f13eb4af827efc3531621919))

## [0.64.2](https://github.com/limrun-inc/typescript-sdk/compare/v0.64.1...v0.64.2) (2026-10-20)


### Features

* **cli:** enable project snapshots by default for Xcode ([3515651](https://github.com/limrun-inc/typescript-sdk/commit/3515651349ec3828c7fce1387736411faf0cc375))
* **cli:** enable project snapshots by default for Xcode ([ce8701c](https://github.com/limrun-inc/typescript-sdk/commit/ce8701c2558dbacb5118121b0f5965304a6249b9))
* **cli:** suggest snapshots after uncached builds ([cb80554](https://github.com/limrun-inc/typescript-sdk/commit/cb80554066a8152d9e6204a0a136d76043aa3f54))
* **cli:** support additional files in Gradle builds ([c3e55ee](https://github.com/limrun-inc/typescript-sdk/commit/c3e55ee90b7db8273503c8991a11e4cf2ce4b1c6))


### Bug Fixes

* **cli:** discover snapshot projects without Git executable ([80838c0](https://github.com/limrun-inc/typescript-sdk/commit/80838c04c4117ce933a959fd25408f7098343118))
* **cli:** identify API requests with the CLI User-Agent ([590ebb7](https://github.com/limrun-inc/typescript-sdk/commit/590ebb72912f23111367e6566dbe8865a0c4346e))
* **cli:** prepend CLI identity to API User-Agent ([e87e01d](https://github.com/limrun-inc/typescript-sdk/commit/e87e01dc969e96f4a40cb6d481bc6803ee55b55c))


### Chores

* **cli:** bump minor version to 0.46.0 ([a9552e6](https://github.com/limrun-inc/typescript-sdk/commit/a9552e6c8e30353bc4d6f3f20120c133814a9010))


### Documentation

* **cli:** update disk snapshot build tip wording ([6232fb3](https://github.com/limrun-inc/typescript-sdk/commit/6232fb3e186aed3d7d54008114e14b1310415978))

## [0.64.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.64.0...v0.64.1) (2026-10-15)


### Features

* **cli:** add screenshot format and size flags ([02f4f41](https://github.com/limrun-inc/typescript-sdk/commit/02f4f41cab22138dcb0ca3bc4540728270c8bdb4))
* **cli:** add screenshot format and size flags ([1268299](https://github.com/limrun-inc/typescript-sdk/commit/126829926c938a3779d10688efd05ee563047415))


### Bug Fixes

* **cli:** drop --no-inspect from the proxy help ([ecf0af5](https://github.com/limrun-inc/typescript-sdk/commit/ecf0af58f4781752916303bedff4b004f995182c))


### Chores

* **cli:** release 0.45.0 with API 0.64.0 ([c6efe19](https://github.com/limrun-inc/typescript-sdk/commit/c6efe19a81434b133c739ca3ec9ecc82cdaa1046))
* **cli:** release 0.45.1 ([1b7f140](https://github.com/limrun-inc/typescript-sdk/commit/1b7f140c6de829a408cd2bfa5e1b0d75a0ad64d8))

## [0.64.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.63.1...v0.64.0) (2026-10-14)


### Features

* **cli:** set and clear the device system proxy ([b03687e](https://github.com/limrun-inc/typescript-sdk/commit/b03687e6662715cc425e019adb2b15d8c6b191ef))
* **ios:** trust customer CA certificates with lim ios ca add ([5da92d0](https://github.com/limrun-inc/typescript-sdk/commit/5da92d0d139c45d2bf103fa1d9f450a736a11c9f))


### Bug Fixes

* **cli:** harden proxy parsing and never replace a missing instance ([922d4a6](https://github.com/limrun-inc/typescript-sdk/commit/922d4a64364aea52a11b4a99e221332e8d2f499f))
* read every CA error shape and never replace a missing instance ([55f6a1f](https://github.com/limrun-inc/typescript-sdk/commit/55f6a1ffbc794c33b615eef1aa40129bc84196d8))


### Refactors

* **cli:** share the proxy plumbing between commands ([3a16bdf](https://github.com/limrun-inc/typescript-sdk/commit/3a16bdfb4a107f9949feffc112558bf4ac80525f))
* let the CA helper's type flow from its caller ([89e759e](https://github.com/limrun-inc/typescript-sdk/commit/89e759eae534a3fe5d1a3dc837e653bff7329772))

## [0.63.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.63.0...v0.63.1) (2026-10-13)


### Features

* **ios:** add screenshot format and size options ([6da2ce7](https://github.com/limrun-inc/typescript-sdk/commit/6da2ce7a7beaf898dcb80624c82af61a45e16f83))
* **ios:** separate SDK screenshot options from CLI integration ([b1d5797](https://github.com/limrun-inc/typescript-sdk/commit/b1d579708de735f8324fb535d3f7193dbf3c9a48))

## [0.63.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.62.0...v0.63.0) (2026-10-13)


### Features

* **cli:** add lim bazel setup for the build plane ([c5fb1ba](https://github.com/limrun-inc/typescript-sdk/commit/c5fb1ba521e869fa29fbf4e0f897d08e4a14449b))
* **cli:** add lim ios create --os-version ([d89326a](https://github.com/limrun-inc/typescript-sdk/commit/d89326a99d56cd0941b2d84ae3c07241471dd053))
* **cli:** manage persistent tunnels from the CLI ([a1d7d97](https://github.com/limrun-inc/typescript-sdk/commit/a1d7d97ae7c9512ce0749e6e67918ec32ca34c32))
* pick the iOS version of a simulator with the OSVersion clue ([78338cb](https://github.com/limrun-inc/typescript-sdk/commit/78338cb812f2ef1069ddd29b98164d58a77a3b78))


### Bug Fixes

* bump @modelcontextprotocol/sdk to 1.32.1 and pin undici 7.29.1 in examples ([#531](https://github.com/limrun-inc/typescript-sdk/issues/531)) ([8f02534](https://github.com/limrun-inc/typescript-sdk/commit/8f0253455a2e6d264b532bde4284607ccd4d98eb))
* bump handlebars to 4.7.10 and shell-quote to 1.12.0 ([#530](https://github.com/limrun-inc/typescript-sdk/issues/530)) ([743e51c](https://github.com/limrun-inc/typescript-sdk/commit/743e51cd47d77437a7233387653d362cd675be63))
* **cli:** address review on lim bazel setup ([146c726](https://github.com/limrun-inc/typescript-sdk/commit/146c7262bb58b31f3b681782801b7f01f11fedde))
* **cli:** address review on lim bazel setup ([a4afbed](https://github.com/limrun-inc/typescript-sdk/commit/a4afbed49cac54cd6286f4a05e9e591bdcd06f81))
* **cli:** build the iOS device selection like Android's ([ee39e8c](https://github.com/limrun-inc/typescript-sdk/commit/ee39e8c23a1ccdf84002b31166b1bbce4f904fb3))
* **cli:** refuse to rotate a quick tunnel's token ([0b52778](https://github.com/limrun-inc/typescript-sdk/commit/0b52778646e3e688bb2af4ab94786e20837d03dc))
* **cli:** run the connector with its token option ([ec5bef1](https://github.com/limrun-inc/typescript-sdk/commit/ec5bef1cc6f5f2b6775636bef0c355dd91420741))
* test deviceInfo's OS version and drop the note that iOS cannot pick one ([2a43808](https://github.com/limrun-inc/typescript-sdk/commit/2a43808a5942c4b79b168c79a174b68dfed70118))


### Chores

* **cli:** release 0.42.0 with API 0.62.0 ([1bd74d1](https://github.com/limrun-inc/typescript-sdk/commit/1bd74d154e17e67ce8ace08b2a1b0a09c107e2b0))
* **cli:** release 0.43.0 ([8cd1008](https://github.com/limrun-inc/typescript-sdk/commit/8cd10089ed8d5879981a2cfcce01af57ac13c418))
* **cli:** release 0.44.0 ([a9b6625](https://github.com/limrun-inc/typescript-sdk/commit/a9b662569055f0c450348ab3b351a003c5063836))


### Styles

* **cli:** format the tunnel management tests ([5ccef69](https://github.com/limrun-inc/typescript-sdk/commit/5ccef69809096935ff0f1d60638fa3fb3065c611))


### Refactors

* **cli:** simplify lim bazel setup ([512cdab](https://github.com/limrun-inc/typescript-sdk/commit/512cdab324a359f9a1213911e6c88dfb8b9824b9))

## [0.62.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.61.0...v0.62.0) (2026-10-10)


### ⚠ BREAKING CHANGES

* **tunnel:** call the connector's credential its token

### Bug Fixes

* **cli:** parse tunnel token claims safely and keep stored tunnel tokens working ([f68c2fd](https://github.com/limrun-inc/typescript-sdk/commit/f68c2fde1031c3d580386b837ef0a22eba582668))
* **cli:** read a tunnel token's organization and tunnel from its claims ([db78ccf](https://github.com/limrun-inc/typescript-sdk/commit/db78ccf755efed9ffd1965ea76d1ea67be0210a6))
* **cli:** read the tunnel token from --token or LIM_TUNNEL_TOKEN only ([7568827](https://github.com/limrun-inc/typescript-sdk/commit/7568827e7f74c95885685b16dfca5d95f969b248))
* **cli:** run throwaway tunnels with their own token ([b97f622](https://github.com/limrun-inc/typescript-sdk/commit/b97f622af410f67d66aac90ad728ebde34e0e478))
* **tunnel:** call the connector's credential its token ([fbe1388](https://github.com/limrun-inc/typescript-sdk/commit/fbe1388a7925ec2b9dc6acc664b1c0ffd8eff3dd))
* **tunnel:** call tunnel credentials tokens in connector and CLI text ([eb73268](https://github.com/limrun-inc/typescript-sdk/commit/eb73268746556d77e09d5f72b908d71bf665965e))
* **tunnel:** close the gaps the tunnel token review found ([4d5dd59](https://github.com/limrun-inc/typescript-sdk/commit/4d5dd594e37609efe9f87f4350fff8c958548e66))


### Chores

* **cli:** release 0.41.0 with API 0.61.0 ([151d8c8](https://github.com/limrun-inc/typescript-sdk/commit/151d8c858aa2862e55a5b52e1608d537f4d6b67f))
* format the Bugbot approve workflow ([b5ba6f9](https://github.com/limrun-inc/typescript-sdk/commit/b5ba6f9485976a851c67b533f7fc487d0486a518))

## [0.61.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.60.0...v0.61.0) (2026-10-09)


### Features

* **cli:** lim tunnel run with a tunnel key, a name, or a throwaway tunnel ([41dfdba](https://github.com/limrun-inc/typescript-sdk/commit/41dfdba61f11a13e736709c8ab294520fe5c6336))
* **cli:** run a tunnel with --token ([74ce280](https://github.com/limrun-inc/typescript-sdk/commit/74ce280b1c223272da7cb9204b2235d60f513d3a))
* **tunnel:** run tunnels created up front with hub-pushed tokens ([7f4c5aa](https://github.com/limrun-inc/typescript-sdk/commit/7f4c5aaba007cb54b8fb6948593490aea527a559))


### Bug Fixes

* **cli:** delete a throwaway tunnel whose connector never said bye ([ac1e997](https://github.com/limrun-inc/typescript-sdk/commit/ac1e997a92e37edc83abfac58f16f45ad293e448))
* **cli:** never log in over an explicitly passed API key ([d7c9005](https://github.com/limrun-inc/typescript-sdk/commit/d7c90053a38393b422fcaa63426cfd5b3d47a5e9))
* **tunnel:** address the review of the v2 connector ([0f8f9d0](https://github.com/limrun-inc/typescript-sdk/commit/0f8f9d0b4b6b6f4d8415de1aed4e7e6a1ae6ecc1))


### Chores

* **cli:** release 0.40.0 with API 0.60.0 ([0225c32](https://github.com/limrun-inc/typescript-sdk/commit/0225c326fc4bacf1a4cbf9ca864651da1a10c8b1))
* **cli:** release 0.40.0 with API 0.60.0 ([858d4b5](https://github.com/limrun-inc/typescript-sdk/commit/858d4b5dd75b5df31110d952bc96c9a940bb1aff))


### Refactors

* **tunnel:** simplify the v2 connector and lim tunnel run ([a115e26](https://github.com/limrun-inc/typescript-sdk/commit/a115e26cf9fafbab9f1ca4dd9f3c75f659eec80c))

## [0.60.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.59.0...v0.60.0) (2026-10-09)


### Features

* **apple-auth:** add Developer Portal key and team helpers ([011a842](https://github.com/limrun-inc/typescript-sdk/commit/011a8428b5d93fe5a6504305e13242565fe01e18))
* **apple-auth:** add Developer Portal resource helpers ([6a55afc](https://github.com/limrun-inc/typescript-sdk/commit/6a55afc254bb18d0cc75f4ea157593c3fcad3539))
* **apple-auth:** add Developer Portal resource helpers ([63e2c4d](https://github.com/limrun-inc/typescript-sdk/commit/63e2c4d3c18aa1a6d3ae767a7b841c48fd7e64af))
* **apple-auth:** add Developer Portal service keys and agreements ([291bad3](https://github.com/limrun-inc/typescript-sdk/commit/291bad39125381fcd6d98bc3a45324dfc2045f74))
* **cli:** add lim tunnel connect and --tunnel on create ([841362d](https://github.com/limrun-inc/typescript-sdk/commit/841362d58c581391c6cb19e8e9da4670c4ee023b))
* **cli:** pin skills installs by release or commit ([461ab35](https://github.com/limrun-inc/typescript-sdk/commit/461ab3595c19952916dd8c6bb45812f3cf07f9c2))
* **cli:** pin skills installs with --ref ([f8f9f7b](https://github.com/limrun-inc/typescript-sdk/commit/f8f9f7b9dabe5f5876634e649552eaabba6edbac))
* **instances:** name a persistent tunnel at create ([fa608e8](https://github.com/limrun-inc/typescript-sdk/commit/fa608e89b5d91979e6759130039be72ef0d7955b))
* **tunnel:** carry a persistent tunnel name in start and status ([a0ed5e1](https://github.com/limrun-inc/typescript-sdk/commit/a0ed5e113ed0aec23be938c24928ab716027e369))
* **tunnel:** name the persistent tunnel command lim tunnel run ([6b30614](https://github.com/limrun-inc/typescript-sdk/commit/6b30614da7f0ca6051411f6eccb5c6884f7d20a7))
* **tunnel:** serve a persistent tunnel with connectTunnel ([f16a6e5](https://github.com/limrun-inc/typescript-sdk/commit/f16a6e550cacfb814232a9f4c963331a648c09f4))


### Bug Fixes

* **apple-auth:** remove unavailable team-access helpers ([a05a239](https://github.com/limrun-inc/typescript-sdk/commit/a05a239a91de17c8a5b6f641d6247bbca829fb34))
* **apple-auth:** require devices for profile regeneration ([e5fab6c](https://github.com/limrun-inc/typescript-sdk/commit/e5fab6c975fbb46778046623e6d005def9c457aa))
* batch security updates across SDK examples and packages ([#495](https://github.com/limrun-inc/typescript-sdk/issues/495)) ([853b969](https://github.com/limrun-inc/typescript-sdk/commit/853b969f45ba1f06262279cf5ee6f2454ed36a28))
* **ci:** install root lint dependencies before package publishing ([b58d585](https://github.com/limrun-inc/typescript-sdk/commit/b58d5856df9c171d396601dcf30807c2512b7475))
* **ci:** install root lint dependencies before package publishing ([e88c685](https://github.com/limrun-inc/typescript-sdk/commit/e88c685dea0e3aad5b1075d37ca8fb3b197d5a08))
* patch proxy-addr in the device-install backend ([#494](https://github.com/limrun-inc/typescript-sdk/issues/494)) ([68d766c](https://github.com/limrun-inc/typescript-sdk/commit/68d766c094ffa75dd4a996e0fe3dcdbae88f746e))
* patch Undici in the Android recording example ([#489](https://github.com/limrun-inc/typescript-sdk/issues/489)) ([7530611](https://github.com/limrun-inc/typescript-sdk/commit/753061108c6c1282ad9baa71b1b96e8d64aee50d))
* patch Undici in the Appium iOS example ([#491](https://github.com/limrun-inc/typescript-sdk/issues/491)) ([e689b06](https://github.com/limrun-inc/typescript-sdk/commit/e689b069e7984aa5c8d9e9637da6e668e1c9ebfb))
* **tunnel:** hold a dropped instance until the lease is confirmed again ([ff5b686](https://github.com/limrun-inc/typescript-sdk/commit/ff5b6869b2e073a2fc3a9cb4598170dd0e137097))
* **tunnel:** keep instances attached through transient failures and lost leases ([aeb4701](https://github.com/limrun-inc/typescript-sdk/commit/aeb47016f7d7954094e5d20157a58266387f40a1))
* **tunnel:** retry a rate-limited or unavailable control connect ([c058cae](https://github.com/limrun-inc/typescript-sdk/commit/c058caed22947d8474b83773cf2e9383bc7c701c))
* **tunnel:** wait out a stopping tunnel and catch an early drop ([382ff81](https://github.com/limrun-inc/typescript-sdk/commit/382ff81938f3058d2bc534634375f3a5bca3a643))


### Chores

* **apple-auth:** bump version to 0.6.0 ([abe2e5c](https://github.com/limrun-inc/typescript-sdk/commit/abe2e5c7d97f4862cc9c6fdb2bd73aa40c2afb06))
* **cli:** pin published SDK 0.59.0 ([dffd7c2](https://github.com/limrun-inc/typescript-sdk/commit/dffd7c20fccc01999a05b0871a3057acc9d5451e))
* **cli:** release 0.39.1 ([c7f94b0](https://github.com/limrun-inc/typescript-sdk/commit/c7f94b037cdb4691152b4468fa2ef9bcfb1ae67c))
* **cli:** release 0.39.1 ([53340ec](https://github.com/limrun-inc/typescript-sdk/commit/53340ec118fc6f8639ed2b25ec8f1aee6bbed936))
* **deps:** bump brace-expansion from 2.1.4 to 2.1.7 ([#478](https://github.com/limrun-inc/typescript-sdk/issues/478)) ([61524e9](https://github.com/limrun-inc/typescript-sdk/commit/61524e9887e6224668e348d4caaf200df390d929))
* **deps:** bump ip-address in /examples/ios-with-xcode ([#470](https://github.com/limrun-inc/typescript-sdk/issues/470)) ([94878d4](https://github.com/limrun-inc/typescript-sdk/commit/94878d45781984278fae9b0dd3dc14fe38e56b83))
* **deps:** bump proxy-addr in /examples/publish-to-stores/backend ([#496](https://github.com/limrun-inc/typescript-sdk/issues/496)) ([7cc5d38](https://github.com/limrun-inc/typescript-sdk/commit/7cc5d383d3ae6e6d7b0d67893c4a3d665ead3494))
* **deps:** bump smol-toml from 1.8.0 to 1.9.0 in /examples/playwright ([#497](https://github.com/limrun-inc/typescript-sdk/issues/497)) ([e76e285](https://github.com/limrun-inc/typescript-sdk/commit/e76e285ce0f91a734b6775e190633c98ecfd4455))
* **deps:** bump smol-toml in /examples/websocket-ios ([#492](https://github.com/limrun-inc/typescript-sdk/issues/492)) ([d8e4bf8](https://github.com/limrun-inc/typescript-sdk/commit/d8e4bf8b0bec333dc4484f7c73d21bbb5e3d569a))
* **deps:** bump source-map-js in /packages/play-auth ([#493](https://github.com/limrun-inc/typescript-sdk/issues/493)) ([0167446](https://github.com/limrun-inc/typescript-sdk/commit/016744627f5cee972cb49445c29d1f56f36ec209))
* **deps:** bump undici from 7.29.0 to 7.29.1 ([#477](https://github.com/limrun-inc/typescript-sdk/issues/477)) ([0e14de9](https://github.com/limrun-inc/typescript-sdk/commit/0e14de9523fbe6fc66cf8b0b76bdfa2fc1f24fd3))
* **examples:** update apple-auth to 0.6.0 ([dc9568f](https://github.com/limrun-inc/typescript-sdk/commit/dc9568f90219e941ced041909ee861478184fbdb))
* **examples:** update apple-auth to 0.6.0 ([0a8f106](https://github.com/limrun-inc/typescript-sdk/commit/0a8f10618285c595cdab565f57d64c54800e087d))


### Documentation

* **apple-auth:** describe portal support directly ([3e58b71](https://github.com/limrun-inc/typescript-sdk/commit/3e58b7188cb5e93f3b8fc29795e0adda74105c8e))
* **apple-auth:** describe supported portal requests ([82bd9aa](https://github.com/limrun-inc/typescript-sdk/commit/82bd9aaa7603ce7e97d5f5d4b214779c047fe28e))
* **apple-auth:** remove portal limitations section ([ac69512](https://github.com/limrun-inc/typescript-sdk/commit/ac69512671a3592c2b8ffbc51c5472147411724e))


### Refactors

* **cli:** use one ref flag for skills installs ([770efa0](https://github.com/limrun-inc/typescript-sdk/commit/770efa01e14e9181ce75d25b42118246ee7e20f5))
* **tunnel:** type session errors and share the tunnel helpers ([1f4742f](https://github.com/limrun-inc/typescript-sdk/commit/1f4742f9639138e2517100ac9b8166128c4891ff))

## [0.59.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.58.1...v0.59.0) (2026-10-05)


### Features

* **ios:** report app exit reasons, crash details, and watchApp ([d41f660](https://github.com/limrun-inc/typescript-sdk/commit/d41f6604333aea454a43f1a3d007288df8088608))


### Chores

* **cli:** bump version to 0.38.1 on @limrun/api 0.58.1 ([47b9228](https://github.com/limrun-inc/typescript-sdk/commit/47b922881917844d6e3051486d85a7b85a300634))

## [0.58.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.58.0...v0.58.1) (2026-10-02)


### Bug Fixes

* **tunnel:** decode Content-Encoding before writing HAR bodies ([2a203a0](https://github.com/limrun-inc/typescript-sdk/commit/2a203a0797a8efdc7061c02933ad71372321d317))


### Chores

* **cli:** pin published SDK 0.58.0 for release ([2497158](https://github.com/limrun-inc/typescript-sdk/commit/249715841fa09129871e820b4df17536062544c1))
* **cli:** pin SDK 0.58.0 for CLI 0.38.0 release ([c1b1d8a](https://github.com/limrun-inc/typescript-sdk/commit/c1b1d8a8c47401bcc8e9887197bf04f100a1baec))

## [0.58.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.57.0...v0.58.0) (2026-10-01)


### Features

* **ios:** follow the active Duo display in SDK and CLI actions and captures ([4880075](https://github.com/limrun-inc/typescript-sdk/commit/4880075ccdacd2e05629e36e787b112a13cf1798))
* **ios:** prepare active-display SDK and CLI release ([6430f3f](https://github.com/limrun-inc/typescript-sdk/commit/6430f3f7f9096f3421226ed18d12d7b80ed157d9))


### Chores

* **cli:** bump version to 0.37.0 on @limrun/api 0.57.0 ([8e8976e](https://github.com/limrun-inc/typescript-sdk/commit/8e8976e33df002b50690d4977b1b8d0179064227))

## [0.57.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.56.0...v0.57.0) (2026-10-01)


### Features

* **android:** trust a CA certificate on a running instance ([7849daf](https://github.com/limrun-inc/typescript-sdk/commit/7849daf161a8ba9dcd8f838b27a3f611d5edf52f))


### Chores

* **cli:** bump version to 0.36.0 on @limrun/api 0.56.0 ([2ff331b](https://github.com/limrun-inc/typescript-sdk/commit/2ff331b5fcb45ef5a2553a651a7d97163ab0d258))


### Documentation

* **android:** the trusted CA lasts until the device restarts ([bf9d4b3](https://github.com/limrun-inc/typescript-sdk/commit/bf9d4b3521c7f772964fa771fced86ab5db3ac06))

## [0.56.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.55.0...v0.56.0) (2026-09-29)


### Features

* **ios:** clipboard, defaults and notify ([a7a27aa](https://github.com/limrun-inc/typescript-sdk/commit/a7a27aa8d3f58cd00213d88a4d41d3f477a80d83))


### Bug Fixes

* **cli:** read pbcopy stdin once, --json for defaults and notify ([a30b63c](https://github.com/limrun-inc/typescript-sdk/commit/a30b63c2ccb1bf9d040276d95c0c09e9838ed8a2))


### Chores

* **cli:** bump version to 0.35.2 for snapshot flags ([2f83200](https://github.com/limrun-inc/typescript-sdk/commit/2f832008a6c5250c2082abf99ae1dde69ce84ebf))


### Refactors

* **cli:** share one simctl runner across clipboard, defaults and notify ([4fa4433](https://github.com/limrun-inc/typescript-sdk/commit/4fa443329d5baf692fb856f40cdb3c0e8ec402f3))

## [0.55.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.54.0...v0.55.0) (2026-09-28)


### Features

* add Xcode snapshot interfaces with cache compatibility ([5f55e8b](https://github.com/limrun-inc/typescript-sdk/commit/5f55e8b664af4bd5ae4db9fcaa2498eefec2e86c))


### Bug Fixes

* **cli:** attach supplied simulator before lim run builds ([5a4ac2b](https://github.com/limrun-inc/typescript-sdk/commit/5a4ac2bd2afbe0ca99bd3953bb81398841f357b5))
* **cli:** attach supplied simulator before lim run builds ([2dfe622](https://github.com/limrun-inc/typescript-sdk/commit/2dfe6222372b335ea2042c262fc0596733094cc9))


### Chores

* **cli:** bump version to 0.35.0 on @limrun/api 0.54.0 ([0f9aac6](https://github.com/limrun-inc/typescript-sdk/commit/0f9aac65d6bbeec18788c58cfc6b7fd0d0a74cb5))
* **cli:** bump version to 0.35.1 ([cccac5a](https://github.com/limrun-inc/typescript-sdk/commit/cccac5a3eb3c2c71bba3fbc3137bb5b37a450355))
* **cli:** omit documentation update ([8bde1b7](https://github.com/limrun-inc/typescript-sdk/commit/8bde1b7a0442a53b5425430b7ca00bb9fd546a60))
* **cli:** remove run regression tests ([23b7e8c](https://github.com/limrun-inc/typescript-sdk/commit/23b7e8ca6fda082d4b19ac89851a766fcfa9ea2f))

## [0.54.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.53.1...v0.54.0) (2026-09-27)


### ⚠ BREAKING CHANGES

* **cli:** drop the embedded Xcode sandbox of paired iOS instances
* **api:** optional instance token, streamToken, embedded Xcode sandbox removed

### Features

* **api:** optional instance token, streamToken, embedded Xcode sandbox removed ([c6a91d8](https://github.com/limrun-inc/typescript-sdk/commit/c6a91d8409972596659b45f32c36d1be5ac38f7a))
* **cli:** drop the embedded Xcode sandbox of paired iOS instances ([ad811c3](https://github.com/limrun-inc/typescript-sdk/commit/ad811c3629b20ba4dc8704b863f02b078d008930))
* **ios:** inspect destination tunnels like Android ([c7d71e0](https://github.com/limrun-inc/typescript-sdk/commit/c7d71e0d05c23b1e12e28e5f01614d608d976d8f))


### Bug Fixes

* **cli:** accept detached iOS tunnels with inspection and reject --ttl without --persist ([1033ac7](https://github.com/limrun-inc/typescript-sdk/commit/1033ac7c2acb407d245179d81d1b94a9cee4420f))
* **cli:** keep the token check local so the CLI runs on the published SDK ([5155484](https://github.com/limrun-inc/typescript-sdk/commit/515548475f3774cb4dca6747597d9755972983cb))
* **cli:** print the relaunch hint once in foreground tunnels ([e339b91](https://github.com/limrun-inc/typescript-sdk/commit/e339b91af29c5034f14f2cb67e6585dc71374f36))
* **cli:** session start and ios maestro explain a record read without its token ([b7bacef](https://github.com/limrun-inc/typescript-sdk/commit/b7baceffabf9db7fbe2004c0531ac7cb5bbfb6b5))
* **tunnel:** hint that apps connected before the tunnel need a relaunch ([cf59ae4](https://github.com/limrun-inc/typescript-sdk/commit/cf59ae453b10b537cc494e6132dfdbfde0fedb0e))


### Refactors

* **cli:** drop checks and wrappers the paired iOS path left behind ([1240f50](https://github.com/limrun-inc/typescript-sdk/commit/1240f5031ad637d014918f94100ded100d6a01a9))
* **cli:** share the tunnel inspection status line and context type ([051e49a](https://github.com/limrun-inc/typescript-sdk/commit/051e49a2dd2190969a6ff20098731e372934b27e))
* **tunnel:** share the instance clients' tunnel options and defaults ([4a3900d](https://github.com/limrun-inc/typescript-sdk/commit/4a3900d35a5cc9fda2617cbd94e33d5cfa22c1a4))

## [0.53.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.53.0...v0.53.1) (2026-09-25)


### Bug Fixes

* **ui:** end Duo fold at incoming frame geometry ([e6b4131](https://github.com/limrun-inc/typescript-sdk/commit/e6b4131ce9804836656db18d07ab871a80a8e3e9))


### Chores

* **cli:** bump version to 0.34.0 on @limrun/api 0.53.0 ([5a99e23](https://github.com/limrun-inc/typescript-sdk/commit/5a99e230fe0c6e7111b633e1e7da297ac669508c))
* **ui:** bump version to 0.17.0-rc.3 ([28f4272](https://github.com/limrun-inc/typescript-sdk/commit/28f4272751fddaf59aa8da62ba392490597f1296))

## [0.53.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.52.0...v0.53.0) (2026-09-23)


### Features

* **api:** expose channel on XcodeInfo and accept major.minor in setXcode ([6922ecc](https://github.com/limrun-inc/typescript-sdk/commit/6922ecc6db38a1aba803028fcf54b13ca0b94245))

## [0.52.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.51.1...v0.52.0) (2026-09-21)


### Features

* add iPhone Duo SDK, 2D/3D viewer, and CLI controls ([1bef25f](https://github.com/limrun-inc/typescript-sdk/commit/1bef25f65c92d48d0ee8159e4b85ef6111e8cc0a))
* add native iPhone Duo controls and interactive 3D frame ([d0d4849](https://github.com/limrun-inc/typescript-sdk/commit/d0d484973cd91eacc813a7eca38b02a8c23d0fec))
* complete Duo CLI controls and prepare RC publishing ([850fdcf](https://github.com/limrun-inc/typescript-sdk/commit/850fdcf658d7c0dfbb5855f41fc139e0080abf78))


### Bug Fixes

* **ui:** honor frameless mode for iPhone Duo ([4c3060c](https://github.com/limrun-inc/typescript-sdk/commit/4c3060cf81dbd50d2983162a33ec346a16505f0b))


### Chores

* prepare CLI 0.34.0-rc.1 with Duo SDK ([4ab9bcc](https://github.com/limrun-inc/typescript-sdk/commit/4ab9bccb6d6389ee8c174189da97dab05325d8eb))
* prepare SDK 0.52.0-rc.1 ([04e9251](https://github.com/limrun-inc/typescript-sdk/commit/04e9251a4c6f78fa60e370b184a61ea205b65603))
* prepare UI 0.17.0-rc.1 ([4fc3d30](https://github.com/limrun-inc/typescript-sdk/commit/4fc3d305805aca8a56c5efefa06e628ac8c7bf15))

## [0.51.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.51.0...v0.51.1) (2026-09-18)


### Bug Fixes

* **deps:** fetch tsc-multi from the limrun-inc mirror ([a6e9da7](https://github.com/limrun-inc/typescript-sdk/commit/a6e9da7ae76d7d7edc85e6a9e710a0eb62acb66c))


### Chores

* drop dead Stainless codegen plumbing ([a4570f5](https://github.com/limrun-inc/typescript-sdk/commit/a4570f552d97b349342b443055d334bac1148fb3))

## 0.51.0 (2026-09-15)

Full Changelog: [v0.50.1...v0.51.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.50.1...v0.51.0)

### Features

* **cli:** add standalone Gradle source sync with watch mode ([eeb208b](https://github.com/limrun-inc/typescript-sdk/commit/eeb208bc08c3efd8622614606017465c356bd88f))


### Chores

* keep Gradle sync PR focused on implementation ([7411aa6](https://github.com/limrun-inc/typescript-sdk/commit/7411aa6769e542865ce28f1982494a6a6f086dd2))


### Documentation

* keep Gradle sync usage concise ([e1285d2](https://github.com/limrun-inc/typescript-sdk/commit/e1285d24c6ac269c2d87b1292f533f0a649218b7))

## 0.50.1 (2026-09-15)

Full Changelog: [v0.50.0...v0.50.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.50.0...v0.50.1)

### Chores

* **cli:** bump version to 0.33.0 ([4cbdd18](https://github.com/limrun-inc/typescript-sdk/commit/4cbdd189aaebf8fec556d320317ac510a7d7a963))
* update SDK consumers to @limrun/api 0.50.0 ([7b8f8d2](https://github.com/limrun-inc/typescript-sdk/commit/7b8f8d2d520b54b4cc198ea6f6f06828502a3eaf))

## 0.50.0 (2026-09-15)

Full Changelog: [v0.49.3...v0.50.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.49.3...v0.50.0)

### Features

* **cli:** select Xcode sandbox tools with mise ([#427](https://github.com/limrun-inc/typescript-sdk/issues/427)) ([0bce8a0](https://github.com/limrun-inc/typescript-sdk/commit/0bce8a07a23c1177c4d5ae1065fe75a76341e1c3))


### Bug Fixes

* **sync:** honor user ignores before force-includes ([#426](https://github.com/limrun-inc/typescript-sdk/issues/426)) ([d2f2e87](https://github.com/limrun-inc/typescript-sdk/commit/d2f2e878b240d1f231d5a14dcb4ee28e9b5478a5))


### Build System

* **deps:** bump js-yaml from 4.3.1 to 4.3.2 in /packages/apple-auth ([#418](https://github.com/limrun-inc/typescript-sdk/issues/418)) ([33702d0](https://github.com/limrun-inc/typescript-sdk/commit/33702d0e8c287afe5eb3debe0d6a50ff84ac01e3))

## 0.49.3 (2026-09-05)

Full Changelog: [v0.49.2...v0.49.3](https://github.com/limrun-inc/typescript-sdk/compare/v0.49.2...v0.49.3)

### Features

* **cli:** add Windows x64/arm64 binaries and DotSlash entries ([7a33a0a](https://github.com/limrun-inc/typescript-sdk/commit/7a33a0a06d653584a7afb6eefae68d4f46aa824b))
* **cli:** distribute lim via DotSlash ([f94cf8a](https://github.com/limrun-inc/typescript-sdk/commit/f94cf8a50533c61c076969508f68c27912c156e0))
* **cli:** ship xz-compressed binaries ([f6686c6](https://github.com/limrun-inc/typescript-sdk/commit/f6686c6aaa65c5aef698753047b54d7103a971f9))


### Bug Fixes

* **ci:** anchor dotslash asset regexes at the name start ([2952480](https://github.com/limrun-inc/typescript-sdk/commit/29524802b0b25e42cf883842b1cb26153758e982))
* **ci:** pin lim release target and drop latest badge ([f6708ea](https://github.com/limrun-inc/typescript-sdk/commit/f6708ea3329c5975e2b9c11675e0b7fff378aebb))
* **ci:** pin npm to 11.x for oclif pack ([538d277](https://github.com/limrun-inc/typescript-sdk/commit/538d277fd3081f4bfac76f3d43dd8bb9283e875d))
* **ci:** skip npm publish for already-published versions ([13a3fe8](https://github.com/limrun-inc/typescript-sdk/commit/13a3fe85ab330163616bd28e8fdc53bea632e247))


### Chores

* **ci:** drop release flag comment ([3d132a5](https://github.com/limrun-inc/typescript-sdk/commit/3d132a5618481783cfe0ff34ed94a2f334c7f480))


### Build System

* **deps:** bump fast-uri from 3.1.5 to 3.1.7 in /packages/apple-auth ([174d2fc](https://github.com/limrun-inc/typescript-sdk/commit/174d2fcc39cf268bf97c70020ea9af0e657bb390))
* **deps:** bump fast-uri in /examples/ios-with-xcode ([e347ef9](https://github.com/limrun-inc/typescript-sdk/commit/e347ef9eec7b49efed1b66920c873be08edeeb91))
* **deps:** bump fast-uri to 3.1.7 and qs to 6.16.0 across lockfiles ([46c1eb0](https://github.com/limrun-inc/typescript-sdk/commit/46c1eb0f17edb6cd5720230b89b3bf0239f7b235))
* **deps:** bump qs in /examples/publish-to-stores/backend ([36ebf70](https://github.com/limrun-inc/typescript-sdk/commit/36ebf7035f10e2625741c0e326d8621a9d4221a3))

## 0.49.2 (2026-09-03)

Full Changelog: [v0.49.1...v0.49.2](https://github.com/limrun-inc/typescript-sdk/compare/v0.49.1...v0.49.2)

## 0.49.1 (2026-09-03)

Full Changelog: [v0.49.0...v0.49.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.49.0...v0.49.1)

## 0.49.0 (2026-08-29)

Full Changelog: [v0.48.4...v0.49.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.48.4...v0.49.0)

## 0.48.4 (2026-08-28)

Full Changelog: [v0.48.3...v0.48.4](https://github.com/limrun-inc/typescript-sdk/compare/v0.48.3...v0.48.4)

## 0.48.3 (2026-08-26)

Full Changelog: [v0.48.2...v0.48.3](https://github.com/limrun-inc/typescript-sdk/compare/v0.48.2...v0.48.3)

## 0.48.2 (2026-08-25)

Full Changelog: [v0.48.1...v0.48.2](https://github.com/limrun-inc/typescript-sdk/compare/v0.48.1...v0.48.2)

## 0.48.1 (2026-08-24)

Full Changelog: [v0.48.0...v0.48.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.48.0...v0.48.1)

## 0.48.0 (2026-08-24)

Full Changelog: [v0.47.2...v0.48.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.47.2...v0.48.0)

### Features

* **cli:** add Android OS version flag ([a9a4bcd](https://github.com/limrun-inc/typescript-sdk/commit/a9a4bcd2ec7f37442be14ed4f60892c238071ba5))


### Documentation

* **android:** list supported OS versions ([1351d69](https://github.com/limrun-inc/typescript-sdk/commit/1351d695067b5086b92eda80f5b4475248a8e394))

## 0.47.2 (2026-08-23)

Full Changelog: [v0.47.1...v0.47.2](https://github.com/limrun-inc/typescript-sdk/compare/v0.47.1...v0.47.2)

## 0.47.1 (2026-08-22)

Full Changelog: [v0.47.0...v0.47.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.47.0...v0.47.1)

## 0.47.0 (2026-08-22)

Full Changelog: [v0.46.14...v0.47.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.46.14...v0.47.0)

### Features

* add TTL to build-product uploads in xcode and gradle builds ([1a30be3](https://github.com/limrun-inc/typescript-sdk/commit/1a30be388e1ebe7788757f610373ef10f562b6f7))
* **cli:** add --upload-product-name to pin the built .app name ([21cf8db](https://github.com/limrun-inc/typescript-sdk/commit/21cf8db82dd5a6819ebd1eb06384c5b169a68219))
* **cli:** add ios attach-xcode command ([99f45c1](https://github.com/limrun-inc/typescript-sdk/commit/99f45c128e3d07ffa5c227ee745c09196d2b2221))
* **cli:** rename --upload-product-name to --artifact-name with full .app filename ([687ae22](https://github.com/limrun-inc/typescript-sdk/commit/687ae226462325639aee7ec4859ac343e47ef022))
* **cli:** replace paired iOS+Xcode creation with separate create and attach ([f59d07c](https://github.com/limrun-inc/typescript-sdk/commit/f59d07c3db24e504c8f9a43bfb086f5f5821509b))


### Bug Fixes

* **cli:** attach a simulator to the recorded Xcode target instead of recreating ([9735972](https://github.com/limrun-inc/typescript-sdk/commit/9735972bffb8dc22f1e60b86b22b2d9568f00154))
* **cli:** carry create flags to sibling instances and reap them on attach failure ([4e3e69e](https://github.com/limrun-inc/typescript-sdk/commit/4e3e69e8981be558c20a10420e34cbd737f6c35e))
* **cli:** delete the attach-orphaned instance unconditionally ([ebdc2a3](https://github.com/limrun-inc/typescript-sdk/commit/ebdc2a3f4b265960bd796155900563599a3c218e))
* **cli:** gate attach-failure cleanup on exact pre-existing ids, not timestamps ([37732e8](https://github.com/limrun-inc/typescript-sdk/commit/37732e89ac9494c7cdb337da666967c9f0429c02))
* **cli:** honor --no-create when attaching a simulator to the last target ([e1aa725](https://github.com/limrun-inc/typescript-sdk/commit/e1aa725836a680a57f26034ee6926c09afd46dda))
* **cli:** honor --no-create when attaching a simulator to the last target ([a8a83a9](https://github.com/limrun-inc/typescript-sdk/commit/a8a83a9526183f26fd4b8b554f696cd4cad57afb))
* **cli:** never delete reused instances on attach failure, keep sim timeout off builds ([6bd15b8](https://github.com/limrun-inc/typescript-sdk/commit/6bd15b8386a155d6483ecd13df8404bfe44a990f))

## 0.46.14 (2026-08-17)

Full Changelog: [v0.46.13...v0.46.14](https://github.com/limrun-inc/typescript-sdk/compare/v0.46.13...v0.46.14)

### Features

* **cli:** let xcode attach-simulator run without an API key ([179a687](https://github.com/limrun-inc/typescript-sdk/commit/179a687ac3deb226234649666d4118796ef8d802))
* **ios:** list files in simulator containers ([46fe85c](https://github.com/limrun-inc/typescript-sdk/commit/46fe85c62fc0db94af110341391d904340ba1595))


### Bug Fixes

* **cli:** kill timed-out daemon child and detect dead spawn-lock holders ([6b1b4b6](https://github.com/limrun-inc/typescript-sdk/commit/6b1b4b672b7dfc4e65769ecf8d9ca0b2049ffc4f))
* **cli:** make daemon spawn race-free and readiness pid-aware ([8169937](https://github.com/limrun-inc/typescript-sdk/commit/8169937e70a28d707f10205bed3cba3562c3a818))


### Styles

* **cli:** format daemon.ts with prettier ([4d1d7e7](https://github.com/limrun-inc/typescript-sdk/commit/4d1d7e7d2a48372f97c2145048238b0728c2933f))

## 0.46.13 (2026-08-14)

Full Changelog: [v0.46.12...v0.46.13](https://github.com/limrun-inc/typescript-sdk/compare/v0.46.12...v0.46.13)

## 0.46.12 (2026-08-14)

Full Changelog: [v0.46.11...v0.46.12](https://github.com/limrun-inc/typescript-sdk/compare/v0.46.11...v0.46.12)

## 0.46.11 (2026-08-14)

Full Changelog: [v0.46.10...v0.46.11](https://github.com/limrun-inc/typescript-sdk/compare/v0.46.10...v0.46.11)

## 0.46.10 (2026-08-13)

Full Changelog: [v0.46.9...v0.46.10](https://github.com/limrun-inc/typescript-sdk/compare/v0.46.9...v0.46.10)

## 0.46.9 (2026-08-12)

Full Changelog: [v0.46.8...v0.46.9](https://github.com/limrun-inc/typescript-sdk/compare/v0.46.8...v0.46.9)

## 0.46.8 (2026-08-12)

Full Changelog: [v0.46.7...v0.46.8](https://github.com/limrun-inc/typescript-sdk/compare/v0.46.7...v0.46.8)

## 0.46.7 (2026-08-11)

Full Changelog: [v0.46.6...v0.46.7](https://github.com/limrun-inc/typescript-sdk/compare/v0.46.6...v0.46.7)

## 0.46.6 (2026-08-08)

Full Changelog: [v0.46.5...v0.46.6](https://github.com/limrun-inc/typescript-sdk/compare/v0.46.5...v0.46.6)

## 0.46.5 (2026-08-07)

Full Changelog: [v0.46.4...v0.46.5](https://github.com/limrun-inc/typescript-sdk/compare/v0.46.4...v0.46.5)

## 0.46.4 (2026-08-07)

Full Changelog: [v0.46.3...v0.46.4](https://github.com/limrun-inc/typescript-sdk/compare/v0.46.3...v0.46.4)

## 0.46.3 (2026-08-06)

Full Changelog: [v0.46.2...v0.46.3](https://github.com/limrun-inc/typescript-sdk/compare/v0.46.2...v0.46.3)

## 0.46.2 (2026-08-06)

Full Changelog: [v0.46.1...v0.46.2](https://github.com/limrun-inc/typescript-sdk/compare/v0.46.1...v0.46.2)

## 0.46.1 (2026-08-05)

Full Changelog: [v0.46.0...v0.46.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.46.0...v0.46.1)

### Features

* **api:** add gradle to stainless config as well ([def53f0](https://github.com/limrun-inc/typescript-sdk/commit/def53f031fa6316dea3424848b96fe0c45c5795f))
* **api:** expose Xcode cloud signing options ([2b2dec8](https://github.com/limrun-inc/typescript-sdk/commit/2b2dec8065d43bd08725c9be652a071e9bdf70a4))

## 0.46.0 (2026-08-04)

Full Changelog: [v0.45.5...v0.46.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.45.5...v0.46.0)

### Features

* **api:** add jurisdiction ([564bd16](https://github.com/limrun-inc/typescript-sdk/commit/564bd16ac579b6416e8d788d2449923185a0c8bd))

## 0.45.5 (2026-07-30)

Full Changelog: [v0.45.4...v0.45.5](https://github.com/limrun-inc/typescript-sdk/compare/v0.45.4...v0.45.5)

## 0.45.4 (2026-07-30)

Full Changelog: [v0.45.3...v0.45.4](https://github.com/limrun-inc/typescript-sdk/compare/v0.45.3...v0.45.4)

## 0.45.3 (2026-07-28)

Full Changelog: [v0.45.2...v0.45.3](https://github.com/limrun-inc/typescript-sdk/compare/v0.45.2...v0.45.3)

## 0.45.2 (2026-07-27)

Full Changelog: [v0.45.1...v0.45.2](https://github.com/limrun-inc/typescript-sdk/compare/v0.45.1...v0.45.2)

### Styles

* format merged publishing example ([5160217](https://github.com/limrun-inc/typescript-sdk/commit/5160217061f4c5b203baf5d80a732fabae2472e8))

## 0.45.1 (2026-07-25)

Full Changelog: [v0.45.0...v0.45.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.45.0...v0.45.1)

## 0.45.0 (2026-07-24)

Full Changelog: [v0.44.1...v0.45.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.44.1...v0.45.0)

### Features

* **api:** add gradleInstances.listBuildLogs ([99f69b3](https://github.com/limrun-inc/typescript-sdk/commit/99f69b3d7c3c3d64b111cdfd92aac6dc0a51fbf5))


### Refactors

* **api:** share the build-log record shape across daemons ([ca9e062](https://github.com/limrun-inc/typescript-sdk/commit/ca9e0624e980aa59ad961001f7e94c908f10afd6))

## 0.44.1 (2026-07-23)

Full Changelog: [v0.44.0...v0.44.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.44.0...v0.44.1)

## 0.44.0 (2026-07-23)

Full Changelog: [v0.43.1...v0.44.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.43.1...v0.44.0)

### Features

* **api:** add scoped tokens to stainless config ([97e2365](https://github.com/limrun-inc/typescript-sdk/commit/97e23652ba275ab77b1ed46f70517c525713a388))
* **api:** fix stainless models for scoped tokens ([4038158](https://github.com/limrun-inc/typescript-sdk/commit/403815839ced6922a9a87ff7c4b5916aa133df0e))
* **api:** scoped tokens desc fix ([e87ea81](https://github.com/limrun-inc/typescript-sdk/commit/e87ea81a8ec323c9f63bdc97f0aabfecd4523338))

## 0.43.1 (2026-07-20)

Full Changelog: [v0.43.0...v0.43.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.43.0...v0.43.1)

### Chores

* apply prettier formatting ([4bf75f0](https://github.com/limrun-inc/typescript-sdk/commit/4bf75f04c268ef85e47499eee509b2546eb87155))

## 0.43.0 (2026-07-19)

Full Changelog: [v0.42.2...v0.43.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.42.2...v0.43.0)

### Features

* **stlc:** configurable CI runner and private-production-repo support in workflow templates ([8386daa](https://github.com/limrun-inc/typescript-sdk/commit/8386daa153ad643f2fb19bfe228cf8cbb5fc5217))

## 0.42.2 (2026-07-17)

Full Changelog: [v0.42.1...v0.42.2](https://github.com/limrun-inc/typescript-sdk/compare/v0.42.1...v0.42.2)

## 0.42.1 (2026-07-17)

Full Changelog: [v0.42.0...v0.42.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.42.0...v0.42.1)

## 0.42.0 (2026-07-17)

Full Changelog: [v0.41.1...v0.42.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.41.1...v0.42.0)

### Features

* **api,cli:** gradle build sandboxes ([f990245](https://github.com/limrun-inc/typescript-sdk/commit/f99024569d5f8a4bb3f0e2f5d7dd6a39dffdc952))

## 0.41.1 (2026-07-15)

Full Changelog: [v0.41.0...v0.41.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.41.0...v0.41.1)

## 0.41.0 (2026-07-15)

Full Changelog: [v0.40.1...v0.41.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.40.1...v0.41.0)

### Features

* **api:** manual updates ([2e2f029](https://github.com/limrun-inc/typescript-sdk/commit/2e2f0294f3165fff906261fa18f8d58daceefaf3))

## 0.40.1 (2026-07-14)

Full Changelog: [v0.40.0...v0.40.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.40.0...v0.40.1)

## 0.40.0 (2026-07-13)

Full Changelog: [v0.39.8...v0.40.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.39.8...v0.40.0)

### Features

* **api:** ios add forceBundleId ([a6c22a0](https://github.com/limrun-inc/typescript-sdk/commit/a6c22a056b093ffb9316ba2326d7134ae4f8cb0f))


### Bug Fixes

* **ci:** bump @arethetypeswrong/cli to ^0.18.0 and run CI workflows on Node 24 ([722c87f](https://github.com/limrun-inc/typescript-sdk/commit/722c87febac166192ee4bf376e09bed33802898b))

## 0.39.8 (2026-07-11)

Full Changelog: [v0.39.7...v0.39.8](https://github.com/limrun-inc/typescript-sdk/compare/v0.39.7...v0.39.8)

## 0.39.7 (2026-07-10)

Full Changelog: [v0.39.6...v0.39.7](https://github.com/limrun-inc/typescript-sdk/compare/v0.39.6...v0.39.7)

## 0.39.6 (2026-07-10)

Full Changelog: [v0.39.5...v0.39.6](https://github.com/limrun-inc/typescript-sdk/compare/v0.39.5...v0.39.6)

## 0.39.5 (2026-07-10)

Full Changelog: [v0.39.4...v0.39.5](https://github.com/limrun-inc/typescript-sdk/compare/v0.39.4...v0.39.5)

## 0.39.4 (2026-07-10)

Full Changelog: [v0.39.3...v0.39.4](https://github.com/limrun-inc/typescript-sdk/compare/v0.39.3...v0.39.4)

## 0.39.3 (2026-07-10)

Full Changelog: [v0.39.2...v0.39.3](https://github.com/limrun-inc/typescript-sdk/compare/v0.39.2...v0.39.3)

## 0.39.2 (2026-07-10)

Full Changelog: [v0.39.1...v0.39.2](https://github.com/limrun-inc/typescript-sdk/compare/v0.39.1...v0.39.2)

## 0.39.1 (2026-07-09)

Full Changelog: [v0.39.0...v0.39.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.39.0...v0.39.1)

## 0.39.0 (2026-07-09)

Full Changelog: [v0.38.0...v0.39.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.38.0...v0.39.0)

## 0.38.0 (2026-07-07)

Full Changelog: [v0.37.2...v0.38.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.37.2...v0.38.0)

### Features

* **api:** manual updates ([a8a18ec](https://github.com/limrun-inc/typescript-sdk/commit/a8a18ec8c41311e4f361c3843c74b8b72c231400))
* **cli:** rbe upload subcommand and -auto-upload watcher ([a3e5705](https://github.com/limrun-inc/typescript-sdk/commit/a3e57053670ac3a17faa24c6022fe0656c3fe245))


### Bug Fixes

* **cli:** address review findings on the auto-upload watcher ([3aa4935](https://github.com/limrun-inc/typescript-sdk/commit/3aa4935b58371d27bececf6316d170d5f74b60c1))
* **cli:** bound the shutdown wait for an in-flight auto-upload ([db3b48a](https://github.com/limrun-inc/typescript-sdk/commit/db3b48a0e2dc325f97634475c991f6b209bb3de7))
* **cli:** drop the presigned download URL from rbe upload's terminal output ([b23bc15](https://github.com/limrun-inc/typescript-sdk/commit/b23bc15d30b375370fde7f8064e6bd97ade382ae))
* **cli:** harden rbe upload targeting and watcher discovery gaps ([10106ae](https://github.com/limrun-inc/typescript-sdk/commit/10106ae74dac9cd3e47d0271165e4ab5fc644eab))
* **cli:** re-attempt a failed auto-upload on later polls, bounded per build ([bdc0f7b](https://github.com/limrun-inc/typescript-sdk/commit/bdc0f7b376da150b93c9160cfde6708d99e098c4))
* **cli:** require instanceId in the pidfile before uploading ([86f6a97](https://github.com/limrun-inc/typescript-sdk/commit/86f6a979e554ae179bdd0bf1ab5cf3d93512bbba))
* **cli:** validate --auto-upload before the serve branch ([ff76fad](https://github.com/limrun-inc/typescript-sdk/commit/ff76fadd298fdefb6fde27fca7aab159195e4989))


### Refactors

* **cli:** rebuild the auto-upload watcher on the recent-builds view ([327a3e3](https://github.com/limrun-inc/typescript-sdk/commit/327a3e3da3edd3773ed24bfae4c279f596a22ae7))

## 0.37.2 (2026-07-05)

Full Changelog: [v0.37.1...v0.37.2](https://github.com/limrun-inc/typescript-sdk/compare/v0.37.1...v0.37.2)

## 0.37.1 (2026-07-03)

Full Changelog: [v0.37.0...v0.37.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.37.0...v0.37.1)

## 0.37.0 (2026-07-03)

Full Changelog: [v0.36.1...v0.37.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.36.1...v0.37.0)

### Features

* **xcode:** getRecentRbeBuilds for polling build-end discovery ([8414bba](https://github.com/limrun-inc/typescript-sdk/commit/8414bba4c08cf509525a0906fd459a182faebc4c))

## 0.36.1 (2026-07-03)

Full Changelog: [v0.36.0...v0.36.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.36.0...v0.36.1)

## 0.36.0 (2026-07-03)

Full Changelog: [v0.35.0...v0.36.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.35.0...v0.36.0)

### Features

* **xcode:** RBE build-watch primitives for auto-upload ([d7a1816](https://github.com/limrun-inc/typescript-sdk/commit/d7a181686b84f25fcf6c61bce09305d1bfc0d013))

## 0.35.0 (2026-07-03)

Full Changelog: [v0.34.0...v0.35.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.34.0...v0.35.0)

### Features

* **xcode:** RBE workspace/session helpers in the SDK and uploadLatestRbeBuild ([fdfb7b0](https://github.com/limrun-inc/typescript-sdk/commit/fdfb7b03010a38e129691aba97789a77887fdf2d))


### Refactors

* **xcode:** apply cleanup review to the RBE upload surface ([ae34cb9](https://github.com/limrun-inc/typescript-sdk/commit/ae34cb9d40bc9f689a0cf231f1e474bafefcfbe6))

## 0.34.0 (2026-07-01)

Full Changelog: [v0.33.5...v0.34.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.33.5...v0.34.0)

### Features

* **api:** add analytics api ([335336d](https://github.com/limrun-inc/typescript-sdk/commit/335336d3e012f8803f6d0934090d8bf92902cc65))
* **api:** analytics api, make platform enum ([93a1985](https://github.com/limrun-inc/typescript-sdk/commit/93a19859ef2979529d19d662750c9c00bf44ff7c))
* **api:** fix indentation ([ee62b89](https://github.com/limrun-inc/typescript-sdk/commit/ee62b89bff99baa1e40f2814153f447871d2776e))
* **api:** simplify the models for analytics endpoint ([2e44e71](https://github.com/limrun-inc/typescript-sdk/commit/2e44e712fd93f9da9f6f087a931dfc670c43f9b1))


### Chores

* bump cli version ([e118520](https://github.com/limrun-inc/typescript-sdk/commit/e1185205c3e42696cfb8ea46b0448881b65d70fa))

## 0.33.5 (2026-07-01)

Full Changelog: [v0.33.4...v0.33.5](https://github.com/limrun-inc/typescript-sdk/compare/v0.33.4...v0.33.5)

### Chores

* bump cli version ([f419424](https://github.com/limrun-inc/typescript-sdk/commit/f41942496fc7dff31fa5815b41aaf5b62c8ac5a2))

## 0.33.4 (2026-06-30)

Full Changelog: [v0.33.3...v0.33.4](https://github.com/limrun-inc/typescript-sdk/compare/v0.33.3...v0.33.4)

### Chores

* bump cli version ([c55384c](https://github.com/limrun-inc/typescript-sdk/commit/c55384c32b5c3c4a1ddd08087f3dd729aec6bccc))
* bump cli version ([668e3e0](https://github.com/limrun-inc/typescript-sdk/commit/668e3e09252e5c3408a98db8b3141724bd521687))

## 0.33.3 (2026-06-23)

Full Changelog: [v0.33.2...v0.33.3](https://github.com/limrun-inc/typescript-sdk/compare/v0.33.2...v0.33.3)

## 0.33.2 (2026-06-21)

Full Changelog: [v0.33.1...v0.33.2](https://github.com/limrun-inc/typescript-sdk/compare/v0.33.1...v0.33.2)

### Chores

* bump cli version ([1f1d81e](https://github.com/limrun-inc/typescript-sdk/commit/1f1d81e2117d2646ab0fdac09837728c69c7b09e))

## 0.33.1 (2026-06-18)

Full Changelog: [v0.33.0...v0.33.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.33.0...v0.33.1)

## 0.33.0 (2026-06-18)

Full Changelog: [v0.32.0...v0.33.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.32.0...v0.33.0)

### Features

* **api:** update to latest main ([ebe0f33](https://github.com/limrun-inc/typescript-sdk/commit/ebe0f33acf0ff41dbf0f574d07fe6d05d0017d45))

## 0.32.0 (2026-06-17)

Full Changelog: [v0.31.4...v0.32.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.31.4...v0.32.0)

### Features

* **api:** add version to android playwright ([398f27a](https://github.com/limrun-inc/typescript-sdk/commit/398f27a38226067775adc030231173932a921c41))


### Chores

* bump cli version and deps with vulns ([c9562cb](https://github.com/limrun-inc/typescript-sdk/commit/c9562cb6e318b433acda39aa3f34324179a8fc43))
* helper script for local cli changes ([37670de](https://github.com/limrun-inc/typescript-sdk/commit/37670deaa2e78c4a12d78a7fcab70dedd451638b))

## 0.31.4 (2026-06-17)

Full Changelog: [v0.31.3...v0.31.4](https://github.com/limrun-inc/typescript-sdk/compare/v0.31.3...v0.31.4)

### Bug Fixes

* **client:** send content-type header for requests with an omitted optional body ([55ae1cf](https://github.com/limrun-inc/typescript-sdk/commit/55ae1cf65d75e76408bd3ac71d4a13777cd1e0e4))


### Chores

* bump cli version ([8835307](https://github.com/limrun-inc/typescript-sdk/commit/88353073492be97f536304fc32f7895524d5abb9))

## 0.31.3 (2026-06-11)

Full Changelog: [v0.31.2...v0.31.3](https://github.com/limrun-inc/typescript-sdk/compare/v0.31.2...v0.31.3)

### Chores

* bump cli version ([1983796](https://github.com/limrun-inc/typescript-sdk/commit/19837961fef9d021f68f83b1332ea11b3cf7c60d))

## 0.31.2 (2026-06-09)

Full Changelog: [v0.31.1...v0.31.2](https://github.com/limrun-inc/typescript-sdk/compare/v0.31.1...v0.31.2)

### Chores

* bump cli version ([556bd22](https://github.com/limrun-inc/typescript-sdk/commit/556bd22ef59dd480015db5cc9c35f2d224d7741d))

## 0.31.1 (2026-06-09)

Full Changelog: [v0.31.0...v0.31.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.31.0...v0.31.1)

## 0.31.0 (2026-06-08)

Full Changelog: [v0.30.0...v0.31.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.30.0...v0.31.0)

### Features

* **cli:** add lim xcode rbe for Bazel remote execution ([0eed8c0](https://github.com/limrun-inc/typescript-sdk/commit/0eed8c0854c5f7fd34cea43e06fc6fa69c031868))
* **cli:** generate the Bazel remote-execution config from the fleet Xcode version ([201505f](https://github.com/limrun-inc/typescript-sdk/commit/201505fd17c2278581ae1a65495f3c3f4e187b2f))
* **sdk:** add RBE start, stop, status and tunnel helpers to XcodeClient ([cc111bf](https://github.com/limrun-inc/typescript-sdk/commit/cc111bf9cc8842a752e833159c2c406ca74b3d39))
* **sdk:** expose the fleet Xcode version in RbeStatus ([a281583](https://github.com/limrun-inc/typescript-sdk/commit/a281583228765b1d4881a12e601d276fd061f1a0))


### Bug Fixes

* **cli:** drop stray --xcode flag from ios create install example ([1d90afd](https://github.com/limrun-inc/typescript-sdk/commit/1d90afd415c8193118672d2945aae0c82d23c3a7))
* **cli:** retry transient gateway errors when starting the RBE stack ([8b7c949](https://github.com/limrun-inc/typescript-sdk/commit/8b7c9490aee6e50f864b5c5ce8f0c8895d4d1464))


### Chores

* fix prettier formatting in cli files ([5be3f1c](https://github.com/limrun-inc/typescript-sdk/commit/5be3f1c8749c86c63fddae9199e4db05482a7ca4))

## 0.30.0 (2026-06-03)

Full Changelog: [v0.29.0...v0.30.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.29.0...v0.30.0)

### Features

* add buildSettings to xcode build ([f974459](https://github.com/limrun-inc/typescript-sdk/commit/f974459d3bb6b3cf8b4c54f3ef068a6820560662))


### Styles

* prettier format app config test ([a140a48](https://github.com/limrun-inc/typescript-sdk/commit/a140a482cdcdf0033cbdd83ff33ccd6213e7a539))

## 0.29.0 (2026-06-01)

Full Changelog: [v0.28.10...v0.29.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.28.10...v0.29.0)

### Bug Fixes

* clarify ios create attach timing ([1c331e7](https://github.com/limrun-inc/typescript-sdk/commit/1c331e73797b02e6480b685881a39a8fc919d9f2))
* clear owned sandbox xcode cache ([036c2d1](https://github.com/limrun-inc/typescript-sdk/commit/036c2d19e45e1c2c2b8905eb69acbdcde42bcd2d))
* remember sandbox xcode targets ([fd58f0b](https://github.com/limrun-inc/typescript-sdk/commit/fd58f0be5003c6eec001e747bea78872fa7d420c))

## 0.28.10 (2026-05-29)

Full Changelog: [v0.28.9...v0.28.10](https://github.com/limrun-inc/typescript-sdk/compare/v0.28.9...v0.28.10)

### Bug Fixes

* release SDK target recovery fixes ([be403a7](https://github.com/limrun-inc/typescript-sdk/commit/be403a7e2daeb6f753702ec66d0b4ff4984dd7c4))
* restore SDK release metadata ([a11d875](https://github.com/limrun-inc/typescript-sdk/commit/a11d875fdac7e2986f69cd191e6cba8cbafbb2c8))

## 0.28.9 (2026-05-29)

Full Changelog: [v0.28.8...v0.28.9](https://github.com/limrun-inc/typescript-sdk/compare/v0.28.8...v0.28.9)

## 0.28.8 (2026-05-28)

Full Changelog: [v0.28.7...v0.28.8](https://github.com/limrun-inc/typescript-sdk/compare/v0.28.7...v0.28.8)

### Bug Fixes

* **typescript:** upgrade tsc-multi so that it works with Node 26 ([dae0c33](https://github.com/limrun-inc/typescript-sdk/commit/dae0c3380d016fd439b6a842889ef5b934838cd8))


### Chores

* **internal:** codegen related update ([b891012](https://github.com/limrun-inc/typescript-sdk/commit/b891012ece5778311d95b608527c6e3c75ec397c))
* **tests:** remove redundant File import ([db4f07f](https://github.com/limrun-inc/typescript-sdk/commit/db4f07f6aad4b23fdfc5198f6baec833d8d8e930))

## 0.28.7 (2026-05-18)

Full Changelog: [v0.28.6...v0.28.7](https://github.com/limrun-inc/typescript-sdk/compare/v0.28.6...v0.28.7)

## 0.28.6 (2026-05-17)

Full Changelog: [v0.28.5...v0.28.6](https://github.com/limrun-inc/typescript-sdk/compare/v0.28.5...v0.28.6)

## 0.28.5 (2026-05-14)

Full Changelog: [v0.28.4...v0.28.5](https://github.com/limrun-inc/typescript-sdk/compare/v0.28.4...v0.28.5)

### Bug Fixes

* **cli:** preserve skills install json field ([9fd55ea](https://github.com/limrun-inc/typescript-sdk/commit/9fd55ea708fedd96694c02f01c959add7527dffc))
* **detox:** Expo prompt quote variants and launchApp test typing ([bcc106b](https://github.com/limrun-inc/typescript-sdk/commit/bcc106b0d7c810261da3b3548b38a3be332b2bb2))
* **detox:** screenshot client reuse, version helper module, CLI dup rationale ([c3d84b9](https://github.com/limrun-inc/typescript-sdk/commit/c3d84b9ceadf1c6d1ce9c6c83ad81217becbd54a))


### Chores

* prettier-format android/get.ts to unblock CI lint ([0c6ea0f](https://github.com/limrun-inc/typescript-sdk/commit/0c6ea0fb89b8359741092696aea4093734f44dec))


### Documentation

* clarify reverse tunnel protocol scope ([42b7211](https://github.com/limrun-inc/typescript-sdk/commit/42b7211a5f1b6d18e3c304afc9568731d2b5fb16))
* trim detox example readme and Detox skill ([3571542](https://github.com/limrun-inc/typescript-sdk/commit/357154238ca7fe21b465010fe81f1b77d8c6f431))

## 0.28.4 (2026-05-10)

Full Changelog: [v0.28.3...v0.28.4](https://github.com/limrun-inc/typescript-sdk/compare/v0.28.3...v0.28.4)

### Chores

* **format:** run eslint and prettier separately ([86f4f5d](https://github.com/limrun-inc/typescript-sdk/commit/86f4f5d441f6308ceff34f6e5bdf89a622b54fa1))
* redact api-key headers in debug logs ([ff9f823](https://github.com/limrun-inc/typescript-sdk/commit/ff9f823c37d437e4fc10fb1d47e1605448c7ce77))

## 0.28.3 (2026-04-28)

Full Changelog: [v0.28.2...v0.28.3](https://github.com/limrun-inc/typescript-sdk/compare/v0.28.2...v0.28.3)

## 0.28.2 (2026-04-28)

Full Changelog: [v0.28.1...v0.28.2](https://github.com/limrun-inc/typescript-sdk/compare/v0.28.1...v0.28.2)

### Features

* support setting headers via env ([f2bfccf](https://github.com/limrun-inc/typescript-sdk/commit/f2bfccfd52816f7a7c6443158f39e1113bab556c))


### Chores

* **internal:** codegen related update ([1422a24](https://github.com/limrun-inc/typescript-sdk/commit/1422a24814866373598f5bd848f109c447c83aaf))

## 0.28.1 (2026-04-27)

Full Changelog: [v0.28.0...v0.28.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.28.0...v0.28.1)

## 0.28.0 (2026-04-24)

Full Changelog: [v0.27.1...v0.28.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.27.1...v0.28.0)

### Features

* **api:** manual updates ([509ede1](https://github.com/limrun-inc/typescript-sdk/commit/509ede16abf5e223fcee5772b9e5d9c9b4534701))

## 0.27.1 (2026-04-23)

Full Changelog: [v0.27.0...v0.27.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.27.0...v0.27.1)

### Chores

* **internal:** more robust bootstrap script ([605ce35](https://github.com/limrun-inc/typescript-sdk/commit/605ce35a6018c78a1cffebd0e3ae82d2f7afc24e))

## 0.27.0 (2026-04-22)

Full Changelog: [v0.26.1...v0.27.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.26.1...v0.27.0)

### Features

* **api:** add xcode build logs and signedStreamUrl ([2532adf](https://github.com/limrun-inc/typescript-sdk/commit/2532adf659b7d4bc29347d7be19873a136c31a47))

## 0.26.1 (2026-04-21)

Full Changelog: [v0.26.0...v0.26.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.26.0...v0.26.1)

## 0.26.0 (2026-04-18)

Full Changelog: [v0.25.2...v0.26.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.25.2...v0.26.0)

## 0.25.2 (2026-04-17)

Full Changelog: [v0.25.1...v0.25.2](https://github.com/limrun-inc/typescript-sdk/compare/v0.25.1...v0.25.2)

## 0.25.1 (2026-04-17)

Full Changelog: [v0.25.0...v0.25.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.25.0...v0.25.1)

## 0.25.0 (2026-04-17)

Full Changelog: [v0.24.5...v0.25.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.24.5...v0.25.0)

## 0.24.5 (2026-04-16)

Full Changelog: [v0.24.4...v0.24.5](https://github.com/limrun-inc/typescript-sdk/compare/v0.24.4...v0.24.5)

## 0.24.4 (2026-04-15)

Full Changelog: [v0.24.3...v0.24.4](https://github.com/limrun-inc/typescript-sdk/compare/v0.24.3...v0.24.4)

## 0.24.3 (2026-04-13)

Full Changelog: [v0.24.2...v0.24.3](https://github.com/limrun-inc/typescript-sdk/compare/v0.24.2...v0.24.3)

### Chores

* **internal:** codegen related update ([753da70](https://github.com/limrun-inc/typescript-sdk/commit/753da70098ac06452e766e85013917288988deaf))

## 0.24.2 (2026-04-11)

Full Changelog: [v0.24.1...v0.24.2](https://github.com/limrun-inc/typescript-sdk/compare/v0.24.1...v0.24.2)

## 0.24.1 (2026-04-11)

Full Changelog: [v0.24.0...v0.24.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.24.0...v0.24.1)

## 0.24.0 (2026-04-10)

Full Changelog: [v0.23.2...v0.24.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.23.2...v0.24.0)

### Features

* **api:** add apiUrl to android ([1eb1937](https://github.com/limrun-inc/typescript-sdk/commit/1eb19377c3ea5c9faac73674a52be8e72a9418d5))
* **api:** add xcode instances endpoints ([6e9c659](https://github.com/limrun-inc/typescript-sdk/commit/6e9c659a60df434d5deea04e60d0fb854b1d138f))
* **api:** fix model name for xcode_instance in stainless config ([2643293](https://github.com/limrun-inc/typescript-sdk/commit/2643293d19d660345aa1c47b5450407ba01a12e3))
* **api:** update stainless config for xcode_instances resource ([2ec760f](https://github.com/limrun-inc/typescript-sdk/commit/2ec760fb6a96afab102b879876fbc9cee48b8f49))


### Chores

* **internal:** codegen related update ([5eb602c](https://github.com/limrun-inc/typescript-sdk/commit/5eb602c31ddc62c0121426d2031cef31a54670c6))

## 0.23.2 (2026-04-07)

Full Changelog: [v0.23.1...v0.23.2](https://github.com/limrun-inc/typescript-sdk/compare/v0.23.1...v0.23.2)

## 0.23.1 (2026-04-06)

Full Changelog: [v0.23.0...v0.23.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.23.0...v0.23.1)

## 0.23.0 (2026-04-05)

Full Changelog: [v0.22.2...v0.23.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.22.2...v0.23.0)

## 0.22.2 (2026-03-31)

Full Changelog: [v0.22.1...v0.22.2](https://github.com/limrun-inc/typescript-sdk/compare/v0.22.1...v0.22.2)

## 0.22.1 (2026-03-31)

Full Changelog: [v0.22.0...v0.22.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.22.0...v0.22.1)

## 0.22.0 (2026-03-29)

Full Changelog: [v0.21.0...v0.22.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.21.0...v0.22.0)

### Features

* **api:** add spec.model to ios creation api ([9ed9e0d](https://github.com/limrun-inc/typescript-sdk/commit/9ed9e0d8c3279f0696d397480395b1c559b51617))


### Chores

* **ci:** skip lint on metadata-only changes ([d4da783](https://github.com/limrun-inc/typescript-sdk/commit/d4da7831e47d6248dd61895c34b7271f786cd3ba))
* **internal:** codegen related update ([c3d1a27](https://github.com/limrun-inc/typescript-sdk/commit/c3d1a27d8a638d2b19c283468fa2ce485cd65652))
* **internal:** update gitignore ([303c5a5](https://github.com/limrun-inc/typescript-sdk/commit/303c5a59bd44a985528fa4319ff2eceb2c1bea33))

## 0.21.0 (2026-03-20)

Full Changelog: [v0.20.3...v0.21.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.20.3...v0.21.0)

### Features

* **api:** add status.mcpUrl to android ([73070e8](https://github.com/limrun-inc/typescript-sdk/commit/73070e8fc8bde58cc89dce7b47c8e7f215b9fa1f))


### Bug Fixes

* **client:** preserve URL params already embedded in path ([c44d6a0](https://github.com/limrun-inc/typescript-sdk/commit/c44d6a01116ec6b24f8910d94bc82c6eff9bdfca))
* **docs/contributing:** correct pnpm link command ([a660b0b](https://github.com/limrun-inc/typescript-sdk/commit/a660b0be357aaad6f3c6501a99e9db45894b6aaf))


### Chores

* **ci:** skip uploading artifacts on stainless-internal branches ([8d06568](https://github.com/limrun-inc/typescript-sdk/commit/8d06568cc33163bde031a928cccbde77cc41bdce))
* **internal/client:** fix form-urlencoded requests ([1a0b3dc](https://github.com/limrun-inc/typescript-sdk/commit/1a0b3dc8388afb62fed4f9c96ae8d18a563e8298))
* **internal:** codegen related update ([47531fb](https://github.com/limrun-inc/typescript-sdk/commit/47531fb7c9a2d4332e898302312a62b1f9156eed))
* **internal:** move stringifyQuery implementation to internal function ([39532ba](https://github.com/limrun-inc/typescript-sdk/commit/39532ba1eed8100e69571e7cca2b7a7ce30df2c6))
* **internal:** remove mock server code ([357c0d5](https://github.com/limrun-inc/typescript-sdk/commit/357c0d595db37491700acca5d4d8cb48b11ad760))
* **internal:** tweak CI branches ([9d772d1](https://github.com/limrun-inc/typescript-sdk/commit/9d772d1866f6d0a0bf9710190d3dc3cebbb61588))
* **internal:** update dependencies to address dependabot vulnerabilities ([ee6848d](https://github.com/limrun-inc/typescript-sdk/commit/ee6848da62e0ad9a770a2c7195a4b12eb31c0eb5))
* update mock server docs ([07ef3d5](https://github.com/limrun-inc/typescript-sdk/commit/07ef3d58d34884ae7b30f4c6f286a5a51dcedfd7))

## 0.20.3 (2026-02-15)

Full Changelog: [v0.20.2...v0.20.3](https://github.com/limrun-inc/typescript-sdk/compare/v0.20.2...v0.20.3)

## 0.20.2 (2026-02-15)

Full Changelog: [v0.20.1...v0.20.2](https://github.com/limrun-inc/typescript-sdk/compare/v0.20.1...v0.20.2)

### Chores

* **internal:** avoid type checking errors with ts-reset ([0e11f26](https://github.com/limrun-inc/typescript-sdk/commit/0e11f2628ecd76d8bc1f65bc1a3b4782bc290cbe))

## 0.20.1 (2026-02-06)

Full Changelog: [v0.20.0...v0.20.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.20.0...v0.20.1)

### Bug Fixes

* **client:** avoid removing abort listener too early ([a8dd2e2](https://github.com/limrun-inc/typescript-sdk/commit/a8dd2e2a012e53853084291cc49bbad351c4c28e))


### Chores

* **internal:** fix pagination internals not accepting option promises ([8007b8a](https://github.com/limrun-inc/typescript-sdk/commit/8007b8a713e672f06c4cf3e37d9d971643ba6fe6))

## 0.20.0 (2026-02-05)

Full Changelog: [v0.19.3...v0.20.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.19.3...v0.20.0)

### Bug Fixes

* **client:** avoid memory leak with abort signals ([6fb27b3](https://github.com/limrun-inc/typescript-sdk/commit/6fb27b34798983b05b825b37bf6e08be3810e032))


### Chores

* **ci:** upgrade `actions/github-script` ([d797e19](https://github.com/limrun-inc/typescript-sdk/commit/d797e19986dd929a766b59ece6f3d98d47a0c7ce))
* **client:** do not parse responses with empty content-length ([8c2c71e](https://github.com/limrun-inc/typescript-sdk/commit/8c2c71e97e5f32111bc6c1a29a093f005598b218))
* **client:** restructure abort controller binding ([687f38b](https://github.com/limrun-inc/typescript-sdk/commit/687f38bf7ea69467b85253c4e9aab8204437006d))

## 0.19.3 (2026-01-23)

Full Changelog: [v0.19.2...v0.19.3](https://github.com/limrun-inc/typescript-sdk/compare/v0.19.2...v0.19.3)

## 0.19.2 (2026-01-21)

Full Changelog: [v0.19.1...v0.19.2](https://github.com/limrun-inc/typescript-sdk/compare/v0.19.1...v0.19.2)

### Features

* **api:** add ios sandbox properties and app store for assets ([aea41c4](https://github.com/limrun-inc/typescript-sdk/commit/aea41c421c9e082494c1e7b8d2def7de5974eda1))


### Chores

* **internal:** update `actions/checkout` version ([1db5e18](https://github.com/limrun-inc/typescript-sdk/commit/1db5e181c4d4ae748c0d0588403939a6b1233737))

## 0.19.1 (2026-01-16)

Full Changelog: [v0.19.0...v0.19.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.19.0...v0.19.1)

## 0.19.0 (2026-01-16)

Full Changelog: [v0.18.3...v0.19.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.18.3...v0.19.0)

### Chores

* fix typo in descriptions ([44e45d6](https://github.com/limrun-inc/typescript-sdk/commit/44e45d66651ac606e308de2f910e98e2872708d4))
* **internal:** upgrade babel, qs, js-yaml ([f6ebf0c](https://github.com/limrun-inc/typescript-sdk/commit/f6ebf0c6aed2199cc404bf52853b10018b17b6b1))

## 0.18.3 (2026-01-07)

Full Changelog: [v0.18.2...v0.18.3](https://github.com/limrun-inc/typescript-sdk/compare/v0.18.2...v0.18.3)

### Features

* **api:** add displayName to asset ([e641747](https://github.com/limrun-inc/typescript-sdk/commit/e6417478ea5e6e21005ebce9b28466fb11a880d2))
* **api:** add optional os field to assets ([4b24ab8](https://github.com/limrun-inc/typescript-sdk/commit/4b24ab8c8eefc9ba1c7050ca2f2dc0534d8d2a81))


### Chores

* break long lines in snippets into multiline ([3ce0f46](https://github.com/limrun-inc/typescript-sdk/commit/3ce0f46875d62a9b285d4c2ddf797728381a1604))

## 0.18.2 (2025-12-24)

Full Changelog: [v0.18.1...v0.18.2](https://github.com/limrun-inc/typescript-sdk/compare/v0.18.1...v0.18.2)

## 0.18.1 (2025-12-22)

Full Changelog: [v0.18.0...v0.18.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.18.0...v0.18.1)

### Features

* **api:** increase timeout to 5 minutes since big app installations may take longer than a minute ([00455d8](https://github.com/limrun-inc/typescript-sdk/commit/00455d8af6b4518729450faa1221570d7e8c41e6))

## 0.18.0 (2025-12-20)

Full Changelog: [v0.17.5...v0.18.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.17.5...v0.18.0)

### Documentation

* add more examples ([4e62598](https://github.com/limrun-inc/typescript-sdk/commit/4e6259834d441af4d23b59ce43f00c1f91b544b2))

## 0.17.5 (2025-12-18)

Full Changelog: [v0.17.4...v0.17.5](https://github.com/limrun-inc/typescript-sdk/compare/v0.17.4...v0.17.5)

### Features

* **api:** add status.mcpUrl for ios ([d19a102](https://github.com/limrun-inc/typescript-sdk/commit/d19a102ea6ec8c4745352671f41f7bbfbdf449f7))

## 0.17.4 (2025-12-15)

Full Changelog: [v0.17.3...v0.17.4](https://github.com/limrun-inc/typescript-sdk/compare/v0.17.3...v0.17.4)

## 0.17.3 (2025-12-15)

Full Changelog: [v0.17.2...v0.17.3](https://github.com/limrun-inc/typescript-sdk/compare/v0.17.2...v0.17.3)

### Features

* **api:** add the optional errorMessage field in status ([efc1f1d](https://github.com/limrun-inc/typescript-sdk/commit/efc1f1d06bd04a0df9694f52220d3ff4faac493d))

## 0.17.2 (2025-12-14)

Full Changelog: [v0.17.1...v0.17.2](https://github.com/limrun-inc/typescript-sdk/compare/v0.17.1...v0.17.2)

## 0.17.1 (2025-12-13)

Full Changelog: [v0.17.0...v0.17.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.17.0...v0.17.1)

## 0.17.0 (2025-12-13)

Full Changelog: [v0.16.2...v0.17.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.16.2...v0.17.0)

## 0.16.2 (2025-12-06)

Full Changelog: [v0.16.1...v0.16.2](https://github.com/limrun-inc/typescript-sdk/compare/v0.16.1...v0.16.2)

### Features

* **api:** manual updates ([5d26261](https://github.com/limrun-inc/typescript-sdk/commit/5d26261c64ed1a04222159254962b7215f82f374))

## 0.16.1 (2025-12-06)

Full Changelog: [v0.16.0...v0.16.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.16.0...v0.16.1)

### Bug Fixes

* **mcp:** correct code tool API endpoint ([280763d](https://github.com/limrun-inc/typescript-sdk/commit/280763d64aa3c2c0e615be1a3472f9b3f3d96221))
* **mcp:** return correct lines on typescript errors ([12b83c8](https://github.com/limrun-inc/typescript-sdk/commit/12b83c805cfc763c4b13c7cda65f79b6afc50d12))


### Chores

* **client:** fix logger property type ([19a857f](https://github.com/limrun-inc/typescript-sdk/commit/19a857f714f069ace7c3066a0efad5bc18cca3f4))
* **internal:** codegen related update ([f71b1a5](https://github.com/limrun-inc/typescript-sdk/commit/f71b1a546aca5ea7a99c9803831242b7307c6063))
* **internal:** codegen related update ([1c4a97e](https://github.com/limrun-inc/typescript-sdk/commit/1c4a97ef324ac5772b3495da6ba9ef7b455370bd))
* **internal:** upgrade eslint ([5d64880](https://github.com/limrun-inc/typescript-sdk/commit/5d648803e7d79d067bd54e32980c4898959cb530))

## 0.16.0 (2025-11-27)

Full Changelog: [v0.15.0...v0.16.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.15.0...v0.16.0)

### Features

* **api:** add asset type configuration with chrome flag ([48537a6](https://github.com/limrun-inc/typescript-sdk/commit/48537a65190fbe7f1be6eb5c9af04b7de375eaab))
* **api:** make chromeFlag enum with supported value ([b733a0d](https://github.com/limrun-inc/typescript-sdk/commit/b733a0dcbd38827e263746cfb133f2bdf0533813))

## 0.15.0 (2025-11-24)

Full Changelog: [v0.14.0...v0.15.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.14.0...v0.15.0)

### Features

* **api:** add android sandbox api ([5009870](https://github.com/limrun-inc/typescript-sdk/commit/500987045220fff0e65807712ba99143253a6753))
* **api:** manual updates ([b982736](https://github.com/limrun-inc/typescript-sdk/commit/b98273685d2d4e024524011c51f318ba1f58659c))

## 0.14.0 (2025-11-11)

Full Changelog: [v0.13.2...v0.14.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.13.2...v0.14.0)

### Features

* **api:** update to use LIM_API_KEY instead of LIM_TOKEN ([aeeaf11](https://github.com/limrun-inc/typescript-sdk/commit/aeeaf11638e19df8577fca16b9452c8311c93219))

## 0.13.2 (2025-11-11)

Full Changelog: [v0.13.1...v0.13.2](https://github.com/limrun-inc/typescript-sdk/compare/v0.13.1...v0.13.2)

## 0.13.1 (2025-11-08)

Full Changelog: [v0.13.0...v0.13.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.13.0...v0.13.1)

### Features

* **api:** add assetId as asset source kind ([2ed40d5](https://github.com/limrun-inc/typescript-sdk/commit/2ed40d5d05ea21abbbd4198c3a01442a7c3886e1))
* **api:** add reuseIfExists to creation endpoint ([146628a](https://github.com/limrun-inc/typescript-sdk/commit/146628a4f6d66b4adf51d719392f865b00e52fb2))
* **api:** update comment ([4cccda8](https://github.com/limrun-inc/typescript-sdk/commit/4cccda8fa709402fc601b241df7baaa7673a7846))

## 0.13.0 (2025-11-07)

Full Changelog: [v0.12.0...v0.13.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.12.0...v0.13.0)

### Features

* **api:** add comma-separated state for multi-state listings ([2e7024b](https://github.com/limrun-inc/typescript-sdk/commit/2e7024bf3836565602181289d33aaeb1f6c1d77a))
* **api:** add pagination for ios instances and assets as well ([364555a](https://github.com/limrun-inc/typescript-sdk/commit/364555aa052c35bbdf74fc02fa65ab312ea60d18))
* **api:** add pagination to asset spec ([d19a0e8](https://github.com/limrun-inc/typescript-sdk/commit/d19a0e8c2ea128ef883f5ceef1adf69a945b9108))
* **api:** disable pagination for assets ([5b172d6](https://github.com/limrun-inc/typescript-sdk/commit/5b172d665f2d43d93364aeb0d98117d9b8637cdb))
* **api:** enable pagination for android_instances ([dec7487](https://github.com/limrun-inc/typescript-sdk/commit/dec74876e38c0d458af78f269a967ae71d3180ce))
* **api:** manual updates ([554c926](https://github.com/limrun-inc/typescript-sdk/commit/554c9262da9fe552e7257d7e7b44e4d116d35d82))
* **api:** manual updates ([24bfb68](https://github.com/limrun-inc/typescript-sdk/commit/24bfb687d407fc834260952b8fac06675b2336d7))
* **api:** move pagination prop to openapi ([13d900e](https://github.com/limrun-inc/typescript-sdk/commit/13d900e6bffe06eae9253e0248a3f895a32f316c))
* **api:** regenerate new pagination fields ([3df097b](https://github.com/limrun-inc/typescript-sdk/commit/3df097b6ee6b0695d55ebd521012becc2f2fdfd9))

## 0.12.0 (2025-11-05)

Full Changelog: [v0.11.0...v0.12.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.11.0...v0.12.0)

### Features

* **api:** add asset deletion endpoint ([d91d4ce](https://github.com/limrun-inc/typescript-sdk/commit/d91d4cebf3418673c04a47425d2bc447c827f520))
* **api:** add ios port-forward endpoint url to return type ([12d241b](https://github.com/limrun-inc/typescript-sdk/commit/12d241b117685eacdae89f2685e5cd233e50e188))
* **api:** add launchMode to iOS asset object ([b91904b](https://github.com/limrun-inc/typescript-sdk/commit/b91904b652dbb9f4db4efc223384ca1505cfc5f2))
* **api:** add the assigned state to both android and ios instance states ([4873126](https://github.com/limrun-inc/typescript-sdk/commit/487312644b0347134df139d0241d3518e109a7c9))

## 0.11.0 (2025-10-29)

Full Changelog: [v0.10.0...v0.11.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.10.0...v0.11.0)

### Features

* **api:** add explicit pagination fields ([0ef01e4](https://github.com/limrun-inc/typescript-sdk/commit/0ef01e41a5045b71803ce06344a5e523a143ec84))
* **api:** add os version clue ([5de52ba](https://github.com/limrun-inc/typescript-sdk/commit/5de52badad2747ea639059c9322578a61963fd53))
* **api:** limit pagination only to limit parameter temporarily ([22bb8df](https://github.com/limrun-inc/typescript-sdk/commit/22bb8dfcfd7f8b45ad486e6f40c867b356148f84))
* **api:** manual updates ([1c35996](https://github.com/limrun-inc/typescript-sdk/commit/1c359962d5e6f4e17405424e05ada2593acb88bf))
* **api:** manual updates ([adffa6b](https://github.com/limrun-inc/typescript-sdk/commit/adffa6b5e55140160f00526beac63f6beed1f909))
* **api:** os version description to show possible values ([c95641a](https://github.com/limrun-inc/typescript-sdk/commit/c95641af56f22bcde865e039bf42c33430cd2b05))
* **api:** osVersion clue is available only in Android yet ([d47a69e](https://github.com/limrun-inc/typescript-sdk/commit/d47a69e902a1aa15665babb30c0774f17cf53b7a))
* **api:** remaining pieces of pagionation removed temporarily ([37cf996](https://github.com/limrun-inc/typescript-sdk/commit/37cf99607223641ed256852547c6df160001205b))
* **api:** update assets and ios_instances endpoints with pagination ([e800d0b](https://github.com/limrun-inc/typescript-sdk/commit/e800d0b9ef46ca1b3831228eed4345172f2f6438))
* **api:** update stainless schema for pagination ([d931de9](https://github.com/limrun-inc/typescript-sdk/commit/d931de908d95d363b3ddaee65a1dcf7823926f59))

## 0.10.0 (2025-10-07)

Full Changelog: [v0.9.0...v0.10.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.9.0...v0.10.0)

### Features

* **api:** add the new multiple apk installation options ([b1a4673](https://github.com/limrun-inc/typescript-sdk/commit/b1a4673f84bbc9ed4de55a8a458ad7ea9e9eda0e))
* **api:** mark public urls as required ([a92c622](https://github.com/limrun-inc/typescript-sdk/commit/a92c622bb1a0a1d929158dad399f1e5b6e04c734))
* **api:** revert api change ([67d8bac](https://github.com/limrun-inc/typescript-sdk/commit/67d8bac803a1dc79983e3a30e7c67aca00358098))


### Performance Improvements

* faster formatting ([e7a022f](https://github.com/limrun-inc/typescript-sdk/commit/e7a022fd1e84f3bf92b196d44164a6ee6a135a91))


### Chores

* do not install brew dependencies in ./scripts/bootstrap by default ([a543831](https://github.com/limrun-inc/typescript-sdk/commit/a543831fd8915896f3b6565864ba460003a65d9d))
* **internal:** codegen related update ([c5f3153](https://github.com/limrun-inc/typescript-sdk/commit/c5f3153c2c83b31f0aa26b491a461b60b4e73762))
* **internal:** fix incremental formatting in some cases ([0043015](https://github.com/limrun-inc/typescript-sdk/commit/00430153b9be1a8325e6cacfa9df044f5e46a129))
* **internal:** ignore .eslintcache ([4339876](https://github.com/limrun-inc/typescript-sdk/commit/433987662250c855eb8b9db9d2de5311ef3625d4))
* **internal:** remove .eslintcache ([97d80ff](https://github.com/limrun-inc/typescript-sdk/commit/97d80ff1fe59b16bbbf20b4be0398ad7a5b91c88))
* **internal:** remove deprecated `compilerOptions.baseUrl` from tsconfig.json ([55ca245](https://github.com/limrun-inc/typescript-sdk/commit/55ca2453910e5efb7852ca9fbe8db464bcf02797))
* **internal:** use npm pack for build uploads ([a081b33](https://github.com/limrun-inc/typescript-sdk/commit/a081b33aa80cf91addb1286d365955c3911020ec))
* **jsdoc:** fix [@link](https://github.com/link) annotations to refer only to parts of the package‘s public interface ([cb76432](https://github.com/limrun-inc/typescript-sdk/commit/cb764327f88eab2b87e0adf784e43df2461add02))

## 0.9.0 (2025-09-13)

Full Changelog: [v0.8.1...v0.9.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.8.1...v0.9.0)

### Features

* **api:** manual updates ([36880d1](https://github.com/limrun-inc/typescript-sdk/commit/36880d1793fbb6de43013d2891c069aa941a0641))
* **api:** manual updates ([2b613d4](https://github.com/limrun-inc/typescript-sdk/commit/2b613d4fcafeb69a77b8ef5edbe0eafea96ad615))

## 0.8.1 (2025-09-11)

Full Changelog: [v0.8.0...v0.8.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.8.0...v0.8.1)

### Features

* **api:** remove md5filter from list assets ([e34b33e](https://github.com/limrun-inc/typescript-sdk/commit/e34b33eb60bb37e557a4d898dfc073427fc8acd8))


### Chores

* **examples:** update to the latest @limrun/api ([4a24195](https://github.com/limrun-inc/typescript-sdk/commit/4a241955518cd9ae68bd9859e83958cb01447138))

## 0.8.0 (2025-09-09)

Full Changelog: [v0.7.0...v0.8.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.7.0...v0.8.0)

### Bug Fixes

* coerce nullable values to undefined ([0b8c51a](https://github.com/limrun-inc/typescript-sdk/commit/0b8c51a581fe97fcc9c2cd7016a3cceee0700d67))


### Chores

* **api:** fix linter issues ([9b65c4f](https://github.com/limrun-inc/typescript-sdk/commit/9b65c4f773a08bd85f23fdcbf2c6e2ae727d7a08))
* **examples:** update to the latest @limrun/api ([a7e513e](https://github.com/limrun-inc/typescript-sdk/commit/a7e513e29c8948109dc0e2cb00d15a030e2cb7a3))
* **tests:** fix the import to be compatible ([40f7fab](https://github.com/limrun-inc/typescript-sdk/commit/40f7fabcf473c28b1a711a8ea524624a3a982e21))

## 0.7.0 (2025-09-08)

Full Changelog: [v0.6.2...v0.7.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.6.2...v0.7.0)

### Features

* **api:** add helper for getOrCreate to use stable labels for creation ([67d5704](https://github.com/limrun-inc/typescript-sdk/commit/67d5704040efe16725e2ade021f03787c570a417))


### Chores

* **examples:** update to the latest @limrun/api ([dc06023](https://github.com/limrun-inc/typescript-sdk/commit/dc0602334afe8af257312ae5cfbd6a3710ec4872))

## 0.6.2 (2025-09-08)

Full Changelog: [v0.6.1...v0.6.2](https://github.com/limrun-inc/typescript-sdk/compare/v0.6.1...v0.6.2)

### Chores

* update SDK settings ([3073047](https://github.com/limrun-inc/typescript-sdk/commit/3073047142a387364e14634af10ebceb0fe6503e))

## 0.6.1 (2025-09-08)

Full Changelog: [v0.6.0...v0.6.1](https://github.com/limrun-inc/typescript-sdk/compare/v0.6.0...v0.6.1)

### Chores

* fix release-doctor ([9bc31f0](https://github.com/limrun-inc/typescript-sdk/commit/9bc31f06380c83f0acaf0fbd0d6a7924ec521b5b))

## 0.6.0 (2025-09-08)

Full Changelog: [v0.2.0...v0.6.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.2.0...v0.6.0)

### Features

* **examples:** add tunnel example ([e174066](https://github.com/limrun-inc/typescript-sdk/commit/e174066fd66892daf58a9c9769ca41d7e3eb618f))
* **examples:** update frontend and backend to include scheduling clue ([178be4b](https://github.com/limrun-inc/typescript-sdk/commit/178be4b4e9f4e683977e17a53bb7668c0b96645f))
* **github:** add workflow to publish ui package ([e8ff97f](https://github.com/limrun-inc/typescript-sdk/commit/e8ff97fd4105a67a0e044520c062056a0939709f))


### Chores

* lint issues ([2647181](https://github.com/limrun-inc/typescript-sdk/commit/26471818e3fdbb5d9a1604cb1bd66e92aa5685dd))
* lint issues ([7c1af79](https://github.com/limrun-inc/typescript-sdk/commit/7c1af79f1c9bbcaa5a7cda911178549a81a95754))

## 0.2.0 (2025-09-08)

Full Changelog: [v0.1.0...v0.2.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.1.0...v0.2.0)

### Features

* **api:** rename retrieve to get ([4b83931](https://github.com/limrun-inc/typescript-sdk/commit/4b83931741aa63ad47bd6937635c0ec28a63c763))

## 0.1.0 (2025-09-08)

Full Changelog: [v0.0.1...v0.1.0](https://github.com/limrun-inc/typescript-sdk/compare/v0.0.1...v0.1.0)

### Features

* **all:** add ui package and a full-stack example ([df431cf](https://github.com/limrun-inc/typescript-sdk/commit/df431cfc1da64b6720ef9c37b43e8267c8adf378))
* **api:** add typescript ([5854b21](https://github.com/limrun-inc/typescript-sdk/commit/5854b2103275c329f16e71076d3d351b0e3a6f1a))
* **tunnel:** add a separate package for tunnel ([db0bca7](https://github.com/limrun-inc/typescript-sdk/commit/db0bca77d5ce7187b55932be06d742dca7d224fd))
* **tunnel:** merge tunnel into helpers ([423aca4](https://github.com/limrun-inc/typescript-sdk/commit/423aca4097855c0951f191621a4306d27617fc30))


### Chores

* configure new SDK language ([c3f866c](https://github.com/limrun-inc/typescript-sdk/commit/c3f866cf68d0b38c563e468829cda6b5696e5969))
* lint issues ([24ad8a6](https://github.com/limrun-inc/typescript-sdk/commit/24ad8a6bf638cfadb9814b917b1ce850cdcab218))
* update SDK settings ([4cbc8cd](https://github.com/limrun-inc/typescript-sdk/commit/4cbc8cd834e79b91452d19c7a1b813d1da5d94cf))
