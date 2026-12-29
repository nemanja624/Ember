import crypto from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { redis } from "./redis.js";

interface RateLimitOptions {
    prefix: string;
    windowMs: number;
    maxRequests: number;
}

const SLIDING_WINDOW_LUA = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local member = ARGV[4]

redis.call("ZREMRANGEBYSCORE", key, 0, now - window)
local count = redis.call("ZCARD", key)

if count >= limit then
    local oldest = redis.call("ZRANGE", key, 0, 0, "WITHSCORES")
    local retryAfterMs = window
    if oldest[2] then
        retryAfterMs = window - (now - tonumber(oldest[2]))
    end
    return { 0, 0, math.max(1, math.ceil(retryAfterMs / 1000)) }
end

redis.call("ZADD", key, now, member)
redis.call("PEXPIRE", key, window)
return { 1, limit - count - 1, 0 }
`;

export function rateLimit({ prefix, windowMs, maxRequests }: RateLimitOptions) {
    return async (req: Request, res: Response, next: NextFunction) => {
        const ip = req.ip || "unknown";
        const key = `rate_limit:${prefix}:${ip}`;
        const now = Date.now();
        const member = `${now}-${crypto.randomUUID()}`;

        try {
            const [allowed, remaining, retryAfter] = (await redis.eval(
                SLIDING_WINDOW_LUA,
                1,
                key,
                now,
                windowMs,
                maxRequests,
                member,
            )) as [number, number, number];

            res.setHeader("X-RateLimit-Limit", maxRequests);
            res.setHeader("X-RateLimit-Remaining", remaining);

            if (allowed == 0) {
                res.setHeader("Retry-After", retryAfter);
                return res.status(429).json({ error: "TOO_MANY_REQUESTS" });
            }

            return next();
        }
        catch(err) {
            console.error("Rate limit error: ", err);
            return next();
        }
    };
}