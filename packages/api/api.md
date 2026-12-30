# AndroidInstances

Types:

- <code><a href="./src/resources/android-instances.ts">AndroidInstance</a></code>
- <code><a href="./src/resources/session-artifacts.ts">SessionArtifact</a></code>
- <code><a href="./src/resources/session-artifacts.ts">SessionLogLine</a></code>
- <code><a href="./src/resources/session-artifacts.ts">SessionEvent</a></code>

Methods:

- <code title="post /v1/android_instances">client.androidInstances.<a href="./src/resources/android-instances.ts">create</a>({ ...params }) -> AndroidInstance</code>
- <code title="get /v1/android_instances">client.androidInstances.<a href="./src/resources/android-instances.ts">list</a>({ ...params }) -> AndroidInstancesItems</code>
- <code title="delete /v1/android_instances/{id}">client.androidInstances.<a href="./src/resources/android-instances.ts">delete</a>(id) -> void</code>
- <code title="get /v1/android_instances/{id}">client.androidInstances.<a href="./src/resources/android-instances.ts">get</a>(id) -> AndroidInstance</code>
- <code title="get /v1/android_instances/{id}/session_artifacts">client.androidInstances.<a href="./src/resources/android-instances-helpers.ts">listSessionArtifacts</a>(id, kind?) -> SessionArtifact[]</code>
- <code title="get /v1/android_instances/{id}/session_artifacts?kind=recording">client.androidInstances.<a href="./src/resources/android-instances-helpers.ts">listRecordings</a>(id) -> SessionArtifact[]</code>
- <code title="get /v1/android_instances/{id}/session_artifacts?kind=appLog">client.androidInstances.<a href="./src/resources/android-instances-helpers.ts">listAppLogs</a>(id) -> SessionArtifact[]</code>
- <code title="get /v1/android_instances/{id}/session_artifacts?kind=eventLog">client.androidInstances.<a href="./src/resources/android-instances-helpers.ts">listEvents</a>(id) -> SessionArtifact[]</code>

# Assets

Types:

- <code><a href="./src/resources/assets.ts">Asset</a></code>
- <code><a href="./src/resources/assets.ts">AssetListResponse</a></code>
- <code><a href="./src/resources/assets.ts">AssetGetOrCreateResponse</a></code>

Methods:

- <code title="get /v1/assets">client.assets.<a href="./src/resources/assets.ts">list</a>({ ...params }) -> AssetListResponse</code>
- <code title="delete /v1/assets/{assetId}">client.assets.<a href="./src/resources/assets.ts">delete</a>(assetID) -> void</code>
- <code title="get /v1/assets/{assetId}">client.assets.<a href="./src/resources/assets.ts">get</a>(assetID, { ...params }) -> Asset</code>
- <code title="put /v1/assets">client.assets.<a href="./src/resources/assets.ts">getOrCreate</a>({ ...params }) -> AssetGetOrCreateResponse</code>

# IosInstances

Types:

- <code><a href="./src/resources/ios-instances.ts">IosInstance</a></code>
- <code><a href="./src/resources/session-artifacts.ts">SessionArtifact</a></code>
- <code><a href="./src/resources/session-artifacts.ts">SessionLogLine</a></code>
- <code><a href="./src/resources/session-artifacts.ts">SessionEvent</a></code>

Methods:

- <code title="post /v1/ios_instances">client.iosInstances.<a href="./src/resources/ios-instances.ts">create</a>({ ...params }) -> IosInstance</code>
- <code title="get /v1/ios_instances">client.iosInstances.<a href="./src/resources/ios-instances.ts">list</a>({ ...params }) -> IosInstancesItems</code>
- <code title="delete /v1/ios_instances/{id}">client.iosInstances.<a href="./src/resources/ios-instances.ts">delete</a>(id) -> void</code>
- <code title="get /v1/ios_instances/{id}">client.iosInstances.<a href="./src/resources/ios-instances.ts">get</a>(id) -> IosInstance</code>
- <code title="get /v1/ios_instances/{id}/session_artifacts">client.iosInstances.<a href="./src/resources/ios-instances-helpers.ts">listSessionArtifacts</a>(id, kind?) -> SessionArtifact[]</code>
- <code title="get /v1/ios_instances/{id}/session_artifacts?kind=recording">client.iosInstances.<a href="./src/resources/ios-instances-helpers.ts">listRecordings</a>(id) -> SessionArtifact[]</code>
- <code title="get /v1/ios_instances/{id}/session_artifacts?kind=appLog">client.iosInstances.<a href="./src/resources/ios-instances-helpers.ts">listAppLogs</a>(id) -> SessionArtifact[]</code>
- <code title="get /v1/ios_instances/{id}/session_artifacts?kind=eventLog">client.iosInstances.<a href="./src/resources/ios-instances-helpers.ts">listEvents</a>(id) -> SessionArtifact[]</code>
- <code title="get /v1/ios_instances/{id}/session_artifacts?kind=performance">client.iosInstances.<a href="./src/resources/ios-instances-helpers.ts">listPerformanceCaptures</a>(id) -> SessionArtifact[]</code>

# XcodeInstances

Types:

- <code><a href="./src/resources/xcode-instances.ts">XcodeInstance</a></code>

Methods:

- <code title="post /v1/xcode_instances">client.xcodeInstances.<a href="./src/resources/xcode-instances.ts">create</a>({ ...params }) -> XcodeInstance</code>
- <code title="get /v1/xcode_instances">client.xcodeInstances.<a href="./src/resources/xcode-instances.ts">list</a>({ ...params }) -> XcodeInstancesItems</code>
- <code title="delete /v1/xcode_instances/{id}">client.xcodeInstances.<a href="./src/resources/xcode-instances.ts">delete</a>(id) -> void</code>
- <code title="get /v1/xcode_instances/{id}">client.xcodeInstances.<a href="./src/resources/xcode-instances.ts">get</a>(id) -> XcodeInstance</code>
- <code title="get /v1/xcode_instances/{id}/build_logs">client.xcodeInstances.<a href="./src/resources/xcode-instances-helpers.ts">listBuildLogs</a>(id) -> XcodeBuildLog[]</code>
- <code title="get /v1/xcode_instances/{id}/bazel_build_logs">client.xcodeInstances.<a href="./src/resources/xcode-instances-helpers.ts">listBazelBuildLogs</a>(id) -> BazelBuildLog[]</code>

# GradleInstances

Types:

- <code><a href="./src/resources/gradle-instances.ts">GradleInstance</a></code>

Methods:

- <code title="post /v1/gradle_instances">client.gradleInstances.<a href="./src/resources/gradle-instances.ts">create</a>({ ...params }) -> GradleInstance</code>
- <code title="get /v1/gradle_instances">client.gradleInstances.<a href="./src/resources/gradle-instances.ts">list</a>({ ...params }) -> GradleInstancesItems</code>
- <code title="delete /v1/gradle_instances/{id}">client.gradleInstances.<a href="./src/resources/gradle-instances.ts">delete</a>(id) -> void</code>
- <code title="get /v1/gradle_instances/{id}">client.gradleInstances.<a href="./src/resources/gradle-instances.ts">get</a>(id) -> GradleInstance</code>
- <code title="get /v1/gradle_instances/{id}/build_logs">client.gradleInstances.<a href="./src/resources/gradle-instances-helpers.ts">listBuildLogs</a>(id) -> GradleBuildLog[]</code>

# MacosInstances

Types:

- <code><a href="./src/resources/macos-instances.ts">MacosInstance</a></code>

Methods:

- <code title="post /v1/macos_instances">client.macosInstances.<a href="./src/resources/macos-instances.ts">create</a>({ ...params }) -> MacosInstance</code>
- <code title="get /v1/macos_instances">client.macosInstances.<a href="./src/resources/macos-instances.ts">list</a>({ ...params }) -> MacosInstancesItems</code>
- <code title="delete /v1/macos_instances/{id}">client.macosInstances.<a href="./src/resources/macos-instances.ts">delete</a>(id) -> void</code>
- <code title="patch /v1/macos_instances/{id}">client.macosInstances.<a href="./src/resources/macos-instances.ts">update</a>(id, { ...params }) -> void</code>
- <code title="get /v1/macos_instances/{id}">client.macosInstances.<a href="./src/resources/macos-instances.ts">get</a>(id) -> MacosInstance</code>

# WindowsInstances

Types:

- <code><a href="./src/resources/windows-instances.ts">WindowsInstance</a></code>

Methods:

- <code title="post /v1/windows_instances">client.windowsInstances.<a href="./src/resources/windows-instances.ts">create</a>({ ...params }) -> WindowsInstance</code>
- <code title="get /v1/windows_instances">client.windowsInstances.<a href="./src/resources/windows-instances.ts">list</a>({ ...params }) -> WindowsInstancesItems</code>
- <code title="delete /v1/windows_instances/{id}">client.windowsInstances.<a href="./src/resources/windows-instances.ts">delete</a>(id) -> void</code>
- <code title="patch /v1/windows_instances/{id}">client.windowsInstances.<a href="./src/resources/windows-instances.ts">update</a>(id, { ...params }) -> void</code>
- <code title="get /v1/windows_instances/{id}">client.windowsInstances.<a href="./src/resources/windows-instances.ts">get</a>(id) -> WindowsInstance</code>

# ChromeInstances

Types:

- <code><a href="./src/resources/chrome-instances.ts">ChromeInstance</a></code>

Methods:

- <code title="post /v1/chrome_instances">client.chromeInstances.<a href="./src/resources/chrome-instances.ts">create</a>({ ...params }) -> ChromeInstance</code>
- <code title="get /v1/chrome_instances">client.chromeInstances.<a href="./src/resources/chrome-instances.ts">list</a>({ ...params }) -> ChromeInstancesItems</code>
- <code title="delete /v1/chrome_instances/{id}">client.chromeInstances.<a href="./src/resources/chrome-instances.ts">delete</a>(id) -> void</code>
- <code title="patch /v1/chrome_instances/{id}">client.chromeInstances.<a href="./src/resources/chrome-instances.ts">update</a>(id, { ...params }) -> void</code>
- <code title="get /v1/chrome_instances/{id}">client.chromeInstances.<a href="./src/resources/chrome-instances.ts">get</a>(id) -> ChromeInstance</code>

# Analytics

Types:

- <code><a href="./src/resources/analytics.ts">AnalyticsInstancesResponse</a></code>
- <code><a href="./src/resources/analytics.ts">AnalyticsResponse</a></code>

Methods:

- <code title="get /v1/analytics">client.analytics.<a href="./src/resources/analytics.ts">get</a>({ ...params }) -> AnalyticsResponse</code>
- <code title="get /v1/analytics/instances">client.analytics.<a href="./src/resources/analytics.ts">getInstances</a>({ ...params }) -> AnalyticsInstancesResponse</code>

# AccessTokens

Types:

```ts
import { AccessToken, AccessTokenCreateParams } from '@limrun/api/resources/access-tokens';
```

Methods:

- `client.accessTokens.create({ permissions, ttlSeconds }) -> AccessToken` — `POST /v1/access_tokens`
- `client.accessTokens.revoke(id) -> AccessTokenRevokeResponse` — `DELETE /v1/access_tokens/{id}`

`scopedTokens` remains available for compatibility and continues to call the legacy URL.
API keys (`apiKey`, `LIM_API_KEY`) remain valid. Both are sent using Bearer authentication.

# Proxies

Types:

```ts
import {
  Proxy,
  ProxyCreateParams,
  ProxyInstance,
  ProxyListResponse,
  ProxyUpdateParams,
} from '@limrun/api/resources/proxies';
```

Methods:

- `client.proxies.create({ name, url, username?, usernameSecret?, passwordSecret?, domains }) -> Proxy` — `POST /v1/organizations/{organizationId}/proxies`
- `client.proxies.list() -> ProxyListResponse` — `GET /v1/organizations/{organizationId}/proxies`
- `client.proxies.update(id, { url?, username?, usernameSecret?, passwordSecret?, domains? }) -> Proxy` — `PATCH /v1/organizations/{organizationId}/proxies/{id}`
- `client.proxies.delete(id) -> void` — `DELETE /v1/organizations/{organizationId}/proxies/{id}`

Each method takes `{ organizationId }` in its options. Without it, the organization of the API key is used.

A proxy is your own forward proxy, reached over `https`. Give `username` or `usernameSecret`, and name
the password's secret in `passwordSecret`; secrets are referenced by ID or as `name/<secret name>`, and
their values are never sent or returned here. Android, iOS and macOS instances name a proxy in
`spec.proxy` at create, in place of `spec.tunnel`, and report it back as `spec.proxy: { id, name, domains }`.
On iOS the simulator's system HTTP and HTTPS proxy carries it, so only traffic that follows the
system proxy goes through it.

`domains` lists exact names and `*.` wildcards. The single entry `*` sends all traffic through the proxy:

- macOS and iOS instances can name such a proxy. Android creates refuse it. On iOS it carries
  all proxy-aware HTTP(S); the rest of this list is about a Mac.
- Every TCP connection the Mac opens to a public address goes through the proxy.
- UDP other than DNS is dropped, so browsers fall back from QUIC to TCP.
- DNS lookups still leave from Limrun, not through the proxy.
- The Mac has no IPv6.
- If the proxy fails, connections fail. Nothing leaves directly.

A macOS create with `spec.residentialProxy: true` uses a residential proxy that Limrun runs instead of one
of your own, with the same all-traffic behaviour. Limrun enables it per organization; elsewhere the
create is refused. It cannot be combined with `spec.proxy` or `spec.tunnel`, and the instance reports
`spec.residentialProxy: true`.

With `spec.residentialProxy`, `spec.proxyCountry` names the country the proxy exits in, as an uppercase
two-letter code such as `DE`. Without it the country closest to the hardware the instance is placed on is
chosen. A country that is not offered there is refused, never replaced, and the instance reports the
effective one as `spec.proxyCountry`. It does not apply to a proxy of your own.

An iOS create takes `spec.residentialProxy: true` as well. The simulator's system HTTP and HTTPS proxy
then points at that proxy before the instance turns ready, so Safari and apps that follow the system
proxy leave through it, and a request fails instead of leaving directly when the proxy cannot carry it.
Traffic that ignores the system proxy, such as raw sockets and UDP, is not carried.

# ScopedTokens

Types:

- <code><a href="./src/resources/scoped-tokens.ts">ScopedToken</a></code>

Methods:

- <code title="post /v1/scoped_tokens">client.scopedTokens.<a href="./src/resources/scoped-tokens.ts">create</a>({ ...params }) -> ScopedToken</code>

# SupportTickets

- <code title="post /v1/organizations/{organizationId}/support_tickets">client.supportTickets.<a href="./src/resources/support-tickets.ts">create</a>(organizationId, { kind, subject, message, ccEmails? }, { idempotencyKey }) -> SupportTicket</code>
- <code title="patch /v1/organizations/{organizationId}/support_tickets/{ticketId}">client.supportTickets.<a href="./src/resources/support-tickets.ts">setCC</a>(organizationId, ticketId, ccEmails) -> void</code>
