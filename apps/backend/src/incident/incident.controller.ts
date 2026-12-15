import type { Request, Response, NextFunction } from "express";
import { listIncidentsQuerySchema } from "./incident.schema.js";
import * as incidentService from "./incident.service.js";

export async function getIncidents(req: Request, res: Response, next: NextFunction) {
    try {
        const { organizationId } = req.params;

        if (typeof organizationId !== "string") {
            throw new Error("ORGANIZATION_ID_REQUIRED");
        }

        const query = listIncidentsQuerySchema.parse(req.query);
        const result = await incidentService.getIncidents(organizationId, query);

        return res.status(200).json({ data: result });
    }
    catch(err) {
        next(err);
    }
}

export async function getIncidentsById(req: Request, res: Response, next: NextFunction) {
    try {
        const { organizationId, incidentId } = req.params;

        if (typeof(organizationId) !== "string" || typeof(incidentId) !== "string") {
            throw new Error("INVALID_PARAMETERS");
        }

        const incident = await incidentService.getIncidentById(organizationId, incidentId);

        return res.status(200).json({ data: incident });
    }
    catch(err) {
        next(err);
    }
}

