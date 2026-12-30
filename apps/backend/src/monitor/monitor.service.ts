import { prisma } from "../shared/prisma.js";
import { Prisma } from "../../generated/prisma/client.js";
import type { CreateMonitorInput, UpdateMonitorInput } from "./monitor.schema.js";
import { getCache, setCache, deleteCache } from "../shared/cache.js";

const MONITOR_CACHE_TTL_SECONDS = 60;

export async function createMonitor(organizationId: string, input: CreateMonitorInput) {
    const { webhookUrl, ...rest } = input;

    const monitor = await prisma.monitor.create({
        data: {
            ...rest,
            organizationId,
            webhookUrl: webhookUrl ?? null,
        },
    });

    await invalidateMonitorCache(organizationId);

    return monitor;
}

export async function getMonitors(organizationId: string) {
    const cacheKey = orgMonitorsCacheKey(organizationId);
    const cached = await getCache<Awaited<ReturnType<typeof prisma.monitor.findMany>>>(cacheKey);

    if (cached) {
        return cached;
    }

    const monitors = await prisma.monitor.findMany({
        where: { organizationId },
        orderBy: { createdAt: "desc" },
    });

    await setCache(cacheKey, monitors, MONITOR_CACHE_TTL_SECONDS);

    return monitors;
}

export async function getMonitorById(organizationId: string, monitorId: string) {
    const cacheKey = monitorByIdCacheKey(organizationId, monitorId);
    const cached = await getCache<NonNullable<Awaited<ReturnType<typeof prisma.monitor.findFirst>>>>(cacheKey);

    if (cached) {
        return cached;
    }

    const monitor = await prisma.monitor.findFirst({
        where: {
            id: monitorId,
            organizationId,
        },
    });

    if (!monitor) {
        throw new Error("MONITOR_NOT_FOUND");
    }

    await setCache(cacheKey, monitor, MONITOR_CACHE_TTL_SECONDS);

    return monitor;
}

export async function updateMonitor(organizationId: string, monitorId: string, input: UpdateMonitorInput) {
    const existingMonitor = await prisma.monitor.findFirst({
        where: { id: monitorId, organizationId },
    });

    if (!existingMonitor) {
        throw new Error("MONITOR_NOT_FOUND");
    }

    const cleanData = Object.fromEntries(
        Object.entries(input).filter(([key, value]) => value !== undefined)
    ) as Prisma.MonitorUpdateInput;

    const updated = await prisma.monitor.update({
        where: { id: monitorId },
        data: cleanData,
    });

    await invalidateMonitorCache(organizationId, monitorId);

    return updated;
}

export async function deleteMonitor(organizationId: string, monitorId: string) {
    const existingMonitor = await prisma.monitor.findFirst({
        where: { id: monitorId, organizationId },
    });

    if (!existingMonitor) {
        throw new Error("MONITOR_NOT_FOUND");
    }

    await prisma.monitor.delete({
        where: { id: monitorId },
    });

    await invalidateMonitorCache(organizationId, monitorId);

    return { message: "Monitor deleted successfully" };
}

export async function getMonitorChecks(organizationId: string, monitorId: string, limit: number) {
    await getMonitorById(organizationId, monitorId);

    const checks = await prisma.monitorCheck.findMany({
        where: { monitorId },
        orderBy: { createdAt: "desc" },
        take: limit,
    });

    const totalChecks = checks.length;
    const upChecks = checks.filter((c) => c.status === "UP").length;
    const uptimePercentage = totalChecks > 0 ? Number(((upChecks / totalChecks) * 100).toFixed(2)) : null;
    const avgResponseTimeMs = totalChecks > 0 ? Math.round(checks.reduce((sum, c) => sum + c.responseTimeMs, 0) / totalChecks) : null;

    return {
        checks,
        summary: {
            totalChecks,
            uptimePercentage,
            avgResponseTimeMs,
        },
    };
}

function orgMonitorsCacheKey(organizationId: string) {
    return `monitors:org:${organizationId}`;
}

function monitorByIdCacheKey(organizationId: string, monitorId: string) {
    return `monitor:${organizationId}:${monitorId}`;
}

export async function invalidateMonitorCache(organizationId: string, monitorId?: string) {
    const keys = [orgMonitorsCacheKey(organizationId)];

    if (monitorId) {
        keys.push(monitorByIdCacheKey(organizationId, monitorId));
    }

    await deleteCache(...keys);
}
 