import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import * as Location from "expo-location";
import type { Coordinate } from "../domain/geo";
import { reportError } from "../errors/reportError";

export type LocationPermission = "unknown" | "granted" | "denied";

export type LocationErrorCode = "failed";

export interface LocationFix {
  permission: LocationPermission;
  coordinate: Coordinate | null;
}

export interface LocationContextValue {
  permission: LocationPermission;
  coordinate: Coordinate | null;
  error: LocationErrorCode | null;
  refresh: () => Promise<LocationFix>;
}

const LocationContext = createContext<LocationContextValue | null>(null);

/**
 * Shared foreground location — shows last-known position immediately, then refines.
 * One provider avoids duplicate slow GPS requests across screens.
 */
export function LocationProvider({ children }: { children: ReactNode }) {
  const [permission, setPermission] = useState<LocationPermission>("unknown");
  const [coordinate, setCoordinate] = useState<Coordinate | null>(null);
  const [error, setError] = useState<LocationErrorCode | null>(null);

  const refresh = useCallback(async (): Promise<LocationFix> => {
    try {
      setError(null);
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        setPermission("denied");
        return { permission: "denied", coordinate: null };
      }
      setPermission("granted");

      let coordinate: Coordinate | null = null;
      const last = await Location.getLastKnownPositionAsync({ maxAge: 60_000 });
      if (last) {
        coordinate = {
          latitude: last.coords.latitude,
          longitude: last.coords.longitude,
        };
        setCoordinate(coordinate);
      }

      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      coordinate = {
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
      };
      setCoordinate(coordinate);
      return { permission: "granted", coordinate };
    } catch (err) {
      reportError(err, { area: "location", action: "refresh" });
      setError("failed");
      return { permission: "granted", coordinate: null };
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const value = useMemo(
    () => ({ permission, coordinate, error, refresh }),
    [permission, coordinate, error, refresh],
  );

  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
}

export function useLocation(): LocationContextValue {
  const ctx = useContext(LocationContext);
  if (!ctx) throw new Error("useLocation must be used within LocationProvider");
  return ctx;
}
