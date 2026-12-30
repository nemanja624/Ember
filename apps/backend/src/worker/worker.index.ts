import "dotenv/config";
import { Worker } from "bullmq";
import { prisma } from "../shared/prisma.js";
import { redis } from "../shared/redis.js";
import { bullConnection, MONITOR_QUEUE_NAME, monitorQueue, type MonitorCheckJobData } from "./monitor.queue.js";
import { enqueueDueMonitors, processMonitorCheck } from "./worker.healthcheck.service.js";

const TICK_INTERVAL_MS = 5000;
let isScheduling = false;

const worker = new Worker<MonitorCheckJobData>(
    MONITOR_QUEUE_NAME,
    async (job) => {
        await processMonitorCheck(job.data.monitorId);
    },
    {
        connection: bullConnection,
        concurrency: 10,
    },
);

worker.on("failed", (job, err) => {
    console.error(`Job ${job?.id} failed: `, err.message);
});

worker.on("error", (err) => {
    console.error("BullMQ worker error: ", err.message);
});

async function tick() {
    if (isScheduling) {
        console.warn("Last scheduling tick is still running, skipping...");
        return;
    }

    isScheduling = true;

    try {
        await enqueueDueMonitors();
    } 
    catch (err) {
        console.error("Critical error in scheduler tick: ", err);
    } 
    finally {
        isScheduling = false;
    }
}

console.log("PulseCheck BullMQ Worker started successfully...");

tick();
const intervalId = setInterval(tick, TICK_INTERVAL_MS);

async function shutdown(signal: string) {
    console.log(`\nShutdown signal received (${signal})...`);

    clearInterval(intervalId);

    try {
        await worker.close();
        await monitorQueue.close();
        await prisma.$disconnect();
        await redis.quit().catch(() => {});

        console.log("Worker, Queue, Prisma and Redis closed. Process finished.");
        process.exit(0);
    } 
    catch (err) {
        console.error("Error during worker shutdown: ", err);
        process.exit(1);
    }
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));