import type { Request, Response, NextFunction } from "express";
import * as monitorService from "./monitor.service.js";
import { getMonitorChecksQuerySchema } from "./monitor.schema.js";

export async function createMonitor(req: Request, res: Response, next: NextFunction) {
    try { 
        const { organizationId } = req.params;

        if(typeof organizationId !== "string") {
            throw new Error("ORGANIZATION_ID_REQUIRED");
        }

        const monitor = await monitorService.createMonitor(organizationId, req.body);

        res.status(201).json({ data: monitor });
    }
    catch(err) {
        next(err);
    }
}

export async function getMonitors(req: Request, res: Response, next: NextFunction) {
    try {
        const { organizationId } = req.params;

        if(typeof organizationId !== "string") {
            throw new Error("ORGANIZATION_ID_REQUIRED");
        }

        const monitors = await monitorService.getMonitors(organizationId);

        res.json({ data: monitors });
    }
    catch(err) {
        next(err);
    }
}

export async function getMonitorById(req: Request, res: Response, next: NextFunction) {
    try {
        const { organizationId, monitorId } = req.params;

        if(typeof organizationId !== "string" || typeof monitorId !== "string") {
            throw new Error("INVALID_PARAMETERS");
        }

        const monitor = await monitorService.getMonitorById(organizationId, monitorId);

        res.json({ data: monitor });
    }
    catch(err) {
        next(err);
    }
}

export async function updateMonitor(req: Request, res: Response, next: NextFunction) {
    try {
        const { organizationId, monitorId } = req.params;

        if(typeof organizationId !== "string" || typeof monitorId !== "string") {
            throw new Error("INVALID_PARAMETERS");
        }

        const monitor = await monitorService.updateMonitor(organizationId, monitorId, req.body);

        res.json({ data: monitor });
    }
    catch(err) {
        next(err);
    }
}

export async function deleteMonitor(req: Request, res: Response, next: NextFunction) {
    try {
        const { organizationId, monitorId } = req.params;

        if(typeof organizationId !== "string" || typeof monitorId !== "string") {
            throw new Error("INVALID_PARAMETERS");
        }

        const result = await monitorService.deleteMonitor(organizationId, monitorId);

        res.json({ data: result });
    }
    catch(err) {
        next(err);
    }
}

export async function getMonitorChecks(req: Request, res: Response, next: NextFunction) {
    try {
        const { organizationId, monitorId } = req.params;

        if (typeof(organizationId) !== "string" || typeof(monitorId) !== "string") {
            throw new Error("INVALID_PARAMETERS");
        }

        const { limit } = getMonitorChecksQuerySchema.parse(req.query);
        const result = await monitorService.getMonitorChecks(organizationId, monitorId, limit);

        res.json({ data: result });
    }
    catch(err) {
        next(err);
    }
}