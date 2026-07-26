import { ItemView, Menu, Modal, Notice, Setting, setIcon, WorkspaceLeaf } from "obsidian";
import DidaDashboardPlugin from "./main";
import {
  addDays,
  countProjectTasks,
  formatDueLabel,
  getTaskDay,
  getRecentSevenTasks,
  groupsForTasks,
  normalizeTagKey,
  startOfLocalDay,
  toApiDate
} from "./dida-api";
import { CreateTaskInput, DashboardData, DashboardGroup, DashboardTask, DidaProject } from "./types";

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
    const addButton = actions.createEl("button", {
      cls: "dida-icon-button",
      attr: { "aria-label": "添加任务", title: "添加任务" }
    });
    setIcon(addButton, "plus");
    addButton.addEventListener("click", () => {
      this.openAddTaskModal();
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
      return data.groups;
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
    const row = parent.createDiv({
      cls: isTaskOverdue(task) ? "dida-task dida-task--overdue" : "dida-task"
    });
    row.style.setProperty("--dida-project-color", task.projectColor || "var(--interactive-accent)");
    row.title = "点击任务可刷新当前状态，右键可打开操作菜单";
    row.addEventListener("click", () => {
      void this.refreshTask(task);
    });
    row.addEventListener("contextmenu", (event) => {
      this.openTaskMenu(event, task);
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
    const tags = (task.tags ?? []).filter(isNonEmptyString);

    for (const tag of tags) {
      const tagKey = normalizeTagKey(tag);
      const tagEl = meta.createSpan({
        cls: "dida-task-tag",
        text: task.tagNames?.[tagKey] || formatFallbackTagName(tag)
      });
      const tagColor = task.tagColors?.[tagKey];
      if (tagColor) {
        tagEl.style.setProperty("--dida-tag-color", tagColor);
      }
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

  private openTaskMenu(event: MouseEvent, task: DashboardTask): void {
    event.preventDefault();
    event.stopPropagation();

    const menu = new Menu();
    menu.addItem((item) =>
      item
        .setTitle("修改日期...")
        .setIcon("calendar")
        .onClick(() => this.openDateModal(task))
    );
    menu.addItem((item) =>
      item
        .setTitle("设为今天")
        .setIcon("calendar-check")
        .onClick(() => void this.updateTaskDate(task, startOfLocalDay(new Date())))
    );
    menu.addItem((item) =>
      item
        .setTitle("设为明天")
        .setIcon("calendar-days")
        .onClick(() => void this.updateTaskDate(task, addDays(startOfLocalDay(new Date()), 1)))
    );
    menu.addItem((item) =>
      item
        .setTitle("设为下周")
        .setIcon("calendar-plus")
        .onClick(() => void this.updateTaskDate(task, addDays(startOfLocalDay(new Date()), 7)))
    );
    menu.addItem((item) =>
      item
        .setTitle("清除日期")
        .setIcon("calendar-x")
        .onClick(() => void this.updateTaskDate(task, null))
    );
    menu.addSeparator();
    menu.addItem((item) =>
      item
        .setTitle("完成任务")
        .setIcon("check")
        .onClick(() => void this.completeTask(task))
    );
    menu.addItem((item) =>
      item
        .setTitle("放弃任务")
        .setIcon("trash-2")
        .onClick(() => this.openDeleteTaskModal(task))
    );
    menu.showAtMouseEvent(event);
  }

  private openAddTaskModal(): void {
    if (!this.dashboardData || this.dashboardData.projects.length === 0) {
      new Notice("没有可用清单，无法添加任务。");
      return;
    }

    const defaultProjectId =
      this.selectedFilter.type === "project"
        ? this.selectedFilter.projectId
        : this.dashboardData.projects[0].id;

    new AddTaskModal(this.plugin, this.dashboardData.projects, defaultProjectId, async (input) => {
      await this.plugin.createTask(input);
      new Notice(`已添加：${input.title}`);
      await this.refresh();
    }).open();
  }

  private openDateModal(task: DashboardTask): void {
    new DateModal(this.plugin, task, async (date) => {
      await this.updateTaskDate(task, date);
    }).open();
  }

  private openDeleteTaskModal(task: DashboardTask): void {
    new DeleteTaskModal(this.plugin, task, async () => {
      await this.deleteTask(task);
    }).open();
  }

  private async updateTaskDate(task: DashboardTask, date: Date | null): Promise<void> {
    try {
      await this.plugin.updateTaskDate(task, date);
      await this.refresh();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      new Notice(`无法修改日期：${message}`);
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

  private async deleteTask(task: DashboardTask): Promise<void> {
    try {
      await this.plugin.deleteTask(task.projectId, task.id);
      new Notice(`已放弃：${task.title}`);
      await this.refresh();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      new Notice(`无法放弃任务：${message}`);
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

class AddTaskModal extends Modal {
  private title = "";
  private projectId: string;
  private dueDate = "";
  private tags = "";

  constructor(
    private readonly plugin: DidaDashboardPlugin,
    private readonly projects: DidaProject[],
    defaultProjectId: string,
    private readonly onSubmit: (input: CreateTaskInput) => Promise<void>
  ) {
    super(plugin.app);
    this.projectId = defaultProjectId;
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("dida-modal");
    contentEl.createEl("h2", { text: "添加任务" });

    new Setting(contentEl)
      .setName("任务")
      .addText((text) =>
        text
          .setPlaceholder("输入任务名称")
          .setValue(this.title)
          .onChange((value) => {
            this.title = value;
          })
      );

    new Setting(contentEl)
      .setName("清单")
      .addDropdown((dropdown) => {
        for (const project of this.projects) {
          dropdown.addOption(project.id, project.name);
        }
        dropdown.setValue(this.projectId).onChange((value) => {
          this.projectId = value;
        });
      });

    new Setting(contentEl)
      .setName("截止日期")
      .setDesc("可留空")
      .addText((text) => {
        text.inputEl.type = "date";
        text.setValue(this.dueDate).onChange((value) => {
          this.dueDate = value;
        });
      });

    new Setting(contentEl)
      .setName("标签")
      .setDesc("多个标签用逗号分隔")
      .addText((text) =>
        text
          .setPlaceholder("Plan, Research")
          .setValue(this.tags)
          .onChange((value) => {
            this.tags = value;
          })
      );

    new Setting(contentEl)
      .addButton((button) =>
        button
          .setButtonText("添加")
          .setCta()
          .onClick(() => {
            void this.submit();
          })
      )
      .addButton((button) =>
        button.setButtonText("取消").onClick(() => {
          this.close();
        })
      );
  }

  private async submit(): Promise<void> {
    const title = this.title.trim();
    if (!title) {
      new Notice("请先输入任务名称。");
      return;
    }

    const input: CreateTaskInput = {
      title,
      projectId: this.projectId,
      tags: this.tags
        .split(",")
        .map((tag) => tag.trim())
        .filter(isNonEmptyString),
      isAllDay: true,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone
    };

    if (this.dueDate) {
      input.dueDate = toApiDate(dateInputToLocalDate(this.dueDate));
    }

    try {
      await this.onSubmit(input);
      this.close();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      new Notice(`添加失败：${message}`);
    }
  }
}

class DateModal extends Modal {
  private dateValue = "";

  constructor(
    private readonly plugin: DidaDashboardPlugin,
    task: DashboardTask,
    private readonly onSubmit: (date: Date | null) => Promise<void>
  ) {
    super(plugin.app);
    this.dateValue = task.dueDate ? dateToInputValue(new Date(task.dueDate)) : "";
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("dida-modal");
    contentEl.createEl("h2", { text: "修改日期" });

    new Setting(contentEl)
      .setName("截止日期")
      .setDesc("留空可清除日期")
      .addText((text) => {
        text.inputEl.type = "date";
        text.setValue(this.dateValue).onChange((value) => {
          this.dateValue = value;
        });
      });

    new Setting(contentEl)
      .addButton((button) =>
        button
          .setButtonText("保存")
          .setCta()
          .onClick(() => {
            void this.submit();
          })
      )
      .addButton((button) =>
        button.setButtonText("清除日期").onClick(() => {
          void this.submit(true);
        })
      )
      .addButton((button) =>
        button.setButtonText("取消").onClick(() => {
          this.close();
        })
      );
  }

  private async submit(clear = false): Promise<void> {
    try {
      await this.onSubmit(clear || !this.dateValue ? null : dateInputToLocalDate(this.dateValue));
      this.close();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      new Notice(`保存失败：${message}`);
    }
  }
}

class DeleteTaskModal extends Modal {
  constructor(
    private readonly plugin: DidaDashboardPlugin,
    private readonly task: DashboardTask,
    private readonly onConfirm: () => Promise<void>
  ) {
    super(plugin.app);
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("dida-modal");
    contentEl.createEl("h2", { text: "放弃任务" });
    contentEl.createEl("p", {
      text: `确定放弃并删除任务「${this.task.title}」吗？`
    });

    new Setting(contentEl)
      .addButton((button) =>
        button
          .setButtonText("删除")
          .setDestructive()
          .onClick(() => {
            void this.confirm();
          })
      )
      .addButton((button) =>
        button.setButtonText("取消").onClick(() => {
          this.close();
        })
      );
  }

  private async confirm(): Promise<void> {
    try {
      await this.onConfirm();
      this.close();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      new Notice(`删除失败：${message}`);
    }
  }
}

function dateInputToLocalDate(value: string): Date {
  const parts = value.split("-");
  const yearPart: string = parts.at(0) ?? "";
  const monthPart: string = parts.at(1) ?? "";
  const dayPart: string = parts.at(2) ?? "";
  const year = Number.parseInt(yearPart, 10);
  const month = Number.parseInt(monthPart, 10);
  const day = Number.parseInt(dayPart, 10);
  return new Date(year, month - 1, day);
}

function dateToInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = padDatePart(date.getMonth() + 1);
  const day = padDatePart(date.getDate());
  return `${year}-${month}-${day}`;
}

function padDatePart(value: number): string {
  if (value < 10) {
    return `0${value}`;
  }

  return `${value}`;
}

function isTaskOverdue(task: DashboardTask): boolean {
  const taskDay = getTaskDay(task);
  return Boolean(taskDay && taskDay < startOfLocalDay(new Date()));
}

function formatFallbackTagName(tag: string): string {
  const clean = tag.trim().replace(/^#/, "");

  if (!clean || /[A-Z]/.test(clean)) {
    return clean;
  }

  return clean.replace(/\b[a-z]/g, (letter) => letter.toLocaleUpperCase());
}

function isNonEmptyString(value: string): boolean {
  return value.length > 0;
}
