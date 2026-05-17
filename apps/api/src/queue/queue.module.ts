import { Module } from "@nestjs/common";
import { Queue } from "bullmq";
import { INDEX_QUEUE } from "./index-queue";

function redisConnection() {
  const redisUrl = process.env.REDIS_URL ?? "redis://localhost:6379";
  const url = new URL(redisUrl);

  return {
    host: url.hostname,
    port: Number(url.port || 6379),
    password: url.password || undefined
  };
}

@Module({
  providers: [
    {
      provide: INDEX_QUEUE,
      useFactory: () =>
        new Queue("documents", {
          connection: redisConnection()
        })
    }
  ],
  exports: [INDEX_QUEUE]
})
export class QueueModule {}
