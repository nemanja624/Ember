import { prisma } from "../shared/prisma.js";
import type { Prisma } from "../../generated/prisma/client.js";
import type { ListIncidentsQuery } from "./incident.schema.js";

export async function getIncidents(organizationId: string, query: ListIncidentsQuery) {
    const where: Prisma.IncidentWhereInput = {
        monitor: {
            organizationId,
        },
    };

    if (query.status === "OPEN") {
        where.resolvedAt = null;
    } else if (query.status === "RESOLVED") {
        where.resolvedAt = { not: null };
    }

    if (query.monitorId) {
        where.monitorId = query.monitorId;
    }

    const [incidents, total] = await Promise.all([
        prisma.incident.findMany({
            where,
            include: {
                monitor: {
                    select: {
                        id: true,
                        name: true,
                        target: true,
                        type: true,
                        status: true,
                    },
                },
            },
            orderBy: { startedAt: "desc" },
            take: query.limit,
            skip: query.offset,
        }),
        prisma.incident.count({ where }),
    ]);

    return {
        incidents,
        pagination: {
            total,
            limit: query.limit,
            offset: query.offset,
        },
    };
}

export async function getIncidentById(organizationId: string, incidentId: string) {
    const incident = await prisma.incident.findFirst({
        where: {
            id: incidentId,
            monitor: {
                organizationId,
            },
        },
        include: {
            monitor: {
                select: {
                    id: true,
                    name: true,
                    target: true,
                    type: true,
                    status: true,
                },
            },
        },
    });

    if (!incident) {
        throw new Error("INCIDENT_NOT_FOUND");
    }

    return incident;
}