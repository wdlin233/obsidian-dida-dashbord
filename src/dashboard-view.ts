import { ItemView, Notice, setIcon, WorkspaceLeaf } from "obsidian";
import DidaDashboardPlugin from "./main";
import {
  countProjectTasks,
  formatDueLabel,
  getRecentSevenTasks,
  groupsForTasks
} from "./dida-api";
import { DashboardData, DashboardGroup, DashboardTask, DidaProject } from "./types";

export const VIEW_TYPE_DIDA_DASHBOARD = "dida-dashboard-view";

type DashboardFilter =
  | { type: "all"; label: string }
  | { type: "today"; label: string }
  | { type: "recent7"; label: string }
  | { type: "inbox"; label: string }
  | { type: "project"; label: string; projectId: string };

export class DidaDashboardView extends ItemView {
  private dashboardData: DashboardData | null = null;
  private isLoading = false;
  private selectedFilter: DashboardFilter = { type: "all", label: "所有" };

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
    return "";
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

    if (!this.plugin.settings.apiToken.trim()) {
      this.renderEmptySetup(root);
      return;
    }

    if (this.isLoading && !this.dashboardData) {
      root.createDiv({ cls: "dida-dashboard__notice", text: "正在加载任务..." });
      return;
    }

    if (!this.dashboardData) {
      this.renderEmptySetup(root);
      return;
    }

    this.renderSidebar(root, this.dashboardData);
    this.renderTaskPane(root, this.dashboardData);
  }

  private renderEmptySetup(parent: HTMLElement): void {
    const empty = parent.createDiv({ cls: "dida-dashboard__empty" });
    empty.createEl("h2", { text: "Dida Dashboard" });
    empty.createDiv({
      cls: "dida-dashboard__notice",
      text: "请先在插件设置中填写 Dida365 Open API token，然后刷新任务。"
    });

    const refreshButton = empty.createEl("button", {
      cls: "dida-icon-button",
      attr: { "aria-label": "刷新", title: "刷新" }
    });
    setIcon(refreshButton, "refresh-cw");
    refreshButton.addEventListener("click", () => {
      void this.refresh();
    });
  }

  private renderSidebar(parent: HTMLElement, data: DashboardData): void {
    const sidebar = parent.createDiv({ cls: "dida-sidebar" });

    const smartList = sidebar.createDiv({ cls: "dida-sidebar__section" });
    this.renderSidebarItem(smartList, "inbox", "所有", data.allTasks.length, {
      type: "all",
      label: "所有"
    });
    this.renderSidebarItem(smartList, "calendar-check", "今天", data.today.length, {
      type: "today",
      label: "今天"
    });
    this.renderSidebarItem(
      smartList,
      "calendar-days",
      "最近7天",
      getRecentSevenTasks(data.allTasks).length,
      { type: "recent7", label: "最近7天" }
    );
    this.renderSidebarItem(smartList, "archive", "收件箱", data.inbox.length, {
      type: "inbox",
      label: "收件箱"
    });

    const projects = data.projects
      .map((project) => ({
        project,
        count: countProjectTasks(data.allTasks, project.id)
      }))
      .filter((item) => item.count > 0);

    if (projects.length > 0) {
      sidebar.createDiv({ cls: "dida-sidebar__label", text: "清单" });
      const projectList = sidebar.createDiv({ cls: "dida-sidebar__section" });

      for (const { project, count } of projects) {
        this.renderProjectItem(projectList, project, count);
      }
    }
  }

  private renderSidebarItem(
    parent: HTMLElement,
    icon: string,
    label: string,
    count: number,
    filter: DashboardFilter
  ): void {
    const item = parent.createEl("button", {
      cls: this.isSelected(filter)
        ? "dida-sidebar-item dida-sidebar-item--active"
        : "dida-sidebar-item"
    });
    item.addEventListener("click", () => {
      this.selectedFilter = filter;
      this.render();
    });

    const iconEl = item.createSpan({ cls: "dida-sidebar-item__icon" });
    setIcon(iconEl, icon);
    item.createSpan({ cls: "dida-sidebar-item__label", text: label });
    item.createSpan({ cls: "dida-sidebar-item__count", text: String(count) });
  }

  private renderProjectItem(parent: HTMLElement, project: DidaProject, count: number): void {
    const filter: DashboardFilter = { type: "project", label: project.name, projectId: project.id };
    const item = parent.createEl("button", {
      cls: this.isSelected(filter)
        ? "dida-sidebar-item dida-sidebar-item--active"
        : "dida-sidebar-item"
    });
    item.addEventListener("click", () => {
      this.selectedFilter = filter;
      this.render();
    });

    const dot = item.createSpan({ cls: "dida-sidebar-item__dot" });
    dot.style.backgroundColor = project.color || "var(--interactive-accent)";
    item.createSpan({ cls: "dida-sidebar-item__label", text: project.name });
    item.createSpan({ cls: "dida-sidebar-item__count", text: String(count) });
  }

  private renderTaskPane(parent: HTMLElement, data: DashboardData): void {
    const pane = parent.createDiv({ cls: "dida-main" });
    const header = pane.createDiv({ cls: "dida-main__header" });

    const heading = header.createDiv({ cls: "dida-main__heading" });
    const headingIcon = heading.createSpan({ cls: "dida-main__heading-icon" });
    setIcon(headingIcon, this.selectedFilter.type === "project" ? "list" : "align-justify");
    heading.createEl("h2", { text: this.selectedFilter.label });

    const actions = header.createDiv({ cls: "dida-main__actions" });
    actions.createSpan({
      cls: "dida-main__updated",
      text: this.isLoading ? "刷新中..." : data.fetchedAt.toLocaleTimeString()
    });
    const refreshButton = actions.createEl("button", {
      cls: "dida-icon-button",
      attr: { "aria-label": "刷新", title: "刷新" }
    });
    refreshButton.disabled = this.isLoading;
    setIcon(refreshButton, "refresh-cw");
    refreshButton.addEventListener("click", () => {
      void this.refresh();
    });

    const content = pane.createDiv({ cls: "dida-main__content" });
    const groups = this.getVisibleGroups(data).filter((group) => group.tasks.length > 0);

    if (groups.length === 0) {
      content.createDiv({ cls: "dida-dashboard__notice", text: "没有未完成任务。" });
      return;
    }

    for (const group of groups) {
      this.renderGroup(content, group);
    }
  }

  private getVisibleGroups(data: DashboardData): DashboardGroup[] {
    const filter = this.selectedFilter;

    if (filter.type === "all") {
      return data.groups.filter((group) => group.id !== "noDate" || group.tasks.length > 0);
    }

    if (filter.type === "today") {
      return [{ id: "today", title: "今天", tasks: data.today }];
    }

    if (filter.type === "recent7") {
      return data.groups.filter((group) =>
        ["today", "tomorrow", "nextSeven"].includes(group.id)
      );
    }

    if (filter.type === "inbox") {
      return groupsForTasks(data.inbox);
    }

    const projectTasks = data.allTasks.filter((task) => task.projectId === filter.projectId);
    return groupsForTasks(projectTasks);
  }

  private renderGroup(parent: HTMLElement, group: DashboardGroup): void {
    const section = parent.createDiv({ cls: `dida-task-group dida-task-group--${group.id}` });
    const header = section.createDiv({ cls: "dida-task-group__header" });
    const chevron = header.createSpan({ cls: "dida-task-group__chevron" });
    setIcon(chevron, "chevron-down");
    header.createEl("h3", { text: group.title });
    header.createSpan({ cls: "dida-task-group__count", text: String(group.tasks.length) });

    const list = section.createDiv({ cls: "dida-task-list" });

    for (const task of group.tasks) {
      this.renderTask(list, task);
    }
  }

  private renderTask(parent: HTMLElement, task: DashboardTask): void {
    const row = parent.createDiv({ cls: "dida-task" });
    row.title = "点击任务可刷新当前状态";
    row.addEventListener("click", () => {
      void this.refreshTask(task);
    });

    const checkbox = row.createEl("input", {
      cls: "dida-task__checkbox",
      type: "checkbox"
    });
    checkbox.addEventListener("click", (event) => {
      event.stopPropagation();
    });
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) {
        void this.completeTask(task);
      }
    });

    row.createDiv({ cls: "dida-task__title", text: task.title || "(Untitled task)" });

    const meta = row.createDiv({ cls: "dida-task__meta" });
    const tags = (task.tags ?? []).filter(Boolean);

    for (const tag of tags) {
      meta.createSpan({ cls: "dida-task-tag", text: tag });
    }

    const project = meta.createSpan({ cls: "dida-task-project" });
    const projectDot = project.createSpan({ cls: "dida-task-project__dot" });
    projectDot.style.backgroundColor = task.projectColor || "var(--interactive-accent)";
    project.createSpan({ text: task.projectName });

    const dueLabel = formatDueLabel(task);
    if (dueLabel) {
      meta.createSpan({ cls: "dida-task-due", text: dueLabel });
    }
  }

  private async completeTask(task: DashboardTask): Promise<void> {
    try {
      await this.plugin.completeTask(task.projectId, task.id);
      new Notice(`已完成：${task.title}`);
      await this.refresh();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      new Notice(`无法完成任务：${message}`);
      this.render();
    }
  }

  private async refreshTask(task: DashboardTask): Promise<void> {
    try {
      await this.plugin.refreshTask(task.projectId, task.id);
      await this.refresh();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      new Notice(`无法刷新任务：${message}`);
    }
  }

  private isSelected(filter: DashboardFilter): boolean {
    if (filter.type !== this.selectedFilter.type) {
      return false;
    }

    if (filter.type === "project" && this.selectedFilter.type === "project") {
      return filter.projectId === this.selectedFilter.projectId;
    }

    return true;
  }
}
