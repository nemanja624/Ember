import crypto from "node:crypto";
import { prisma } from "../shared/prisma.js";
import type { OrgRole } from "../../generated/prisma/enums.js";
import type { InviteMemberInput } from "./member.schema.js";

const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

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

export async function inviteMember(orgId: string, invitedById: string, input: InviteMemberInput, actorRole: OrgRole) {
    if (actorRole !== "OWNER" && input.role === "OWNER") {
        throw new Error("INSUFFICIENT_PRIVILEGES");
    }

    const email = input.email.trim().toLowerCase();

    const existingUser = await prisma.user.findUnique({
        where: { email },
    });

    if (existingUser) {
        const existingMembership = await prisma.orgMembership.findUnique({
            where: {
                organizationId_userId: {
                    organizationId: orgId,
                    userId: existingUser.id,
                },
            },
        });

        if (existingMembership) {
            throw new Error("MEMBER_ALREADY_EXISTS");
        }
    }

    const existingInvitation = await prisma.orgInvitation.findFirst({
        where: {
            organizationId: orgId,
            email,
            acceptedAt: null,
            expiresAt: { gt: new Date() },
        },
    });

    if (existingInvitation) {
        throw new Error("INVITATION_ALREADY_EXISTS");
    }

    const token = crypto.randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + INVITATION_TTL_MS);

    return await prisma.orgInvitation.create({
        data: {
            email,
            role: input.role,
            token,
            organizationId: orgId,
            invitedById,
            expiresAt,
        },
    });
}

export async function acceptInvitation(userId: string, token: string) {
    const invitation = await prisma.orgInvitation.findUnique({
        where: { token },
    });

    if (!invitation) {
        throw new Error("INVITATION_NOT_FOUND");
    }

    if (invitation.acceptedAt) {
        throw new Error("INVITATION_ALREADY_ACCEPTED");
    }

    if (invitation.expiresAt <= new Date()) {
        throw new Error("INVITATION_EXPIRED");
    }

    const user = await prisma.user.findUnique({
        where: { id: userId },
    });

    if (!user) {
        throw new Error("USER_NOT_FOUND");
    }

    if (user.email.toLowerCase() !== invitation.email.toLowerCase()) {
        throw new Error("INVITATION_EMAIL_MISMATCH");
    }

    const existingMembership = await prisma.orgMembership.findUnique({
        where: {
            organizationId_userId: {
                organizationId: invitation.organizationId,
                userId,
            },
        },
    });

    if (existingMembership) {
        throw new Error("MEMBER_ALREADY_EXISTS");
    }

    return await prisma.$transaction(async (tx) => {
        const membership = await tx.orgMembership.create({
            data: {
                organizationId: invitation.organizationId,
                userId,
                role: invitation.role,
            },
        });

        await tx.orgInvitation.update({
            where: { id: invitation.id },
            data: { acceptedAt: new Date() },
        });

        return membership;
    });
}

export async function getPendingInvitations(organizationId: string) {
    return await prisma.orgInvitation.findMany({
        where: {
            organizationId,
            acceptedAt: null,
            expiresAt: { gt: new Date() },
        },
        orderBy: { createdAt: "desc" },
    });
}

export async function revokeInvitation(organizationId: string, invitationId: string) {
    const invitation = await prisma.orgInvitation.findFirst({
        where: {
            id: invitationId,
            organizationId,
        },
    });

    if (!invitation) {
        throw new Error("INVITATION_NOT_FOUND");
    }

    if (invitation.acceptedAt) {
        throw new Error("INVITATION_ALREADY_ACCEPTED");
    }

    await prisma.orgInvitation.delete({
        where: { id: invitationId },
    });

    return { message: "Invitation revoked successfully" };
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