import { prisma } from "../shared/prisma.js";
import { pingMonitor } from "./worker.checker.js";
import { sendWebhookNotification } from "./notifier.service.js";
import { invalidateMonitorCache } from "../monitor/monitor.service.js";
import { monitorQueue } from "./monitor.queue.js";

export async function enqueueDueMonitors() {
    const now = new Date();

    const activeMonitors = await prisma.monitor.findMany({
        where: {
            isActive: true,
        },
    });

    const monitorsToProcess = activeMonitors.filter((monitor) => {
        if (!monitor.lastCheckedAt) {
            return true;
        }

        const nextCheckDue = new Date(
            monitor.lastCheckedAt.getTime() + monitor.intervalSeconds * 1000
        );

        return now >= nextCheckDue;
    });

    await Promise.allSettled(
        monitorsToProcess.map((monitor) =>
            monitorQueue.add(
                "check-monitor",
                { monitorId: monitor.id },
                { jobId: monitor.id },
            )
        )
    );
}

export async function processMonitorCheck(monitorId: string) {
    const monitor = await prisma.monitor.findUnique({
        where: { id: monitorId },
    });

    if (!monitor || !monitor.isActive) {
        return;
    } 

    const now = new Date();
    const result = await pingMonitor(
        monitor.target,
        monitor.expectedStatus,
        monitor.timeoutMs,
    );

    const previousStatus = monitor.status;
    const newStatus = result.status;
    const isStatusChanged = previousStatus !== newStatus && previousStatus !== "UNKNOWN";

    await prisma.$transaction(async (tx) => {
        await tx.monitorCheck.create({
            data: {
                monitorId: monitor.id,
                statusCode: result.statusCode,
                responseTimeMs: result.responseTimeMs,
                status: newStatus,
                errorMessage: result.errorMessage,
            },
        });

        await tx.monitor.update({
            where: { id: monitor.id },
            data: {
                status: newStatus,
                lastCheckedAt: now,
            },
        });

        if (isStatusChanged) {
            if (newStatus === "DOWN") {
                await tx.incident.create({
                    data: {
                        monitorId: monitor.id,
                        cause: result.errorMessage,
                        startedAt: now,
                    },
                });
            } else if (newStatus === "UP") {
                const openIncident = await tx.incident.findFirst({
                    where: { monitorId: monitor.id, resolvedAt: null },
                    orderBy: { startedAt: "desc" },
                });

                if (openIncident) {
                    await tx.incident.update({
                        where: { id: openIncident.id },
                        data: { resolvedAt: now },
                    });
                }
            }
        }
    });

    await invalidateMonitorCache(monitor.organizationId, monitor.id);

    if (isStatusChanged && monitor.webhookUrl) {
        sendWebhookNotification(monitor.webhookUrl, {
            monitorName: monitor.name,
            targetUrl: monitor.target,
            status: newStatus as "UP" | "DOWN",
            errorMessage: result.errorMessage,
            responseTimeMs: result.responseTimeMs,
        });
    }
}