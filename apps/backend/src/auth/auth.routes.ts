import { Router } from "express";
import type { Router as ExpressRouter } from "express";
import { login, getUserInfo, register, refresh, logout } from "./auth.controller.js";
import { authMiddleware } from "./auth.middleware.js";
import { loginSchema, registerSchema } from "./auth.schema.js";
import { validate } from "../shared/validate.middleware.js";
import { rateLimit } from "../shared/rateLimit.middleware.js";

export const authRouter: ExpressRouter = Router();

const loginLimiter = rateLimit({ prefix: "login", windowMs: 60_000, maxRequests: 10 });
const registerLimiter = rateLimit({ prefix: "register", windowMs: 60_000, maxRequests: 5 });


authRouter.post("/register", registerLimiter, validate(registerSchema), register);
authRouter.post("/login", loginLimiter, validate(loginSchema), login);
authRouter.get("/me", authMiddleware, getUserInfo);
authRouter.post("/refresh", refresh);
authRouter.post("/logout", logout);