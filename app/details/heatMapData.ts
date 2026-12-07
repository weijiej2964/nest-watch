import type { BuildingComparison, BuildingHeatMapPoint } from "@/app/api/building-heat-map/route";
import { fetchJson } from "./fetchJson";

export type HeatMapData = {
  center: { lat: number; lon: number };
  zip: string | null;
  points: BuildingHeatMapPoint[];
  comparison: BuildingComparison | null;
  /** The server could load the map but not the block comparison (or the other way round). */
  comparisonFailed?: boolean;
  mapFailed?: boolean;
};

// The heat map and the quick comparison card both need this payload: share one request per building.
const requests = new Map<string, Promise<HeatMapData>>();

/** In: bin, address, fresh = true to skip the shared copy (a "Try again" click). Out: the heat map payload. */
export function loadHeatMapData(bin: string, address: string, fresh = false): Promise<HeatMapData> {
  const key = `${bin}|${address}`;
  let request = fresh ? undefined : requests.get(key);
  if (!request) {
    request = fetchJson<HeatMapData>(`/api/building-heat-map?${new URLSearchParams({ bin, address })}`);
    const current = request;
    // Forget failures and half-loaded answers so the next try asks the server again.
    current
      .then((data) => {
        if ((data.mapFailed || data.comparisonFailed) && requests.get(key) === current) requests.delete(key);
      })
      .catch(() => {
        if (requests.get(key) === current) requests.delete(key);
      });
    requests.set(key, request);
  }
  return request;
}
