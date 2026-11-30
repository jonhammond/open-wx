export function Footer() {
  return (
    <footer className="mt-16 grid gap-2 border-t border-line pt-5 text-sm text-muted">
      <p className="max-w-[84ch]">
        <strong className="font-semibold text-ink">
          open-wx is not an official National Weather Service product.
        </strong>{" "}
        For decisions that affect safety, check{" "}
        <a href="https://www.weather.gov/">weather.gov</a>.
      </p>
      <p className="max-w-[84ch]">
        Forecasts, observations, alerts, and radar from{" "}
        <a href="https://www.weather.gov/">
          NOAA and the National Weather Service
        </a>
        . Place search by <a href="https://nominatim.org/">Nominatim</a>, ©{" "}
        <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>{" "}
        contributors. Street addresses also by the{" "}
        <a href="https://geocoding.geo.census.gov/">
          U.S. Census Bureau Geocoder
        </a>
        . Basemap by <a href="https://openfreemap.org/">OpenFreeMap</a>, ©{" "}
        <a href="https://openmaptiles.org/">OpenMapTiles</a>.
      </p>
    </footer>
  );
}
