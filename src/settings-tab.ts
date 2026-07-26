import { Notice, PluginSettingTab } from "obsidian";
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
        heading: "Connection",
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
}
