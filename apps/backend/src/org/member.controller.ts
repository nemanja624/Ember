import type { Request, Response, NextFunction } from "express";
import * as memberService from "./member.service.js";

export async function inviteMember(req: Request, res: Response, next: NextFunction) {
    try {
        const organizationId = req.params.id as string;
        const invitation = await memberService.inviteMember(
            organizationId,
            req.user!.userId,
            req.body,
            req.membership!.role,
        );

        return res.status(201).json({ data: invitation });
    }
    catch (err) {
        next(err);
    }
}

export async function acceptInvitation(req: Request, res: Response, next: NextFunction) {
    try {
        const membership = await memberService.acceptInvitation(
            req.user!.userId,
            req.body.token,
        );

        return res.status(200).json({ data: membership });
    }
    catch (err) {
        next(err);
    }
}

export async function getPendingInvitations(req: Request, res: Response, next: NextFunction) {
    try {
        const organizationId = req.params.id as string;
        const invitations = await memberService.getPendingInvitations(organizationId);

        return res.status(200).json({ data: invitations });
    }
    catch (err) {
        next(err);
    }
}

export async function revokeInvitation(req: Request, res: Response, next: NextFunction) {
    try {
        const organizationId = req.params.id as string;
        const invitationId = req.params.invitationId as string;

        const result = await memberService.revokeInvitation(organizationId, invitationId);

        return res.status(200).json({ data: result });
    }
    catch (err) {
        next(err);
    }
}

export async function updateMemberRole(req: Request, res: Response, next: NextFunction) {
    try {
        const organizationId = req.params.id as string;
        const userId = req.params.userId as string;
        const { role } = req.body;

        const updatedMembership = await memberService.updateMemberRole(
            organizationId,
            userId,
            role,
            req.membership!.role,
        );

        return res.status(200).json({ data: updatedMembership });
    }
    catch (err) {
        next(err);
    }
}

export async function removeMember(req: Request, res: Response, next: NextFunction) {
    try {
        const organizationId = req.params.id as string;
        const userId = req.params.userId as string;

        const result = await memberService.removeMember(organizationId, userId, req.membership!.role);

        return res.status(200).json({ data: result });
    }
    catch (err) {
        next(err);
    }
}