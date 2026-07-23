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
  inboxProjectNames: "Inbox",
  autoOpenDashboard: false
};

export interface DidaProject {
  id: string;
  name: string;
  color?: string;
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
  tags?: string[];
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
  projectColor?: string;
}

export interface DidaProjectData {
  project: DidaProject;
  tasks?: DidaTask[];
  columns?: unknown[];
}

export interface DashboardGroup {
  id: "overdue" | "today" | "tomorrow" | "nextSeven" | "noDate";
  title: string;
  tasks: DashboardTask[];
}

export interface DashboardData {
  allTasks: DashboardTask[];
  projects: DidaProject[];
  groups: DashboardGroup[];
  overdue: DashboardTask[];
  today: DashboardTask[];
  tomorrow: DashboardTask[];
  nextSeven: DashboardTask[];
  noDate: DashboardTask[];
  inbox: DashboardTask[];
  fetchedAt: Date;
}
