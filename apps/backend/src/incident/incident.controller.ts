import type { Request, Response, NextFunction } from "express";
import { listIncidentsQuerySchema } from "./incident.schema.js";
import * as incidentService from "./incident.service.js";

export async function getIncidents(req: Request, res: Response, next: NextFunction) {
    try {
        const { organizationId } = req.params;

        if (typeof organizationId !== "string") {
            throw new Error("ORGANIZATION_ID_REQUIRED");
        }
    }
}