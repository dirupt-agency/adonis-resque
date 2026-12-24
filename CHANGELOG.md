# Changelog

All notable changes to this package are documented in this file. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the package follows [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [3.1.2] - 2026-12-24

### Fixed

- A process whose first job met an unreachable Redis queues the next ones once Redis is back. The `queue` container binding kept the first failed connection, so every later `enqueue` failed at once until the process restarted. A failed connection is now closed, and the next `enqueue` opens another one. `app.container.make("queue")` still returns one shared queue.

## [3.1.1] - 2026-11-15

### Fixed

- The `@adonisjs/redis` peer range is now `^10.0.0 || ^11.0.0` (was `^9.1.0`). Every 9.x release requires `@adonisjs/core` 6, so npm refused to install this package in an AdonisJS 7 application (`ERESOLVE`), and pnpm only warned. 10.x and 11.x are the releases built for `@adonisjs/core` 7.

### Changed

- Releases are cut with `release-it` and published from CI on a pushed `v*` tag, through npm trusted publishing with provenance, and each one gets a GitHub release whose notes are its section of this file. Prereleases (`x.y.z-rc.N`) go to the `next` dist-tag, never `latest`. `np` is removed.
- `CHANGELOG.md` headings follow Keep a Changelog (`## [x.y.z] - YYYY-MM-DD`). Entries are still written by hand.
- Development moves from pnpm to npm with no lockfile, so CI tests the newest dependencies the declared ranges admit, as a consumer installs them.
- CI checks that the built package loads on Node 24.0.0, the floor of `engines`, instead of 24.13.

No runtime code change.

## [3.1.1-rc.0] - 2026-11-15

### Fixed

- The `@adonisjs/redis` peer range is now `^10.0.0 || ^11.0.0` (was `^9.1.0`). Every 9.x release requires `@adonisjs/core` 6, so npm refused to install this package in an AdonisJS 7 application (`ERESOLVE`), and pnpm only warned. 10.x and 11.x are the releases built for `@adonisjs/core` 7.

### Changed

- Releases are cut with `release-it` and published from CI on a pushed `v*` tag, through npm trusted publishing with provenance, and each one gets a GitHub release whose notes are its section of this file. Prereleases (`x.y.z-rc.N`) go to the `next` dist-tag, never `latest`. `np` is removed.
- `CHANGELOG.md` headings follow Keep a Changelog (`## [x.y.z] - YYYY-MM-DD`). Entries are still written by hand.
- Development moves from pnpm to npm with no lockfile, so CI tests the newest dependencies the declared ranges admit, as a consumer installs them.
- CI checks that the built package loads on Node 24.0.0, the floor of `engines`, instead of 24.13.

No runtime code change.

## [3.1.0] - 2026-11-13

### Read first

- **`getConnection()` returns a new shape:** it is public through `@dirupt/adonis-resque/services/main`. It now carries `namespace: "<keyPrefix>resque"`, and its `options` no longer hold `keyPrefix`: the prefix moved from ioredis to node-resque's namespace. A node-resque instance built from it gets the right keys, as before. Code that read `options.keyPrefix` must read the prefix from the application's redis config instead.
- **Redis errors no longer kill the process:** an `error` event of the Queue, the Worker, the MultiWorker or the Scheduler the package builds is logged (through the `logger` config key) and emitted as the AdonisJS event `resque:error`. Before, an `error` event without a listener threw, so the first Redis error of a failover exited the worker, the scheduler and any process that had enqueued a job. A deployment that relied on that crash and a restart to recover now keeps running while node-resque reconnects: alert on `resque:error` or on the `resque <source> error` log lines instead of on restarts.

### Fixed

- The package loads with node-resque 9.6 and later on every supported Node. node-resque is read through its default import, so Node 22 and Node 24 before 24.15 no longer fail with `does not provide an export named 'Plugins'`.
- An ioredis `keyPrefix` is honoured by every node-resque read. `queue.timestamps()`, `queue.locks()`, `queue.stats()` and the scheduler's stuck worker sweep used to SCAN without the prefix and find nothing. Key names are unchanged byte for byte, no data migration is needed. With an empty `keyPrefix` nothing changes.
- A worker the MultiWorker ends in the middle of `checkQueues()` stays stopped, instead of re-arming itself and polling a closed connection until the process exits (actionhero/node-resque#1346).
- A worker whose queue listing fails reports an `error` event and keeps polling, instead of stopping for good.
- A failed MultiWorker pool check reports an `error` event and the next check still runs, instead of an unhandled rejection and a pool that never resizes again.
- Shutdown no longer resolves the `queue` singleton just to end it, which opened a Redis connection and, with Redis down, failed and leaked a reconnecting client.

### Added

- The AdonisJS event `resque:error` and its payload type `ResqueError` (`source`, `error`, `workerId?`, `queue?`, `job?`).

### Changed

- node-resque is declared as `>=9.3.5 <9.8.0` (was `^9.3.5`), the releases the worker fixes are proven against. Fresh installs resolve 9.7.1. Outside that range, under an override for instance, the worker fixes are not applied and a warning `ADONIS_RESQUE_UNGUARDED_NODE_RESQUE` is printed at startup.
- The worker fixes patch node-resque's `Worker` and `MultiWorker` prototypes once per process, so they also cover instances an application builds itself from the re-exported classes. An application that patched `end`, `track`, `pause`, `poll` or `checkWrapper` itself should drop those patches when it upgrades.

### Upgrading with a `keyPrefix`

Worker ping keys have no expiry, and the stuck worker sweep never saw them under a prefix. Every worker that died without ending (killed, out of memory, evicted) left one behind. On the first sweep after the upgrade, the scheduler cleans each worker whose ping is older than `stuckWorkerTimeout` (1 hour by default): `stat:failed` is incremented, and a job it was working on goes to the failed list. To know how many to expect, count them first, with the connection options of your Redis:

```bash
redis-cli --scan --pattern '<keyPrefix>resque:worker:ping:*' | wc -l
```

## [3.0.0] - 2026-03-06

- Fork of [`adonis-resque`](https://github.com/shiny/adonis-resque) published as `@dirupt/adonis-resque`, with AdonisJS 7 support. Requires Node 24 or later, `@adonisjs/core` 7 and `@adonisjs/redis` 9.
