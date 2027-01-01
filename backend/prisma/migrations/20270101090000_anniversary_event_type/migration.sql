-- Anniversaries are an event type of their own: their own checklist and their own invitations.
ALTER TYPE "WorkspaceEventType" ADD VALUE IF NOT EXISTS 'ANNIVERSARY' AFTER 'ENGAGEMENT';
