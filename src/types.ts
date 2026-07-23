export interface DidaDashboardSettings {
  apiToken: string;
  apiBaseUrl: string;
  upcomingDays: number;
  inboxProjectNames: string;
  autoOpenDashboard: boolean;
}

export const DEFAULT_SETTINGS: DidaDashboardSettings = {
  apiToken: "",
  apiBaseUrl: "https://api.dida365.com/open/v1",
  upcomingDays: 7,
  inboxProjectNames: "Inbox,收集箱,收件箱",
  autoOpenDashboard: false
};

export interface DidaProject {
  id: string;
  name: string;
  closed?: boolean;
  groupId?: string;
  kind?: string;
}

export interface DidaTask {
  id: string;
  projectId: string;
  title: string;
  content?: string;
  desc?: string;
  priority?: number;
  status?: number;
  startDate?: string;
  dueDate?: string;
  completedTime?: string;
  timeZone?: string;
  isAllDay?: boolean;
}

export interface DashboardTask extends DidaTask {
  projectName: string;
}

export interface DidaProjectData {
  project: DidaProject;
  tasks?: DidaTask[];
  columns?: unknown[];
}

export interface DashboardData {
  todayActive: DashboardTask[];
  todayCompleted: DashboardTask[];
  upcoming: DashboardTask[];
  inbox: DashboardTask[];
  fetchedAt: Date;
}
