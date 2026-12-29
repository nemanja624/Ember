import { prisma } from "../../shared/prisma.js";
import { redis } from "../../shared/redis.js";

export async function resetDatabase() {
    await prisma.incident.deleteMany({});
    await prisma.monitorCheck.deleteMany({});
    await prisma.monitor.deleteMany({});
    await prisma.orgInvitation.deleteMany({});
    await prisma.orgMembership.deleteMany({});
    await prisma.organization.deleteMany({});
    await prisma.user.deleteMany({});
    await redis.flushdb();
}