import { ItemView, Notice, WorkspaceLeaf } from "obsidian";
import DidaDashboardPlugin from "./main";
import {
  formatDueLabel,
  isCompleted,
  priorityClass,
  priorityLabel
} from "./dida-api";
import { DashboardData, DashboardTask } from "./types";

export const VIEW_TYPE_DIDA_DASHBOARD = "dida-dashboard-view";

export class DidaDashboardView extends ItemView {
  private dashboardData: DashboardData | null = null;
  private isLoading = false;

  constructor(
    leaf: WorkspaceLeaf,
    private readonly plugin: DidaDashboardPlugin
  ) {
    super(leaf);
  }

  getViewType(): string {
    return VIEW_TYPE_DIDA_DASHBOARD;
  }

  getDisplayText(): string {
    return "Dida Dashboard";
  }

  getIcon(): string {
    return "list-checks";
  }

  async onOpen(): Promise<void> {
    this.render();
    await this.refresh();
  }

  async refresh(): Promise<void> {
    if (this.isLoading) {
      return;
    }

    this.isLoading = true;
    this.render();

    try {
      this.dashboardData = await this.plugin.loadDashboardData();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      new Notice(`Dida Dashboard: ${message}`);
      this.dashboardData = null;
    } finally {
      this.isLoading = false;
      this.render();
    }
  }

  private render(): void {
    const { containerEl } = this;
    containerEl.empty();

    const root = containerEl.createDiv({ cls: "dida-dashboard" });
    const toolbar = root.createDiv({ cls: "dida-dashboard__toolbar" });
    const title = toolbar.createDiv({ cls: "dida-dashboard__title" });
    title.createEl("h2", { text: "Dida Dashboard" });

    if (this.dashboardData) {
      title.createSpan({
        cls: "dida-dashboard__subtitle",
        text: `Updated ${this.dashboardData.fetchedAt.toLocaleTimeString()}`
      });
    }

    const refreshButton = toolbar.createEl("button", {
      cls: "dida-dashboard__refresh",
      text: this.isLoading ? "Refreshing..." : "Refresh"
    });
    refreshButton.disabled = this.isLoading;
    refreshButton.addEventListener("click", () => {
      void this.refresh();
    });

    const content = root.createDiv({ cls: "dida-dashboard__content" });

    if (!this.plugin.settings.apiToken.trim()) {
      content.createDiv({
        cls: "dida-dashboard__notice",
        text: "Add your Dida365 Open API token in plugin settings to load tasks."
      });
      return;
    }

    if (this.isLoading && !this.dashboardData) {
      content.createDiv({ cls: "dida-dashboard__notice", text: "Loading tasks..." });
      return;
    }

    if (!this.dashboardData) {
      content.createDiv({
        cls: "dida-dashboard__notice",
        text: "No task data loaded. Use Refresh to try again."
      });
      return;
    }

    this.renderSection(content, "Today", this.dashboardData.todayActive);
    this.renderSection(content, "Completed Today", this.dashboardData.todayCompleted);
    this.renderSection(content, "Upcoming", this.dashboardData.upcoming);
    this.renderSection(content, "Inbox", this.dashboardData.inbox);
  }

  private renderSection(parent: HTMLElement, title: string, tasks: DashboardTask[]): void {
    const section = parent.createDiv({ cls: "dida-section" });
    const header = section.createDiv({ cls: "dida-section__header" });
    header.createEl("h3", { text: title });
    header.createSpan({ cls: "dida-section__count", text: String(tasks.length) });

    if (tasks.length === 0) {
      section.createDiv({ cls: "dida-dashboard__notice", text: "No tasks." });
      return;
    }

    const list = section.createDiv({ cls: "dida-task-list" });

    for (const task of tasks) {
      this.renderTask(list, task);
    }
  }

  private renderTask(parent: HTMLElement, task: DashboardTask): void {
    const completed = isCompleted(task);
    const row = parent.createDiv({
      cls: completed ? "dida-task dida-task--completed" : "dida-task"
    });
    row.title = "Click task to refresh its current status.";
    row.addEventListener("click", () => {
      void this.refreshTask(task);
    });

    const checkbox = row.createEl("input", {
      cls: "dida-task__checkbox",
      type: "checkbox"
    });
    checkbox.checked = completed;
    checkbox.disabled = completed;
    checkbox.addEventListener("click", (event) => {
      event.stopPropagation();
    });
    checkbox.addEventListener("change", () => {
      if (checkbox.checked && !completed) {
        void this.completeTask(task);
      }
    });

    const main = row.createDiv({ cls: "dida-task__main" });
    main.createDiv({ cls: "dida-task__title", text: task.title || "(Untitled task)" });

    const meta = main.createDiv({ cls: "dida-task__meta" });
    meta.createSpan({ text: task.projectName });
    meta.createSpan({ text: `Due: ${formatDueLabel(task)}` });
    meta.createSpan({ text: `Priority: ${priorityLabel(task.priority)}` });

    row.createSpan({
      cls: `dida-task__priority dida-task__priority--${priorityClass(task.priority)}`,
      attr: { "aria-label": `Priority ${priorityLabel(task.priority)}` }
    });
  }

  private async completeTask(task: DashboardTask): Promise<void> {
    try {
      await this.plugin.completeTask(task.projectId, task.id);
      new Notice(`Completed: ${task.title}`);
      await this.refresh();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      new Notice(`Could not complete task: ${message}`);
      this.render();
    }
  }

  private async refreshTask(task: DashboardTask): Promise<void> {
    try {
      await this.plugin.refreshTask(task.projectId, task.id);
      await this.refresh();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      new Notice(`Could not refresh task: ${message}`);
    }
  }
}
