import { z } from "zod";

export const listIncidentsQuerySchema = z.object({
    status: z.enum(["OPEN", "RESOLVED"]).optional(),
    monitorId: z.string().min(1).optional(),
    limit: z.coerce
        .number()
        .int("Limit must be an integer")
        .min(1, "Minimum limit is 1")
        .max(100, "Maximum limit is 100")
        .default(20),
    offset: z.coerce
        .number()
        .int("Offset must be an integer")
        .min(0, "Offset cannot be negative")
        .default(0),
});

export type ListIncidentsQuery = z.infer<typeof listIncidentsQuerySchema>;