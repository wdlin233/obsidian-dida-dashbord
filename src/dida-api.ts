import { requestUrl } from "obsidian";
import {
  DashboardData,
  DashboardTask,
  DidaProject,
  DidaProjectData,
  DidaTask
} from "./types";

interface DidaApiOptions {
  apiBaseUrl: string;
  apiToken: string;
}

export class DidaApiError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
  }
}

export class DidaApiClient {
  private readonly apiBaseUrl: string;
  private readonly apiToken: string;

  constructor(options: DidaApiOptions) {
    this.apiBaseUrl = options.apiBaseUrl.replace(/\/+$/, "");
    this.apiToken = options.apiToken.trim();
  }

  async testConnection(): Promise<DidaProject[]> {
    return this.listProjects();
  }

  async listProjects(): Promise<DidaProject[]> {
    return this.request<DidaProject[]>("/project");
  }

  async getProjectData(projectId: string): Promise<DidaProjectData> {
    return this.request<DidaProjectData>(`/project/${encodeURIComponent(projectId)}/data`);
  }

  async getTask(projectId: string, taskId: string): Promise<DidaTask> {
    return this.request<DidaTask>(
      `/project/${encodeURIComponent(projectId)}/task/${encodeURIComponent(taskId)}`
    );
  }

  async completeTask(projectId: string, taskId: string): Promise<void> {
    await this.request<void>(
      `/project/${encodeURIComponent(projectId)}/task/${encodeURIComponent(taskId)}/complete`,
      "POST"
    );
  }

  async getDashboardData(upcomingDays: number, inboxNames: string[]): Promise<DashboardData> {
    const projects = (await this.listProjects()).filter((project) => !project.closed);
    const projectData = await Promise.all(
      projects.map(async (project) => {
        try {
          return await this.getProjectData(project.id);
        } catch (error) {
          console.warn(`Failed to load Dida project ${project.name}`, error);
          return { project, tasks: [] };
        }
      })
    );

    const allTasks = projectData.flatMap((data) =>
      (data.tasks ?? []).map((task) => ({
        ...task,
        projectId: task.projectId || data.project.id,
        projectName: data.project.name
      }))
    );

    return buildDashboardData(allTasks, upcomingDays, inboxNames);
  }

  private async request<T>(path: string, method = "GET"): Promise<T> {
    if (!this.apiToken) {
      throw new DidaApiError("Missing Dida365 API token.");
    }

    const response = await requestUrl({
      url: `${this.apiBaseUrl}${path}`,
      method,
      headers: {
        Authorization: `Bearer ${this.apiToken}`,
        Accept: "application/json"
      },
      throw: false
    });

    if (response.status < 200 || response.status >= 300) {
      const body = response.text ? ` ${response.text}` : "";
      throw new DidaApiError(`Dida365 API request failed.${body}`, response.status);
    }

    if (!response.text) {
      return undefined as T;
    }

    return response.json as T;
  }
}

export function buildDashboardData(
  tasks: DashboardTask[],
  upcomingDays: number,
  inboxNames: string[]
): DashboardData {
  const today = startOfLocalDay(new Date());
  const upcomingEnd = addDays(today, upcomingDays);
  const normalizedInboxNames = inboxNames.map(normalizeName).filter(Boolean);

  const sortedTasks = [...tasks].sort(compareTasks);
  const todayActive: DashboardTask[] = [];
  const todayCompleted: DashboardTask[] = [];
  const upcoming: DashboardTask[] = [];
  const inbox: DashboardTask[] = [];

  for (const task of sortedTasks) {
    const taskDate = getTaskDate(task);
    const completedDate = getDateOnly(task.completedTime);
    const isDone = isCompleted(task);

    if (taskDate && isSameDay(taskDate, today)) {
      if (isDone) {
        todayCompleted.push(task);
      } else {
        todayActive.push(task);
      }
    } else if (isDone && completedDate && isSameDay(completedDate, today)) {
      todayCompleted.push(task);
    }

    if (!isDone && taskDate && taskDate > today && taskDate <= upcomingEnd) {
      upcoming.push(task);
    }

    if (!isDone && normalizedInboxNames.includes(normalizeName(task.projectName))) {
      inbox.push(task);
    }
  }

  return {
    todayActive,
    todayCompleted,
    upcoming,
    inbox,
    fetchedAt: new Date()
  };
}

export function isCompleted(task: DidaTask): boolean {
  return Boolean(task.completedTime) || (typeof task.status === "number" && task.status !== 0);
}

export function priorityLabel(priority?: number): string {
  if (priority === 5) {
    return "High";
  }

  if (priority === 3) {
    return "Medium";
  }

  if (priority === 1) {
    return "Low";
  }

  return "None";
}

export function priorityClass(priority?: number): string {
  if (priority === 5 || priority === 3 || priority === 1) {
    return String(priority);
  }

  return "0";
}

export function formatDueLabel(task: DidaTask): string {
  const value = task.dueDate || task.startDate;

  if (!value) {
    return "No due date";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  const today = startOfLocalDay(new Date());
  const taskDay = startOfLocalDay(date);

  if (isSameDay(taskDay, today)) {
    return task.isAllDay ? "Today" : `Today ${formatTime(date)}`;
  }

  if (isSameDay(taskDay, addDays(today, 1))) {
    return task.isAllDay ? "Tomorrow" : `Tomorrow ${formatTime(date)}`;
  }

  const dateLabel = new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    weekday: "short"
  }).format(date);

  return task.isAllDay ? dateLabel : `${dateLabel} ${formatTime(date)}`;
}

function compareTasks(a: DashboardTask, b: DashboardTask): number {
  const dateA = getTaskDate(a)?.getTime() ?? Number.MAX_SAFE_INTEGER;
  const dateB = getTaskDate(b)?.getTime() ?? Number.MAX_SAFE_INTEGER;

  if (dateA !== dateB) {
    return dateA - dateB;
  }

  return (b.priority ?? 0) - (a.priority ?? 0) || a.title.localeCompare(b.title);
}

function getTaskDate(task: DidaTask): Date | null {
  return getDateOnly(task.dueDate || task.startDate);
}

function getDateOnly(value?: string): Date | null {
  if (!value) {
    return null;
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return startOfLocalDay(date);
}

function formatTime(date: Date): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit"
  }).format(date);
}

function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function normalizeName(value: string): string {
  return value.trim().toLocaleLowerCase();
}
