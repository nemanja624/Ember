import { describe, test, beforeEach, expect, vi } from "vitest";
import { mockDeep, type DeepMockProxy } from "vitest-mock-extended";
import { PrismaClient } from "../../../../generated/prisma/client.js";
import { prisma } from "../../../shared/prisma.js";
import { getMyOrganization, getOrganizationById, updateOrganization } from "../../../org/org.service.js";
import { acceptInvitation, inviteMember } from "../../../org/member.service.js";

vi.mock("../../../shared/prisma.js", () => ({
    prisma: mockDeep<PrismaClient>(),
}));

const prismaMock = prisma as unknown as DeepMockProxy<PrismaClient>;

beforeEach(() => {
    vi.resetAllMocks();
});

describe("getMyOrganization", () => {
    test("throws USER_HAS_NO_ORGANIZATION if organization is not found", async () => {
        prismaMock.orgMembership.findUnique.mockResolvedValue(null);

        await expect(getMyOrganization("non-existent-user-id", "org-123")).rejects.toThrow("USER_HAS_NO_ORGANIZATION");
    });

    test("returns the organization when given a valid userId and organizationId", async () => {
        const fakeOrg = {
            id: "org-123",
            name: "Acme Corp",
            slug: "acme-corp",
            createdAt: new Date(),
        };

        const fakeMembership = {
            id: "mem-1",
            userId: "user-123",
            organizationId: "org-123",
            organization: fakeOrg,
        };

        prismaMock.orgMembership.findUnique.mockResolvedValue(fakeMembership as any);

        const result = await getMyOrganization("user-123", "org-123");

        expect(result).toEqual(fakeOrg);
    });
});

describe("getOrganizationById", () => {
    test("throws ORGANIZATION_NOT_FOUND if organization with given ID does not exist", async () => {
        prismaMock.organization.findUnique.mockResolvedValue(null);

        await expect(getOrganizationById("invalid-id")).rejects.toThrow("ORGANIZATION_NOT_FOUND");
    });

    test("returns organization details by ID", async () => {
        const fakeOrg = { id: "org-123", name: "Ember", slug: "ember" };
        prismaMock.organization.findUnique.mockResolvedValue(fakeOrg as any);

        const result = await getOrganizationById("org-123");

        expect(result).toEqual(fakeOrg);
        expect(prismaMock.organization.findUnique).toHaveBeenCalledWith({
            where: { id: "org-123" },
            include: {
                memberships: {
                    include: {
                        user: {
                            select: {
                                id: true,
                                name: true,
                                email: true,
                            },
                        },
                    },
                },
            },
        });
    });
});

describe("updateOrganization", () => {
    test("updates organization name if name is provided", async () => {
        const updatedOrg = { id: "org-123", name: "New Organization Name", slug: "new-organization-name" };
        prismaMock.organization.update.mockResolvedValue(updatedOrg as any);

        const result = await updateOrganization("org-123", { name: "New Organization Name" });

        expect(result).toEqual(updatedOrg);
        expect(prismaMock.organization.update).toHaveBeenCalledWith({
            where: { id: "org-123" },
            data: {
                name: "New Organization Name",
            },
        });
    });

    test("updates organization without regenerating slug if name is not provided", async () => {
        const updatedOrg = { id: "org-123", name: "New Organization", slug: "new-organization" };
        prismaMock.organization.update.mockResolvedValue(updatedOrg as any);

        const result = await updateOrganization("org-123", {});

        expect(result).toEqual(updatedOrg);
        expect(prismaMock.organization.update).toHaveBeenCalledWith({
            where: { id: "org-123" },
            data: {},
        });
    });
});

describe("inviteMember", () => {
    test("throws INSUFFICIENT_PRIVILEGES if an ADMIN tries to invite an OWNER", async () => {
        await expect(inviteMember("org-123", "inviter-1", { email: "newowner@example.com", role: "OWNER" }, "ADMIN"))
            .rejects.toThrow("INSUFFICIENT_PRIVILEGES");
    });

    test("throws MEMBER_ALREADY_EXISTS if user is already a member of the organization", async () => {
        const fakeUser = { id: "u1", email: "existing@example.com" };
        const fakeMembership = { id: "m1", userId: "u1", organizationId: "o1", role: "MEMBER" };

        prismaMock.user.findUnique.mockResolvedValue(fakeUser as any);
        prismaMock.orgMembership.findUnique.mockResolvedValue(fakeMembership as any);

        await expect(inviteMember("o1", "inviter-1", { email: "existing@example.com", role: "ADMIN" }, "OWNER"))
            .rejects.toThrow("MEMBER_ALREADY_EXISTS");

        expect(prismaMock.orgMembership.findUnique).toHaveBeenCalledWith({
            where: {
                organizationId_userId: {
                    organizationId: "o1",
                    userId: "u1",
                },
            },
        });
    });

    test("throws INVITATION_ALREADY_EXISTS if an active pending invitation already exists", async () => {
        prismaMock.user.findUnique.mockResolvedValue(null);
        prismaMock.orgInvitation.findFirst.mockResolvedValue({ id: "inv-1" } as any);

        await expect(inviteMember("o1", "inviter-1", { email: "pending@example.com", role: "MEMBER" }, "OWNER"))
            .rejects.toThrow("INVITATION_ALREADY_EXISTS");
    });

    test("creates and returns an invitation even if the user has not registered yet", async () => {
        const createdInvitation = {
            id: "inv-1",
            organizationId: "o1",
            invitedById: "inviter-1",
            email: "newmember@example.com",
            role: "ADMIN",
            token: "some-token",
        };

        prismaMock.user.findUnique.mockResolvedValue(null);
        prismaMock.orgInvitation.findFirst.mockResolvedValue(null);
        prismaMock.orgInvitation.create.mockResolvedValue(createdInvitation as any);

        const result = await inviteMember("o1", "inviter-1", {
            email: "newmember@example.com",
            role: "ADMIN",
        }, "OWNER");

        expect(result).toEqual(createdInvitation);
        expect(prismaMock.orgInvitation.create).toHaveBeenCalledWith({
            data: expect.objectContaining({
                organizationId: "o1",
                invitedById: "inviter-1",
                email: "newmember@example.com",
                role: "ADMIN",
                token: expect.any(String),
                expiresAt: expect.any(Date),
            }),
        });
    });
});

describe("acceptInvitation", () => {
    test("throws INVITATION_NOT_FOUND if token does not exist", async () => {
        prismaMock.orgInvitation.findUnique.mockResolvedValue(null);

        await expect(acceptInvitation("u1", "missing-token")).rejects.toThrow("INVITATION_NOT_FOUND");
    });

    test("throws INVITATION_ALREADY_ACCEPTED if invitation was already accepted", async () => {
        prismaMock.orgInvitation.findUnique.mockResolvedValue({
            id: "inv-1",
            acceptedAt: new Date(),
            expiresAt: new Date(Date.now() + 60_000),
        } as any);

        await expect(acceptInvitation("u1", "used-token")).rejects.toThrow("INVITATION_ALREADY_ACCEPTED");
    });

    test("throws INVITATION_EXPIRED if invitation has expired", async () => {
        prismaMock.orgInvitation.findUnique.mockResolvedValue({
            id: "inv-1",
            acceptedAt: null,
            expiresAt: new Date(Date.now() - 60_000),
        } as any);

        await expect(acceptInvitation("u1", "expired-token")).rejects.toThrow("INVITATION_EXPIRED");
    });

    test("throws INVITATION_EMAIL_MISMATCH if accepting user's email differs from invitation email", async () => {
        prismaMock.orgInvitation.findUnique.mockResolvedValue({
            id: "inv-1",
            email: "invited@example.com",
            acceptedAt: null,
            expiresAt: new Date(Date.now() + 60_000),
        } as any);
        prismaMock.user.findUnique.mockResolvedValue({
            id: "u1",
            email: "someoneelse@example.com",
        } as any);

        await expect(acceptInvitation("u1", "valid-token")).rejects.toThrow("INVITATION_EMAIL_MISMATCH");
    });

    test("creates membership and marks invitation accepted in a transaction", async () => {
        const fakeMembership = { id: "m1", organizationId: "o1", userId: "u1", role: "MEMBER" };

        prismaMock.orgInvitation.findUnique.mockResolvedValue({
            id: "inv-1",
            organizationId: "o1",
            email: "invited@example.com",
            role: "MEMBER",
            acceptedAt: null,
            expiresAt: new Date(Date.now() + 60_000),
        } as any);
        prismaMock.user.findUnique.mockResolvedValue({
            id: "u1",
            email: "invited@example.com",
        } as any);
        prismaMock.orgMembership.findUnique.mockResolvedValue(null);
        (prismaMock.$transaction as any).mockImplementation((cb: any) => cb(prismaMock));
        prismaMock.orgMembership.create.mockResolvedValue(fakeMembership as any);
        prismaMock.orgInvitation.update.mockResolvedValue({} as any);

        const result = await acceptInvitation("u1", "valid-token");

        expect(result).toEqual(fakeMembership);
        expect(prismaMock.orgMembership.create).toHaveBeenCalledWith({
            data: { organizationId: "o1", userId: "u1", role: "MEMBER" },
        });
        expect(prismaMock.orgInvitation.update).toHaveBeenCalledWith({
            where: { id: "inv-1" },
            data: { acceptedAt: expect.any(Date) },
        });
    });
});