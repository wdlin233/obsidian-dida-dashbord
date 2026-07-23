import { Notice, PluginSettingTab, Setting } from "obsidian";
import DidaDashboardPlugin from "./main";

export class DidaDashboardSettingTab extends PluginSettingTab {
  constructor(private readonly plugin: DidaDashboardPlugin) {
    super(plugin.app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    containerEl.createEl("h2", { text: "Dida Dashboard" });

    new Setting(containerEl)
      .setName("Dida365 API token")
      .setDesc("Stored only in this plugin's Obsidian settings and sent as a Bearer token to the Dida365 Open API.")
      .addTextArea((text) => {
        text
          .setPlaceholder("Paste Dida365 Open API access token")
          .setValue(this.plugin.settings.apiToken)
          .onChange(async (value) => {
            this.plugin.settings.apiToken = value.trim();
            await this.plugin.saveSettings();
          });
        text.inputEl.addClass("dida-settings-token");
      });

    new Setting(containerEl)
      .setName("API base URL")
      .setDesc("Use the Dida365 Open API base URL unless you intentionally proxy requests.")
      .addText((text) =>
        text
          .setPlaceholder("https://api.dida365.com/open/v1")
          .setValue(this.plugin.settings.apiBaseUrl)
          .onChange(async (value) => {
            this.plugin.settings.apiBaseUrl = value.trim();
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Upcoming days")
      .setDesc("How many days after today to show in Upcoming.")
      .addSlider((slider) =>
        slider
          .setLimits(1, 30, 1)
          .setDynamicTooltip()
          .setValue(this.plugin.settings.upcomingDays)
          .onChange(async (value) => {
            this.plugin.settings.upcomingDays = value;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Inbox project names")
      .setDesc("Comma-separated project names treated as Inbox.")
      .addText((text) =>
        text
          .setPlaceholder("Inbox,收集箱,收件箱")
          .setValue(this.plugin.settings.inboxProjectNames)
          .onChange(async (value) => {
            this.plugin.settings.inboxProjectNames = value;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Open dashboard on startup")
      .setDesc("Open the Dida Dashboard view when Obsidian starts.")
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.autoOpenDashboard)
          .onChange(async (value) => {
            this.plugin.settings.autoOpenDashboard = value;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Test connection")
      .setDesc("Calls Dida365 Open API project list endpoint with the configured token.")
      .addButton((button) =>
        button
          .setButtonText("Test")
          .setCta()
          .onClick(async () => {
            button.setDisabled(true).setButtonText("Testing...");

            try {
              const projects = await this.plugin.testConnection();
              new Notice(`Connected to Dida365. Found ${projects.length} projects.`);
            } catch (error) {
              const message = error instanceof Error ? error.message : String(error);
              new Notice(`Dida365 connection failed: ${message}`);
            } finally {
              button.setDisabled(false).setButtonText("Test");
            }
          })
      );
  }
}
