import { redis } from "./redis.js";

export async function getCache<T>(key: string): Promise<T | null> {
    try {
        const cached = await redis.get(key);

        if (!cached) {
            return null;
        }

        return JSON.parse(cached) as T;
    } 
    catch(err) {
        console.error(`Cache get error for key ${key}: `, err);
        return null;
    }
}

export async function setCache(key: string, value: unknown, ttlSeconds = 60): Promise<void> {
    try {
        await redis.set(key, JSON.stringify(value), "EX", ttlSeconds);
    }
    catch(err) {
        console.error(`Cache set error for key ${key}`, err);
    }
}

export async function deleteCache(...keys: string[]): Promise<void> {
    if(keys.length === 0) {
        return;
    }

    try {
        await redis.del(...keys);
    }
    catch(err) {
        console.error("Cache delete error: ", err);
    }
}