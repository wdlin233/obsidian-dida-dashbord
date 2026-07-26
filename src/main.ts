import { Notice, Plugin, WorkspaceLeaf } from "obsidian";
import { DidaApiClient } from "./dida-api";
import { DidaDashboardView, VIEW_TYPE_DIDA_DASHBOARD } from "./dashboard-view";
import { DidaDashboardSettingTab } from "./settings-tab";
import {
  CreateTaskInput,
  DashboardData,
  DEFAULT_SETTINGS,
  DidaDashboardSettings,
  DidaProject,
  DidaTask,
  UpdateTaskInput
} from "./types";
import { toApiDate } from "./dida-api";

export default class DidaDashboardPlugin extends Plugin {
  settings: DidaDashboardSettings = DEFAULT_SETTINGS;

  async onload(): Promise<void> {
    await this.loadSettings();

    this.registerView(
      VIEW_TYPE_DIDA_DASHBOARD,
      (leaf: WorkspaceLeaf) => new DidaDashboardView(leaf, this)
    );

    this.addRibbonIcon("list-checks", "Dida Dashboard", () => {
      void this.activateView();
    });

    this.addCommand({
      id: "open-dashboard",
      name: "Open dashboard",
      callback: () => {
        void this.activateView();
      }
    });

    this.addSettingTab(new DidaDashboardSettingTab(this));

    if (this.settings.autoOpenDashboard) {
      this.app.workspace.onLayoutReady(() => {
        void this.activateView();
      });
    }
  }

  async loadSettings(): Promise<void> {
    const loadedData: unknown = await this.loadData();
    this.settings = Object.assign({}, DEFAULT_SETTINGS, getSettingsObject(loadedData));
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  async activateView(): Promise<void> {
    const leaves = this.app.workspace.getLeavesOfType(VIEW_TYPE_DIDA_DASHBOARD);
    const leaf = leaves[0] ?? this.app.workspace.getLeaf(true);

    if (!leaf) {
      new Notice("Could not open Dida Dashboard.");
      return;
    }

    await leaf.setViewState({ type: VIEW_TYPE_DIDA_DASHBOARD, active: true });
    this.app.workspace.setActiveLeaf(leaf, { focus: true });
  }

  async testConnection(): Promise<DidaProject[]> {
    return this.createClient().testConnection();
  }

  async loadDashboardData(): Promise<DashboardData> {
    const inboxNames = this.settings.inboxProjectNames
      .split(",")
      .map((name) => name.trim())
      .filter(isNonEmptyString);

    return this.createClient().getDashboardData(this.settings.upcomingDays, inboxNames);
  }

  async completeTask(projectId: string, taskId: string): Promise<void> {
    await this.createClient().completeTask(projectId, taskId);
  }

  async createTask(input: CreateTaskInput): Promise<DidaTask> {
    return this.createClient().createTask(input);
  }

  async updateTaskDate(task: DidaTask, date: Date | null): Promise<DidaTask> {
    const updatedTask: UpdateTaskInput = {
      ...task,
      dueDate: date ? toApiDate(date) : null,
      startDate: null,
      isAllDay: Boolean(date),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone
    };

    return this.createClient().updateTask(updatedTask);
  }

  async deleteTask(projectId: string, taskId: string): Promise<void> {
    await this.createClient().deleteTask(projectId, taskId);
  }

  async refreshTask(projectId: string, taskId: string): Promise<DidaTask> {
    return this.createClient().getTask(projectId, taskId);
  }

  private createClient(): DidaApiClient {
    return new DidaApiClient({
      apiBaseUrl: this.settings.apiBaseUrl,
      apiToken: this.settings.apiToken
    });
  }
}

function getSettingsObject(value: unknown): Partial<DidaDashboardSettings> {
  if (!value || typeof value !== "object") {
    return {};
  }

  const record = value as Record<string, unknown>;
  const settings: Partial<DidaDashboardSettings> = {};

  if (typeof record.apiToken === "string") {
    settings.apiToken = record.apiToken;
  }
  if (typeof record.apiBaseUrl === "string") {
    settings.apiBaseUrl = record.apiBaseUrl;
  }
  if (typeof record.upcomingDays === "number") {
    settings.upcomingDays = record.upcomingDays;
  }
  if (typeof record.inboxProjectNames === "string") {
    settings.inboxProjectNames = record.inboxProjectNames;
  }
  if (typeof record.autoOpenDashboard === "boolean") {
    settings.autoOpenDashboard = record.autoOpenDashboard;
  }

  return settings;
}

function isNonEmptyString(value: string): boolean {
  return value.length > 0;
}
