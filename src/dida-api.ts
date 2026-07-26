import { requestUrl } from "obsidian";
import {
  CreateTaskInput,
  DashboardData,
  DashboardGroup,
  DashboardTask,
  DidaProject,
  DidaProjectData,
  DidaTag,
  DidaTask,
  UpdateTaskInput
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

  async listTags(): Promise<DidaTag[]> {
    return this.request<DidaTag[]>("/tag");
  }

  async getProjectData(projectId: string): Promise<DidaProjectData> {
    return this.request<DidaProjectData>(`/project/${encodeURIComponent(projectId)}/data`);
  }

  async getTask(projectId: string, taskId: string): Promise<DidaTask> {
    return this.request<DidaTask>(
      `/project/${encodeURIComponent(projectId)}/task/${encodeURIComponent(taskId)}`
    );
  }

  async createTask(input: CreateTaskInput): Promise<DidaTask> {
    return this.request<DidaTask>("/task", "POST", input);
  }

  async updateTask(task: UpdateTaskInput): Promise<DidaTask> {
    return this.request<DidaTask>(`/task/${encodeURIComponent(task.id)}`, "POST", task);
  }

  async completeTask(projectId: string, taskId: string): Promise<void> {
    await this.request<void>(
      `/project/${encodeURIComponent(projectId)}/task/${encodeURIComponent(taskId)}/complete`,
      "POST"
    );
  }

  async deleteTask(projectId: string, taskId: string): Promise<void> {
    await this.request<void>(
      `/project/${encodeURIComponent(projectId)}/task/${encodeURIComponent(taskId)}`,
      "DELETE"
    );
  }

  async getDashboardData(upcomingDays: number, inboxNames: string[]): Promise<DashboardData> {
    const projects = (await this.listProjects()).filter((project) => !project.closed);
    const tagMeta = await this.getTagMeta();
    const projectData: DidaProjectData[] = await Promise.all(
      projects.map(async (project) => {
        try {
          return await this.getProjectData(project.id);
        } catch (error) {
          console.warn(`Failed to load Dida project ${project.name}`, error);
          return { project, tasks: [] };
        }
      })
    );

    const allTasks: DashboardTask[] = projectData
      .flatMap((data): DashboardTask[] =>
        (data.tasks ?? []).map((task): DashboardTask => {
          return {
            id: task.id,
            projectId: task.projectId || data.project.id,
            title: task.title,
            content: task.content,
            desc: task.desc,
            tags: task.tags,
            priority: task.priority,
            status: task.status,
            startDate: task.startDate,
            dueDate: task.dueDate,
            completedTime: task.completedTime,
            timeZone: task.timeZone,
            isAllDay: task.isAllDay,
            projectName: data.project.name,
            projectColor: data.project.color,
            tagColors: tagMeta.colors,
            tagNames: tagMeta.names
          };
        })
      )
      .filter((task) => !isCompleted(task))
      .sort(compareTasks);

    return buildDashboardData(allTasks, projects, upcomingDays, inboxNames);
  }

  private async getTagMeta(): Promise<{
    colors: Record<string, string>;
    names: Record<string, string>;
  }> {
    try {
      const tags = await this.listTags();
      return tags.reduce(
        (meta, tag) => {
          const displayName = tag.label || tag.name;
          const keys = [tag.name, tag.label].filter(isNonEmptyString);

          for (const key of keys) {
            if (tag.color) {
              meta.colors[normalizeTagKey(key)] = tag.color;
            }

            if (displayName) {
              meta.names[normalizeTagKey(key)] = stripTagPrefix(displayName);
            }
          }

          return meta;
        },
        createEmptyTagMeta()
      );
    } catch (error) {
      console.warn("Failed to load Dida tags", error);
      return { colors: {}, names: {} };
    }
  }

  private async request<T>(path: string, method = "GET", body?: unknown): Promise<T> {
    if (!this.apiToken) {
      throw new DidaApiError("Missing Dida365 API token.");
    }

    const response = await requestUrl({
      url: `${this.apiBaseUrl}${path}`,
      method,
      headers: {
        Authorization: `Bearer ${this.apiToken}`,
        Accept: "application/json",
        "Content-Type": "application/json"
      },
      body: body ? JSON.stringify(body) : undefined,
      throw: false
    });

    if (response.status < 200 || response.status >= 300) {
      const responseBody = response.text ? ` ${response.text}` : "";
      throw new DidaApiError(`Dida365 API request failed.${responseBody}`, response.status);
    }

    if (!response.text) {
      return undefined as T;
    }

    const data: unknown = JSON.parse(response.text);
    return data as T;
  }
}

function createEmptyTagMeta(): {
  colors: Record<string, string>;
  names: Record<string, string>;
} {
  return { colors: {}, names: {} };
}

export function buildDashboardData(
  allTasks: DashboardTask[],
  projects: DidaProject[],
  upcomingDays: number,
  inboxNames: string[]
): DashboardData {
  const today = startOfLocalDay(new Date());
  const tomorrow = addDays(today, 1);
  const upcomingEnd = addDays(today, upcomingDays);
  const normalizedInboxNames = inboxNames.map(normalizeName).filter(isNonEmptyString);

  const overdue = allTasks.filter((task) => {
    const taskDate = getTaskDay(task);
    return Boolean(taskDate && taskDate < today);
  });

  const todayTasks = allTasks.filter((task) => {
    const taskDate = getTaskDay(task);
    return Boolean(taskDate && isSameDay(taskDate, today));
  });

  const tomorrowTasks = allTasks.filter((task) => {
    const taskDate = getTaskDay(task);
    return Boolean(taskDate && isSameDay(taskDate, tomorrow));
  });

  const nextSeven = allTasks.filter((task) => {
    const taskDate = getTaskDay(task);
    return Boolean(taskDate && taskDate > tomorrow && taskDate <= upcomingEnd);
  });

  const farFuture = allTasks.filter((task) => {
    const taskDate = getTaskDay(task);
    return Boolean(taskDate && taskDate > upcomingEnd);
  });

  const noDate = allTasks.filter((task) => !getTaskDay(task));
  const inbox = allTasks.filter((task) =>
    normalizedInboxNames.includes(normalizeName(task.projectName))
  );

  const groups: DashboardGroup[] = [
    { id: "overdue", title: "已过期", tasks: overdue },
    { id: "today", title: "今天", tasks: todayTasks },
    { id: "tomorrow", title: "明天", tasks: tomorrowTasks },
    { id: "nextSeven", title: "最近7天", tasks: nextSeven },
    { id: "farFuture", title: "更远", tasks: farFuture },
    { id: "noDate", title: "无日期", tasks: noDate }
  ];

  return {
    allTasks,
    projects,
    groups,
    overdue,
    today: todayTasks,
    tomorrow: tomorrowTasks,
    nextSeven,
    farFuture,
    noDate,
    inbox,
    fetchedAt: new Date()
  };
}

export function groupsForTasks(tasks: DashboardTask[]): DashboardGroup[] {
  const today = startOfLocalDay(new Date());
  const tomorrow = addDays(today, 1);
  const upcomingEnd = addDays(today, 7);

  return [
    {
      id: "overdue",
      title: "已过期",
      tasks: tasks.filter((task) => {
        const taskDate = getTaskDay(task);
        return Boolean(taskDate && taskDate < today);
      })
    },
    {
      id: "today",
      title: "今天",
      tasks: tasks.filter((task) => {
        const taskDate = getTaskDay(task);
        return Boolean(taskDate && isSameDay(taskDate, today));
      })
    },
    {
      id: "tomorrow",
      title: "明天",
      tasks: tasks.filter((task) => {
        const taskDate = getTaskDay(task);
        return Boolean(taskDate && isSameDay(taskDate, tomorrow));
      })
    },
    {
      id: "nextSeven",
      title: "最近7天",
      tasks: tasks.filter((task) => {
        const taskDate = getTaskDay(task);
        return Boolean(taskDate && taskDate > tomorrow && taskDate <= upcomingEnd);
      })
    },
    {
      id: "farFuture",
      title: "更远",
      tasks: tasks.filter((task) => {
        const taskDate = getTaskDay(task);
        return Boolean(taskDate && taskDate > upcomingEnd);
      })
    },
    {
      id: "noDate",
      title: "无日期",
      tasks: tasks.filter((task) => !getTaskDay(task))
    }
  ];
}

export function isCompleted(task: DidaTask): boolean {
  return Boolean(task.completedTime) || (typeof task.status === "number" && task.status !== 0);
}

export function formatDueLabel(task: DidaTask): string {
  const value = task.dueDate || task.startDate;

  if (!value) {
    return "";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  const today = startOfLocalDay(new Date());
  const taskDay = startOfLocalDay(date);

  if (isSameDay(taskDay, today)) {
    return task.isAllDay ? "今天" : `今天 ${formatTime(date)}`;
  }

  if (isSameDay(taskDay, addDays(today, 1))) {
    return task.isAllDay ? "明天" : `明天 ${formatTime(date)}`;
  }

  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    weekday: "short"
  }).format(date);
}

export function getTaskDay(task: DidaTask): Date | null {
  return getDateOnly(task.dueDate || task.startDate);
}

export function isDueBetween(task: DidaTask, start: Date, end: Date): boolean {
  const taskDate = getTaskDay(task);
  return Boolean(taskDate && taskDate >= start && taskDate <= end);
}

export function getRecentSevenTasks(tasks: DashboardTask[]): DashboardTask[] {
  const today = startOfLocalDay(new Date());
  return tasks.filter((task) => isDueBetween(task, today, addDays(today, 7)));
}

export function countProjectTasks(tasks: DashboardTask[], projectId: string): number {
  return tasks.filter((task) => task.projectId === projectId).length;
}

export function compareTasks(a: DashboardTask, b: DashboardTask): number {
  const dateA = getTaskDay(a)?.getTime() ?? Number.MAX_SAFE_INTEGER;
  const dateB = getTaskDay(b)?.getTime() ?? Number.MAX_SAFE_INTEGER;

  if (dateA !== dateB) {
    return dateA - dateB;
  }

  return (b.priority ?? 0) - (a.priority ?? 0) || a.title.localeCompare(b.title);
}

export function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function toApiDate(value: Date): string {
  return value.toISOString();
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

function isNonEmptyString(value: string | undefined): value is string {
  return typeof value === "string" && value.length > 0;
}

export function normalizeTagKey(value: string): string {
  return stripTagPrefix(value).trim().toLocaleLowerCase();
}

function stripTagPrefix(value: string): string {
  return value.trim().replace(/^#/, "");
}
