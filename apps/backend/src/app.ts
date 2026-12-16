import express, { type Express } from "express";
import { authRouter } from "./auth/auth.routes.js";
import incidentRouter from "./incident/incident.routes.js";
import { errorHandler } from "./shared/errorHandler.js";
import cookieParser from "cookie-parser";
import "dotenv/config";
import cors from "cors";
import { orgRouter } from "./org/org.routes.js";
import monitorRouter from "./monitor/monitor.routes.js";

export const app: Express = express();

app.use(express.json());
app.use(cookieParser());

app.use(cors({
    origin: process.env.FRONTEND_URL || "http://localhost:5173",
    credentials: true,
}));

app.get("/health", (_req, res) => {
    res.status(200).json({
        status: "ok",
        timestamp: new Date().toISOString(),
    });
});

app.use("/api/auth", authRouter);
app.use("/org", orgRouter);
app.use("/organizations/:organizationId/monitors", monitorRouter)
app.use("/organizations/:organizationId/incidents", incidentRouter);
app.use(errorHandler);
