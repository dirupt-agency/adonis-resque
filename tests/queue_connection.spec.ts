/*
 * @dirupt/adonis-resque
 *
 * Fork (c) Dirupt
 *
 * For the full copyright and license information, please view the LICENSE
 * file that was distributed with this source code.
 */

import { test } from "@japa/runner";
import { once } from "node:events";
import { connect, createServer, type Socket } from "node:net";
import {
  PROFILES,
  adminClient,
  clearPrefix,
  KEY_PREFIX,
  redisAddress,
} from "./helpers/redis.js";
import { bootTestApp } from "./helpers/app.js";
import RecordJob from "./fixtures/app/app/jobs/record_job.js";

/**
 * A Redis address that refuses every connection until `open` is called, then leads to the Redis of
 * the suite. It counts the clients connected through it.
 */
async function unreachableRedis() {
  const sockets = new Set<Socket>();
  const server = createServer((client) => {
    const upstream = connect(redisAddress());
    sockets.add(client);
    client.on("close", () => {
      sockets.delete(client);
      upstream.destroy();
    });
    client.on("error", () => {});
    upstream.on("error", () => client.destroy());
    client.pipe(upstream).pipe(client);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as { port: number };
  server.close();
  await once(server, "close");

  return {
    port,
    clients: () => sockets.size,
    async open() {
      server.listen(port, "127.0.0.1");
      await once(server, "listening");
    },
    close() {
      for (const socket of sockets) socket.destroy();
      server.close();
    },
  };
}

async function queuedJobs(): Promise<number> {
  const admin = adminClient();
  try {
    return await admin.llen(`${KEY_PREFIX}resque:queue:default`);
  } finally {
    await admin.quit();
  }
}

test.group("connection of the queue", (group) => {
  group.each.setup(() => clearPrefix());

  test("a process whose first job met an unreachable Redis queues the next ones once it is back", async ({
    expect,
    cleanup,
  }) => {
    const redis = await unreachableRedis();
    cleanup(() => redis.close());
    const app = await bootTestApp(PROFILES.prefixed, {
      host: "127.0.0.1",
      port: redis.port,
      maxRetriesPerRequest: 1,
      retryStrategy: () => 20,
    });
    cleanup(() => app.terminate());
    const logger = await app.container.make("logger");
    logger.error = (() => {}) as typeof logger.error;

    await expect(RecordJob.enqueue("lost")).rejects.toThrow(/max retries/);
    await expect(RecordJob.enqueue("lost too")).rejects.toThrow(/max retries/);

    await redis.open();
    await Promise.all([
      RecordJob.enqueue("first"),
      RecordJob.enqueue("second"),
    ]);

    expect(await queuedJobs()).toBe(2);
    // The clients of the failed attempts would reconnect too, had they been left alive.
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(redis.clients()).toBe(1);
  }).timeout(10_000);

  test("every resolution shares 1 queue", async ({ expect, cleanup }) => {
    const app = await bootTestApp(PROFILES.prefixed);
    cleanup(() => app.terminate());

    const [first, second] = await Promise.all([
      app.container.make("queue"),
      app.container.make("queue"),
    ]);

    expect(first).toBe(second);
    expect(await app.container.make("queue")).toBe(first);
  });
});
