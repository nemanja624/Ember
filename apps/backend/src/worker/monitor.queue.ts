import { Queue, type ConnectionOptions } from "bullmq";

export interface MonitorCheckJobData {
    monitorId: string;
}

export const MONITOR_QUEUE_NAME = "monitor-checks";

export const bullConnection: ConnectionOptions = {
    url: process.env.REDIS_URL || "redis://localhost:6379",
    maxRetriesPerRequest: null,
}

export const monitorQueue = new Queue<MonitorCheckJobData>(MONITOR_QUEUE_NAME, {
    connection: bullConnection,
    defaultJobOptions: {
        attempts: 3,
        backoff: {
            type: "exponential",
            delay: 2000,
        },
        removeOnComplete: true,
        removeOnFail: true,
    },
});