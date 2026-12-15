import { describe, test, beforeEach, afterAll, expect } from "vitest";
import request from "supertest";
import { app } from "../../app.js";
import { resetDatabase } from "../helpers/db.js";
import { prisma } from "../../shared/prisma.js";
import { signAccessToken } from "../../shared/jwt.js";
import { getMyOrganization, getOrganizationById, updateOrganization } from "../../org/org.service.js";
import {
  acceptInvitation,
  getPendingInvitations,
  inviteMember,
  removeMember,
  revokeInvitation,
  updateMemberRole,
} from "../../org/member.service.js";

async function createTestUser(overrides: Partial<Parameters<typeof prisma.user.create>[0]["data"]> = {}) {
  return await prisma.user.create({
    data: {
      name: "Test User",
      email: `user_${Date.now()}_${Math.random().toString(36).substring(7)}@example.com`,
      passwordHash: "hashedPassword123",
      ...overrides,
    },
  });
}

async function createTestOrg(overrides: Partial<Parameters<typeof prisma.organization.create>[0]["data"]> = {}) {
  return await prisma.organization.create({
    data: {
      name: "Test Organization",
      slug: `test-org-${Date.now()}-${Math.random().toString(36).substring(7)}`,
      ...overrides,
    },
  });
}

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("Organization & Member Integration Tests", () => {
  describe("Organization Service", () => {
    test("should create an organization, add a user, and fetch the organization", async () => {
      const user = await createTestUser({
        email: "test_org_owner@example.com",
        name: "John Doe",
      });

      const org = await createTestOrg({
        name: "Test Org",
        slug: "test-org",
      });

      await prisma.orgMembership.create({
        data: {
          userId: user.id,
          organizationId: org.id,
          role: "OWNER",
        },
      });

      const myOrg = await getMyOrganization(user.id, org.id);
      const fetchedOrg = await getOrganizationById(org.id);

      expect(myOrg.id).toBe(org.id);
      expect(myOrg.name).toBe("Test Org");
      expect(fetchedOrg.id).toBe(org.id);
      expect(fetchedOrg.memberships).toHaveLength(1);
      expect(fetchedOrg.memberships[0]?.user.email).toBe("test_org_owner@example.com");
    });

    test("should throw error if user has no membership in organization", async () => {
      const user = await createTestUser();
      const org = await createTestOrg();

      await expect(getMyOrganization(user.id, org.id)).rejects.toThrow("USER_HAS_NO_ORGANIZATION");
    });

    test("should throw error if organization by ID does not exist", async () => {
      await expect(getOrganizationById("non-existent-id")).rejects.toThrow("ORGANIZATION_NOT_FOUND");
    });

    test("should update organization details", async () => {
      const org = await createTestOrg({ name: "Old Name", slug: "old-name" });

      const updatedOrg = await updateOrganization(org.id, { name: "New Name" });

      expect(updatedOrg.name).toBe("New Name");

      const checkDb = await prisma.organization.findUnique({
        where: { id: org.id },
      });

      expect(checkDb?.name).toBe("New Name");
    });
  });

  describe("Member Service (inviteMember & acceptInvitation)", () => {
    test("should create an invitation and allow the invited user to accept it", async () => {
      const org = await createTestOrg({ name: "Invite Org", slug: "invite-org" });
      const owner = await createTestUser({ email: "owner@example.com", name: "Owner" });
      const invitedUser = await createTestUser({ email: "invite@example.com", name: "Invite Me" });

      await prisma.orgMembership.create({
        data: { userId: owner.id, organizationId: org.id, role: "OWNER" },
      });

      const invitation = await inviteMember(org.id, owner.id, {
        email: "invite@example.com",
        role: "ADMIN",
      }, "OWNER");

      expect(invitation.email).toBe("invite@example.com");
      expect(invitation.role).toBe("ADMIN");
      expect(invitation.token).toBeTypeOf("string");
      expect(invitation.acceptedAt).toBeNull();

      const pending = await getPendingInvitations(org.id);
      expect(pending).toHaveLength(1);

      const membership = await acceptInvitation(invitedUser.id, invitation.token);
      expect(membership.userId).toBe(invitedUser.id);
      expect(membership.organizationId).toBe(org.id);
      expect(membership.role).toBe("ADMIN");

      const updatedInvitation = await prisma.orgInvitation.findUnique({
        where: { id: invitation.id },
      });
      expect(updatedInvitation?.acceptedAt).not.toBeNull();

      const pendingAfter = await getPendingInvitations(org.id);
      expect(pendingAfter).toHaveLength(0);
    });

    test("should create an invitation even if the invited email has not registered yet", async () => {
      const org = await createTestOrg({ name: "My Org", slug: "my-org" });
      const owner = await createTestUser({ email: "owner@example.com" });

      const invitation = await inviteMember(org.id, owner.id, {
        email: "future-user@example.com",
        role: "MEMBER",
      }, "OWNER");

      expect(invitation.email).toBe("future-user@example.com");
      expect(invitation.acceptedAt).toBeNull();
    });

    test("should throw INVITATION_ALREADY_EXISTS if an active invitation already exists", async () => {
      const org = await createTestOrg({ name: "My Org", slug: "my-org" });
      const owner = await createTestUser({ email: "owner@example.com" });

      await inviteMember(org.id, owner.id, { email: "pending@example.com", role: "MEMBER" }, "OWNER");

      await expect(
        inviteMember(org.id, owner.id, { email: "pending@example.com", role: "MEMBER" }, "OWNER")
      ).rejects.toThrow("INVITATION_ALREADY_EXISTS");
    });

    test("should throw MEMBER_ALREADY_EXISTS if user is already a member", async () => {
      const org = await createTestOrg({ name: "My Org", slug: "my-org" });
      const owner = await createTestUser({ email: "owner@example.com" });
      const user = await createTestUser({ email: "member@example.com" });

      await prisma.orgMembership.create({
        data: { userId: user.id, organizationId: org.id, role: "MEMBER" },
      });

      await expect(
        inviteMember(org.id, owner.id, { email: "member@example.com", role: "MEMBER" }, "OWNER")
      ).rejects.toThrow("MEMBER_ALREADY_EXISTS");
    });

    test("should throw INSUFFICIENT_PRIVILEGES if an ADMIN tries to invite an OWNER", async () => {
      const org = await createTestOrg({ name: "My Org", slug: "my-org" });
      const admin = await createTestUser({ email: "admin@example.com" });

      await expect(
        inviteMember(org.id, admin.id, { email: "newowner@example.com", role: "OWNER" }, "ADMIN")
      ).rejects.toThrow("INSUFFICIENT_PRIVILEGES");
    });

    test("should reject accepting an invitation with a mismatched email", async () => {
      const org = await createTestOrg();
      const owner = await createTestUser({ email: "owner@example.com" });
      const wrongUser = await createTestUser({ email: "wrong@example.com" });

      const invitation = await inviteMember(org.id, owner.id, {
        email: "right@example.com",
        role: "MEMBER",
      }, "OWNER");

      await expect(acceptInvitation(wrongUser.id, invitation.token)).rejects.toThrow("INVITATION_EMAIL_MISMATCH");
    });

    test("should allow revoking a pending invitation", async () => {
      const org = await createTestOrg();
      const owner = await createTestUser({ email: "owner@example.com" });

      const invitation = await inviteMember(org.id, owner.id, {
        email: "revoke@example.com",
        role: "VIEWER",
      }, "OWNER");

      const res = await revokeInvitation(org.id, invitation.id);
      expect(res.message).toBe("Invitation revoked successfully");

      await expect(acceptInvitation(owner.id, invitation.token)).rejects.toThrow("INVITATION_NOT_FOUND");
    });

    test("HTTP flow: POST /org/:id/invitations and POST /org/invitations/accept", async () => {
      const org = await createTestOrg();
      const owner = await createTestUser({ email: "owner@example.com" });
      const invitee = await createTestUser({ email: "invitee@example.com" });

      await prisma.orgMembership.create({
        data: { userId: owner.id, organizationId: org.id, role: "OWNER" },
      });

      const ownerToken = signAccessToken({
        userId: owner.id,
        organizationId: org.id,
        role: "OWNER",
      });

      const inviteeToken = signAccessToken({
        userId: invitee.id,
        organizationId: org.id,
        role: "VIEWER",
      });

      const inviteRes = await request(app)
        .post(`/org/${org.id}/invitations`)
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ email: "invitee@example.com", role: "MEMBER" });

      expect(inviteRes.status).toBe(201);
      expect(inviteRes.body.data.token).toBeTypeOf("string");

      const acceptRes = await request(app)
        .post("/org/invitations/accept")
        .set("Authorization", `Bearer ${inviteeToken}`)
        .send({ token: inviteRes.body.data.token });

      expect(acceptRes.status).toBe(200);
      expect(acceptRes.body.data.role).toBe("MEMBER");
      expect(acceptRes.body.data.userId).toBe(invitee.id);
    });
  });

  describe("Member Service (updateMemberRole)", () => {
    test("should successfully update a member's role", async () => {
      const org = await createTestOrg();
      const user = await createTestUser();

      await prisma.orgMembership.create({
        data: { userId: user.id, organizationId: org.id, role: "MEMBER" },
      });

      const updated = await updateMemberRole(org.id, user.id, "ADMIN", "OWNER");

      expect(updated.role).toBe("ADMIN");

      const membershipInDb = await prisma.orgMembership.findUnique({
        where: { organizationId_userId: { organizationId: org.id, userId: user.id } },
      });

      expect(membershipInDb?.role).toBe("ADMIN");
    });

    test("should throw error when attempting to demote the last OWNER", async () => {
      const org = await createTestOrg();
      const owner = await createTestUser();

      await prisma.orgMembership.create({
        data: { userId: owner.id, organizationId: org.id, role: "OWNER" },
      });

      await expect(updateMemberRole(org.id, owner.id, "MEMBER", "OWNER")).rejects.toThrow("CANNOT_CHANGE_LAST_OWNER_ROLE");
    });

    test("should allow demoting an OWNER if another OWNER exists", async () => {
      const org = await createTestOrg();
      const owner1 = await createTestUser();
      const owner2 = await createTestUser();

      await prisma.orgMembership.createMany({
        data: [
          { userId: owner1.id, organizationId: org.id, role: "OWNER" },
          { userId: owner2.id, organizationId: org.id, role: "OWNER" },
        ],
      });

      const updated = await updateMemberRole(org.id, owner1.id, "MEMBER", "OWNER");

      expect(updated.role).toBe("MEMBER");
    });

    test("should throw error when an ADMIN tries to demote an OWNER or promote to OWNER", async () => {
      const org = await createTestOrg();
      const owner = await createTestUser();
      const member = await createTestUser();

      await prisma.orgMembership.createMany({
        data: [
          { userId: owner.id, organizationId: org.id, role: "OWNER" },
          { userId: member.id, organizationId: org.id, role: "MEMBER" },
        ],
      });

      await expect(updateMemberRole(org.id, owner.id, "MEMBER", "ADMIN")).rejects.toThrow("INSUFFICIENT_PRIVILEGES");
      await expect(updateMemberRole(org.id, member.id, "OWNER", "ADMIN")).rejects.toThrow("INSUFFICIENT_PRIVILEGES");
    });
  });

  describe("Member Service (removeMember)", () => {
    test("should successfully remove a non-owner member", async () => {
      const org = await createTestOrg();
      const user = await createTestUser();

      await prisma.orgMembership.create({
        data: { userId: user.id, organizationId: org.id, role: "MEMBER" },
      });

      const result = await removeMember(org.id, user.id, "OWNER");

      expect(result.message).toBe("Member removed successfully");

      const membershipInDb = await prisma.orgMembership.findUnique({
        where: { organizationId_userId: { organizationId: org.id, userId: user.id } },
      });

      expect(membershipInDb).toBeNull();
    });

    test("should throw error if membership is not found", async () => {
      const org = await createTestOrg();
      const user = await createTestUser();

      await expect(removeMember(org.id, user.id, "OWNER")).rejects.toThrow("MEMBERSHIP_NOT_FOUND");
    });

    test("should throw error when attempting to remove the last OWNER", async () => {
      const org = await createTestOrg();
      const owner = await createTestUser();

      await prisma.orgMembership.create({
        data: { userId: owner.id, organizationId: org.id, role: "OWNER" },
      });

      await expect(removeMember(org.id, owner.id, "OWNER")).rejects.toThrow("CANNOT_REMOVE_LAST_OWNER");
    });

    test("should throw error when an ADMIN tries to remove an OWNER", async () => {
      const org = await createTestOrg();
      const owner = await createTestUser();

      await prisma.orgMembership.create({
        data: { userId: owner.id, organizationId: org.id, role: "OWNER" },
      });

      await expect(removeMember(org.id, owner.id, "ADMIN")).rejects.toThrow("INSUFFICIENT_PRIVILEGES");
    });
  });
});