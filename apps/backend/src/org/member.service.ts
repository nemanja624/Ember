import { prisma } from "../shared/prisma.js";
import type { OrgRole } from "../../generated/prisma/enums.js";
import type { InviteMemberInput } from "./member.schema.js";

async function ensureNotLastOwner(organizationId: string, errorCode: string) {
    const ownerCount = await prisma.orgMembership.count({
        where: {
            organizationId,
            role: "OWNER",
        },
    });

    if (ownerCount <= 1) {
        throw new Error(errorCode);
    }
}

export async function addMember(orgId: string, input: InviteMemberInput, actorRole: OrgRole) {
    if (actorRole !== "OWNER" && input.role === "OWNER") {
        throw new Error("INSUFFICIENT_PRIVILEGES");
    }

    const user = await prisma.user.findUnique({
        where: { email: input.email },
    });

    if (!user) {
        throw new Error("USER_NOT_FOUND");
    }

    const existingMembership = await prisma.orgMembership.findUnique({
        where: {
            organizationId_userId: {
                organizationId: orgId,
                userId: user.id,
            },
        },
    });

    if (existingMembership) {
        throw new Error("MEMBER_ALREADY_EXISTS");
    }

    return await prisma.orgMembership.create({
        data: {
            organizationId: orgId,
            userId: user.id,
            role: input.role,
        },
    });
}

export async function updateMemberRole(
    organizationId: string,
    userId: string,
    newRole: OrgRole,
    actorRole: OrgRole,
) {
    const membership = await prisma.orgMembership.findUnique({
        where: {
            organizationId_userId: { organizationId, userId },
        },
    });

    if (!membership) {
        throw new Error("MEMBERSHIP_NOT_FOUND");
    }

    if (actorRole !== "OWNER" && (membership.role === "OWNER" || newRole === "OWNER")) {
        throw new Error("INSUFFICIENT_PRIVILEGES");
    }

    if (membership.role === "OWNER" && newRole !== "OWNER") {
        await ensureNotLastOwner(organizationId, "CANNOT_CHANGE_LAST_OWNER_ROLE");
    }

    return await prisma.orgMembership.update({
        where: {
            organizationId_userId: { organizationId, userId },
        },
        data: {
            role: newRole,
        },
    });
}

export async function removeMember(organizationId: string, userId: string, actorRole: OrgRole) {
    const membership = await prisma.orgMembership.findUnique({
        where: {
            organizationId_userId: { organizationId, userId },
        },
    });

    if (!membership) {
        throw new Error("MEMBERSHIP_NOT_FOUND");
    }

    if (actorRole !== "OWNER" && membership.role === "OWNER") {
        throw new Error("INSUFFICIENT_PRIVILEGES");
    }

    if (membership.role === "OWNER") {
        await ensureNotLastOwner(organizationId, "CANNOT_REMOVE_LAST_OWNER");
    }

    await prisma.orgMembership.delete({
        where: {
            organizationId_userId: { organizationId, userId },
        },
    });

    return { message: "Member removed successfully" };
}