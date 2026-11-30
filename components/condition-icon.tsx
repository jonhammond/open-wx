import {
  Cloud,
  CloudFog,
  CloudHail,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSnow,
  CloudSun,
  Moon,
  Sun,
  Thermometer,
  ThermometerSnowflake,
  ThermometerSun,
  Tornado,
  Wind,
  type LucideIcon,
} from "lucide-react";
import type { ConditionKind } from "@/lib/forecast/icon";

const ICONS: Record<ConditionKind, LucideIcon | [day: LucideIcon, night: LucideIcon]> = {
  clear: [Sun, Moon],
  partly: [CloudSun, CloudMoon],
  cloudy: Cloud,
  rain: CloudRain,
  snow: CloudSnow,
  sleet: CloudHail,
  thunder: CloudLightning,
  fog: CloudFog,
  wind: Wind,
  tornado: Tornado,
  hot: ThermometerSun,
  cold: ThermometerSnowflake,
  unknown: Thermometer,
};

/** Decorative: the condition is always written out next to it. */
export function ConditionIcon({
  kind,
  night,
  className,
}: {
  kind: ConditionKind;
  night: boolean;
  className?: string;
}) {
  const entry = ICONS[kind];
  const Icon = Array.isArray(entry) ? entry[night ? 1 : 0] : entry;
  return <Icon aria-hidden="true" className={className} strokeWidth={1.5} />;
}
