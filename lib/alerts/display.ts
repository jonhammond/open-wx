import type { Alert } from "@/lib/nws/alerts";
import type { AlertSeverity } from "@/lib/nws/schemas";

/** Two visual treatments; each has its own icon shape as well as its color. */
export type AlertTone = "warning" | "advisory";

export function alertTone(severity: AlertSeverity): AlertTone {
  return severity === "Extreme" || severity === "Severe"
    ? "warning"
    : "advisory";
}

const KINDS = [
  "Warning",
  "Watch",
  "Advisory",
  "Statement",
  "Emergency",
  "Outlook",
];

/** The class of alert, which NWS puts last in the event name. */
export function alertKind(event: string): string {
  const last = event.trim().split(/\s+/).at(-1) ?? "";
  return KINDS.includes(last) ? last : "Alert";
}

const RANK: Record<AlertSeverity, number> = {
  Extreme: 0,
  Severe: 1,
  Moderate: 2,
  Minor: 3,
  Unknown: 4,
};

/** Most severe first; upstream order within a severity. */
export function sortAlerts(alerts: Alert[]): Alert[] {
  return alerts.toSorted((a, b) => RANK[a.severity] - RANK[b.severity]);
}

/** When the event ends, or failing that when the message expires. */
export function alertEnd(alert: Alert): string | null {
  return alert.ends ?? alert.expires;
}

/**
 * NWS alert text is hard-wrapped at about 70 columns, with a blank line
 * between paragraphs.
 */
export function paragraphs(text: string | null): string[] {
  return (text ?? "")
    .split(/\n\s*\n/)
    .map((part) => part.replace(/\s*\n\s*/g, " ").trim())
    .filter((part) => part !== "");
}
