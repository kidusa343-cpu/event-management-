import type { OrgRole, PlatformRole, WorkspaceRole } from '@event-platform/shared';

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  emailVerifiedAt: Date | null;
  platformRole: PlatformRole;
  createdAt: Date;
}

export interface AuthContext {
  user: AuthUser;
  sessionId: string;
  csrfTokenHash: string;
}

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      auth?: AuthContext;
      membership?: { organizationId: string; role: OrgRole };
      /** Set by requireWorkspace for `/workspaces/:workspaceId/**`. */
      workspace?: { workspaceId: string; ownerId: string; userId: string; role: WorkspaceRole; archived: boolean };
    }
  }
}
