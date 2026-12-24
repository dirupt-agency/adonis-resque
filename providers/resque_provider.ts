/*
 * @dirupt/adonis-resque
 *
 * Original work (c) Dai Jie <https://github.com/shiny>
 * Fork (c) Dirupt
 *
 * For the full copyright and license information, please view the LICENSE
 * file that was distributed with this source code.
 */

import { type ApplicationService } from "@adonisjs/core/types";
import { type Queue } from "../types.js";
import { importAllJobs } from "../jobs.js";
import { type BaseCommand } from "@adonisjs/core/ace";
import { createQueue } from "../queue.js";
import { getConfig } from "../index.js";

declare module "@adonisjs/core/types" {
  interface ContainerBindings {
    queue: Queue;
  }
}

export default class ResqueProvider {
  command?: BaseCommand;
  /**
   * The queue once something resolved it. Shutdown only ends a queue that exists:
   * resolving it there would open a Redis connection just to close it, and fail on the way when
   * Redis is down.
   */
  queue?: Queue;
  /** The connection of the queue, in progress or established, that every resolution shares. */
  private connecting?: Promise<Queue>;
  constructor(protected app: ApplicationService) {}

  async register() {
    /**
     * Not a container singleton: the container keeps the first failure of a singleton for good, so a
     * process whose first job met an unreachable Redis would queue nothing until it restarts.
     */
    this.app.container.bind("queue", () => {
      this.connecting ??= this.connectQueue().catch((error) => {
        this.connecting = undefined;
        throw error;
      });
      return this.connecting;
    });
    const emitter = await this.app.container.make("emitter");
    emitter.on("resque:failure", async (failure) => {
      if (!failure?.job?.job) {
        throw failure.failure;
      }
      return failure.job.job.onFailure(failure);
    });
  }

  private async connectQueue(): Promise<Queue> {
    const queue = createQueue(await importAllJobs());
    this.queue = queue;
    try {
      await queue.connect();
    } catch (error) {
      // Left alone, the client of this attempt would keep reconnecting beside the next one.
      queue.connection.redis?.disconnect();
      this.queue = undefined;
      throw error;
    }
    return queue;
  }

  async start() {
    if (this.app.getEnvironment() === "web" && getConfig("runWorkerInWebEnv")) {
      const ace = await this.app.container.make("ace");
      await ace.boot();
      if (ace.getCommand("resque:start")) {
        this.command = await ace.exec("resque:start", []);
        if (this.command.exitCode !== 0 || this.command.error) {
          const error =
            this.command.error ||
            new Error("Failed to start command resque:start");
          throw error;
        }
      }
    }
  }

  async shutdown() {
    if (this.command) {
      await this.command.terminate();
    }
    await this.queue?.end();
  }
}
