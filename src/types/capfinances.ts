export type UserRole = 'super_admin' | 'admin' | 'manager' | 'collaborator';
export type AccountStatus = 'pending' | 'active' | 'disabled' | 'refused';

export interface UserPermissions {
  canCreateTasks: boolean;
  canExportExcel: boolean;
  canManageCategories: boolean;
  canManageUsers: boolean;
  canPublishAnnouncements: boolean;
  canViewAllTeams: boolean;
  canViewAudit: boolean;
  canManageHelp: boolean;
}

export interface DirectoryProfile {
  uid: string;
  firstName: string;
  lastName: string;
  displayName: string;
  role: UserRole;
  status: AccountStatus;
  teamIds: string[];
  permissions: UserPermissions;
  avatarColor: string;
  lastActivityAt: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProfilePrivate {
  uid: string;
  email: string;
  username: string;
  phone: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Team {
  id: string;
  name: string;
  description: string;
  managerIds: string[];
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ActivityCategory {
  id: string;
  name: string;
  color: string;
  order: number;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type FormFieldType =
  | 'short_text'
  | 'long_text'
  | 'number'
  | 'date'
  | 'select'
  | 'checkbox'
  | 'attachment';

export interface ActivityFormField {
  id: string;
  categoryId: string;
  label: string;
  type: FormFieldType;
  required: boolean;
  order: number;
  options: string[];
  placeholder: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ActivityMode = 'structured' | 'free';
export type PriorityLevel = 'low' | 'normal' | 'urgent';
export type ActivityStatus = 'recorded' | 'in_review' | 'validated';

export interface Activity {
  id: string;
  authorId: string;
  authorName: string;
  teamIds: string[];
  categoryId: string;
  categoryName: string;
  mode: ActivityMode;
  title: string;
  description: string;
  formData: Record<string, string | number | boolean>;
  priority: PriorityLevel;
  status: ActivityStatus;
  date: string; // YYYY-MM-DD
  locked: boolean;
  lockedBy: string;
  attachmentCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ActivityComment {
  id: string;
  activityId: string;
  authorId: string;
  authorName: string;
  content: string;
  createdAt?: unknown;
}

export interface ActivityAttachment {
  id: string;
  activityId: string;
  authorId: string;
  fileName: string;
  mimeType: 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp';
  sizeBytes: number;
  dataUrl: string;
  createdAt?: unknown;
}

export type ObjectiveType = 'individual' | 'team';
export type ObjectiveMetric = 'total_activities' | 'category_activities';
export type PeriodType = 'week' | 'month' | 'custom';

export interface Objective {
  id: string;
  title: string;
  type: ObjectiveType;
  targetUserId: string;
  targetTeamId: string;
  metric: ObjectiveMetric;
  categoryId: string;
  targetValue: number;
  periodType: PeriodType;
  startDate: string;
  endDate: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type TaskStatus = 'todo' | 'in_progress' | 'done';

export interface TaskItem {
  id: string;
  title: string;
  description: string;
  assigneeId: string;
  assigneeName: string;
  teamId: string;
  priority: PriorityLevel;
  status: TaskStatus;
  dueDate: string;
  createdBy: string;
  createdByName: string;
  completedAt: string;
  overdueNotified: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Announcement {
  id: string;
  title: string;
  content: string;
  authorId: string;
  authorName: string;
  targetType: 'all' | 'teams' | 'users';
  targetTeamIds: string[];
  targetUserIds: string[];
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type NotificationType =
  | 'announcement'
  | 'task'
  | 'task_overdue'
  | 'comment'
  | 'message'
  | 'reminder'
  | 'account';

export interface AppNotification {
  id: string;
  recipientId: string;
  type: NotificationType;
  title: string;
  message: string;
  linkTab: string;
  referenceId: string;
  read: boolean;
  createdAt?: unknown;
}

export interface Conversation {
  id: string;
  name: string;
  type: 'team' | 'group' | 'direct';
  teamId: string;
  participantIds: string[];
  createdBy: string;
  lastMessagePreview: string;
  lastMessageAt?: unknown;
  createdAt?: unknown;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  content: string;
  createdAt?: unknown;
}

export interface GeneralSettingsData {
  companyName: string;
  onboardingWizardCompleted: boolean;
  weekStartDay: number; // 0 = Dimanche, 1 = Lundi ... 6 = Samedi
  weekEndDay: number;
  retentionDays: number;
  archiveBeforeDelete: boolean;
  leaderboardMetric: 'total_activities' | 'validated_activities' | 'contracts';
  leaderboardPeriod: 'week' | 'month';
}

export interface ReminderSettingsData {
  enabled: boolean;
  reminderDay: number; // 0-6
  reminderHour: string; // HH:mm
  frequency: 'weekly' | 'biweekly' | 'daily_weekdays';
  maxReminders: number;
  tone: 'warm' | 'professional' | 'firm';
  signature: string;
  lastRunDate: string;
}

export interface ExportSettingsData {
  defaultFormat: 'A' | 'B' | 'C';
  includeLockedOnly: boolean;
  emailIntegrationEnabled: boolean;
  defaultRecipientEmail: string;
}

export interface ExportRecord {
  id: string;
  createdBy: string;
  createdByName: string;
  format: 'A' | 'B' | 'C';
  periodLabel: string;
  startDate: string;
  endDate: string;
  rowCount: number;
  deliveryMode: 'download' | 'email';
  createdAt?: unknown;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorName: string;
  actionType: string;
  targetType: string;
  targetId: string;
  targetLabel: string;
  details: string;
  createdAt?: unknown;
}

export interface HelpCategory {
  id: string;
  title: string;
  description: string;
  order: number;
  createdAt?: unknown;
}

export interface HelpArticle {
  id: string;
  categoryId: string;
  title: string;
  summary: string;
  steps: string[];
  tips: string;
  warnings: string;
  targetRoles: UserRole[];
  published: boolean;
  order: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserOnboarding {
  uid: string;
  tourCompleted: boolean;
  tourDismissed: boolean;
  lastStep: number;
  completedArticleIds: string[];
  updatedAt?: unknown;
}

export type AppTab =
  | 'dashboard'
  | 'activities'
  | 'excel'
  | 'calendar'
  | 'objectives'
  | 'tasks'
  | 'messaging'
  | 'team_access'
  | 'settings_audit'
  | 'help';
