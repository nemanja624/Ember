import { Router } from "express";
import { createMonitor, getMonitors, getMonitorById, updateMonitor, deleteMonitor } from "./monitor.controller.js";
import { authMiddleware } from "../auth/auth.middleware.js";
import { requireOrgRole } from "../auth/auth.requireOrgRole.js";
import { validate } from "../shared/validate.middleware.js";
import { createMonitorSchema, updateMonitorSchema } from "./monitor.schema.js";
import { getMonitorChecks } from "./monitor.controller.js";

const router: Router = Router({ mergeParams: true });

router.use(authMiddleware);

router.get("/", requireOrgRole("OWNER", "ADMIN", "MEMBER", "VIEWER"), getMonitors);
router.post("/", requireOrgRole("OWNER", "ADMIN", "MEMBER"), validate(createMonitorSchema), createMonitor);
router.get("/:monitorId", requireOrgRole("OWNER", "ADMIN", "MEMBER", "VIEWER"), getMonitorById);
router.patch("/:monitorId", requireOrgRole("OWNER", "ADMIN", "MEMBER"), validate(updateMonitorSchema), updateMonitor);
router.delete("/:monitorId", requireOrgRole("OWNER", "ADMIN"), deleteMonitor);
router.get("/monitors/:monitorId/checks", requireOrgRole("OWNER", "ADMIN", "MEMBER", "VIEWER"), getMonitorChecks);
export default router;