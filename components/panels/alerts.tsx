import { CircleAlert, TriangleAlert } from "lucide-react";
import { PanelNote, PanelSkeleton } from "@/components/panel";
import {
  alertEnd,
  alertKind,
  alertTone,
  paragraphs,
  sortAlerts,
  type AlertTone,
} from "@/lib/alerts/display";
import { getAlerts, type Alert } from "@/lib/nws/alerts";
import { formatDayClock } from "@/lib/time";

// Severity is carried three ways at once: the icon's shape, the kind in
// words, and the color.
const TONES: Record<
  AlertTone,
  { box: string; ink: string; Icon: typeof TriangleAlert }
> = {
  warning: {
    box: "border-warn bg-warn-bg",
    ink: "text-warn",
    Icon: TriangleAlert,
  },
  advisory: {
    box: "border-adv-bar bg-adv-bg",
    ink: "text-adv",
    Icon: CircleAlert,
  },
};

export async function Alerts({
  lat,
  lon,
  timeZone,
}: {
  lat: number;
  lon: number;
  timeZone: string;
}) {
  const alerts = sortAlerts(await getAlerts(lat, lon));
  if (alerts.length === 0) {
    return <PanelNote>No active alerts for this location.</PanelNote>;
  }
  return (
    <ul className="grid gap-2">
      {alerts.map((alert) => (
        <li key={alert.id}>
          <AlertItem alert={alert} timeZone={timeZone} />
        </li>
      ))}
    </ul>
  );
}

function AlertItem({ alert, timeZone }: { alert: Alert; timeZone: string }) {
  const { box, ink, Icon } = TONES[alertTone(alert.severity)];
  const end = alertEnd(alert);
  const instruction = paragraphs(alert.instruction);
  const source = [
    alert.areaDesc && `${alert.areaDesc}.`,
    alert.effective &&
      `Issued ${formatDayClock(alert.effective, timeZone)}${
        alert.senderName ? ` by ${alert.senderName}` : ""
      }.`,
    `Severity: ${alert.severity.toLowerCase()}.`,
  ].filter(Boolean);

  return (
    <details className={`group rounded-[4px_8px_8px_4px] border-l-[6px] ${box}`}>
      <summary className="grid cursor-pointer list-none grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1 px-4 py-3 sm:grid-cols-[auto_auto_1fr_auto] [&::-webkit-details-marker]:hidden">
        <Icon
          aria-hidden="true"
          className={`size-[1.375rem] ${ink}`}
          strokeWidth={1.75}
        />
        <span className={`font-bold ${ink}`}>{alertKind(alert.event)}</span>
        <span className="col-span-full row-start-2 font-semibold sm:col-span-1 sm:row-start-auto">
          {alert.event}
          {end && (
            <span className="block font-normal sm:ml-3 sm:inline">
              until {formatDayClock(end, timeZone)}
            </span>
          )}
        </span>
        <span className="text-sm underline underline-offset-[0.18em]">
          <span className="group-open:hidden">Show details</span>
          <span className="hidden group-open:inline">Hide details</span>
        </span>
      </summary>
      <div className="grid max-w-[76ch] gap-2 px-4 pb-4 text-[0.9375rem] sm:pl-[50px]">
        {paragraphs(alert.description).map((text, index) => (
          <p key={index}>{text}</p>
        ))}
        {instruction.map((text, index) => (
          <p key={index}>
            {index === 0 && <strong>What to do: </strong>}
            {text}
          </p>
        ))}
        <p className="text-muted">{source.join(" ")}</p>
      </div>
    </details>
  );
}

export function AlertsSkeleton() {
  return (
    <PanelSkeleton label="Loading alerts">
      <div className="h-12 rounded-md bg-surface-2" />
    </PanelSkeleton>
  );
}
