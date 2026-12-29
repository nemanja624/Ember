import bcrypt from "bcrypt";
import { prisma } from "../shared/prisma.js";
import { verifyRefreshToken, issueTokenPair } from "../shared/jwt.js";
import { redis } from "../shared/redis.js";
import crypto from "node:crypto";

const REFRESH_TTL_SECONDS = 7 * 24 * 60 * 60;

function hashToken(token: string) {
    return crypto.createHash("sha256").update(token).digest("hex");
}

export async function registerUser(email: string, password: string, name: string, organizationName: string) {
    const existingUser = await prisma.user.findUnique({ where: { email } });

    if(existingUser) {
        throw new Error("USER_ALREADY_EXISTS");
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const slug = organizationName.toLowerCase().trim().replace(/\s+/g, "-");

    const result = await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
            data: {
                email,
                passwordHash,
                name,
            },
        });

        const organization = await tx.organization.create({
            data: {
                name: organizationName,
                slug,
            },
        });

        await tx.orgMembership.create({
            data: {
                organizationId: organization.id,
                userId: user.id,
                role: "OWNER",
            },
        });

        return { user, organization };
    })

    return result;
}

export async function loginUser(email: string, password: string) {
    const user = await prisma.user.findUnique({
        where: { email },
        include: {
            memberships: true,
        },
    });

    if(!user) {
        throw new Error("INVALID_CREDENTIALS");
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);

    if(!isMatch) {
        throw new Error("INVALID_CREDENTIALS");
    }

    const membership = user.memberships[0];

    if(!membership) {
        throw new Error("USER_HAS_NO_ORGANIZATION");
    }

    const payload = {
        userId: user.id,
        organizationId: membership.organizationId,
        role: membership.role,
    };

    const tokens = issueTokenPair(payload);
    await redis.set(`refresh:${hashToken(tokens.refreshToken)}`, user.id, "EX", REFRESH_TTL_SECONDS);
    
    return tokens;
}

export async function logoutUser(refreshToken?: string) {
    if (!refreshToken) return;

    await redis.del(`refresh:${hashToken(refreshToken)}`);
}

export async function getUserById(id: string) {
    const user = await prisma.user.findUnique({ 
        where: {
            id: id
        },
        select: {
            id: true,
            name: true,
        },
    });

    if(!user) {
        throw new Error("USER_NOT_FOUND");
    }

    return user;
}

export async function refreshTokens(oldRefreshToken: string) {
    let payload;
    try {
        payload = verifyRefreshToken(oldRefreshToken);
    } catch {
        throw new Error("REFRESH_TOKEN_INVALID");
    }

    const oldKey = `refresh:${hashToken(oldRefreshToken)}`;
    const exists = await redis.get(oldKey);

    if (!exists) {
        throw new Error("REFRESH_TOKEN_INVALID");
    }

    await redis.del(oldKey);

    const newTokens = issueTokenPair({
        userId: payload.userId,
        organizationId: payload.organizationId,
        role: payload.role,
    });

    await redis.set(`refresh:${hashToken(newTokens.refreshToken)}`, payload.userId, "EX", REFRESH_TTL_SECONDS);

    return newTokens;
}