import { Router } from "express";
import { authMiddleware } from "../auth/auth.middleware.js";
import { getIncidents, getIncidentById } from "./incident.controller.js";
import { requireOrgRole } from "../auth/auth.requireOrgRole.js";

const router: Router = Router({ mergeParams: true });

router.use(authMiddleware);

router.get("/", requireOrgRole("OWNER", "ADMIN", "MEMBER", "VIEWER"), getIncidents);
router.get("/:incidentId", requireOrgRole("OWNER", "ADMIN", "MEMBER", "VIEWER"), getIncidentById);

export default router;