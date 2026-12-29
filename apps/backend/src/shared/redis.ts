import { Redis } from "ioredis";

const redisUrl = process.env.REDIS_URL || "redis://localhost:6379";

export const redis = new Redis(redisUrl, {
    maxRetriesPerRequest: null, // how many times a client will retry the command when connection is lost
    lazyConnect: true, // connect when executing a command instead of when instantiating
});

redis.on("error", (err) => {
    console.error("Reddis connection error", err.message);
});




