import { Notice, PluginSettingTab, Setting } from "obsidian";
import type { SettingDefinitionItem } from "obsidian";
import DidaDashboardPlugin from "./main";

export class DidaDashboardSettingTab extends PluginSettingTab {
  constructor(private readonly plugin: DidaDashboardPlugin) {
    super(plugin.app, plugin);
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    return [
      {
        type: "group",
        heading: "Dida Dashboard",
        items: [
          {
            name: "Dida365 API token",
            desc: "Stored only in this plugin's settings and sent as a Bearer token to the Dida365 Open API.",
            aliases: ["access token", "bearer token"],
            control: {
              type: "textarea",
              key: "apiToken",
              placeholder: "Paste Dida365 Open API access token",
              rows: 4
            }
          },
          {
            name: "API base URL",
            desc: "Use the Dida365 Open API base URL unless you intentionally proxy requests.",
            control: {
              type: "text",
              key: "apiBaseUrl",
              placeholder: "https://api.dida365.com/open/v1"
            }
          },
          {
            name: "Upcoming days",
            desc: "How many days after today to show in Upcoming.",
            control: {
              type: "slider",
              key: "upcomingDays",
              min: 1,
              max: 30,
              step: 1
            }
          },
          {
            name: "Inbox project names",
            desc: "Comma-separated project names treated as Inbox.",
            control: {
              type: "text",
              key: "inboxProjectNames",
              placeholder: "Inbox"
            }
          },
          {
            name: "Open dashboard on startup",
            desc: "Open the Dida Dashboard view when the app starts.",
            control: {
              type: "toggle",
              key: "autoOpenDashboard"
            }
          },
          {
            name: "Test connection",
            desc: "Calls Dida365 Open API project list endpoint with the configured token.",
            action: () => {
              void this.testConnection();
            }
          }
        ]
      }
    ];
  }

  getControlValue(key: string): unknown {
    if (key === "apiToken") {
      return this.plugin.settings.apiToken;
    }
    if (key === "apiBaseUrl") {
      return this.plugin.settings.apiBaseUrl;
    }
    if (key === "upcomingDays") {
      return this.plugin.settings.upcomingDays;
    }
    if (key === "inboxProjectNames") {
      return this.plugin.settings.inboxProjectNames;
    }
    if (key === "autoOpenDashboard") {
      return this.plugin.settings.autoOpenDashboard;
    }

    return undefined;
  }

  async setControlValue(key: string, value: unknown): Promise<void> {
    if (key === "apiToken" && typeof value === "string") {
      this.plugin.settings.apiToken = value.trim();
    } else if (key === "apiBaseUrl" && typeof value === "string") {
      this.plugin.settings.apiBaseUrl = value.trim();
    } else if (key === "upcomingDays" && typeof value === "number") {
      this.plugin.settings.upcomingDays = value;
    } else if (key === "inboxProjectNames" && typeof value === "string") {
      this.plugin.settings.inboxProjectNames = value;
    } else if (key === "autoOpenDashboard" && typeof value === "boolean") {
      this.plugin.settings.autoOpenDashboard = value;
    }

    await this.plugin.saveSettings();
  }

  private async testConnection(): Promise<void> {
    try {
      const projects = await this.plugin.testConnection();
      new Notice(`Connected to Dida365. Found ${projects.length} projects.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      new Notice(`Dida365 connection failed: ${message}`);
    }
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    new Setting(containerEl).setName("Dida Dashboard").setHeading();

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
          .setPlaceholder("Inbox")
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
