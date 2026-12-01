import type { AccountRole } from '@/lib/auth/roles';
import {
  canAccessPlatformAdmin,
  canApproveWorkflows,
  canEditSettings,
  canManageMembers,
  canOperateCrm,
  canViewTeamReports,
} from '@/lib/auth/roles';

export interface RoleCapabilityMatrix {
  role: AccountRole;
  canViewDashboard: boolean;
  canOperateCrm: boolean;
  canApproveWorkflows: boolean;
  canViewTeamReports: boolean;
  canEditSettings: boolean;
  canManageMembers: boolean;
  canAccessPlatformAdmin: boolean;
}

export function getRoleCapabilities(role: AccountRole): RoleCapabilityMatrix {
  return {
    role,
    canViewDashboard: true,
    canOperateCrm: canOperateCrm(role),
    canApproveWorkflows: canApproveWorkflows(role),
    canViewTeamReports: canViewTeamReports(role),
    canEditSettings: canEditSettings(role),
    canManageMembers: canManageMembers(role),
    canAccessPlatformAdmin: canAccessPlatformAdmin(role),
  };
}

export function canPerformPlatformAction(
  role: AccountRole,
  action:
    | 'create_lead'
    | 'assign_lead'
    | 'approve_campaign'
    | 'approve_ai_recommendation'
    | 'escalate_task'
    | 'manage_platform',
): boolean {
  switch (action) {
    case 'create_lead':
    case 'assign_lead':
    case 'escalate_task':
      return canOperateCrm(role);
    case 'approve_campaign':
    case 'approve_ai_recommendation':
      return canApproveWorkflows(role);
    case 'manage_platform':
      return canAccessPlatformAdmin(role);
  }
}
