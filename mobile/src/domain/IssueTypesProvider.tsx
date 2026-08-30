import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { BUNDLED_ISSUE_TYPES, type IssueTypeDef } from "../domain/issueTypes";
import { fetchIssueTypes } from "../api/reportClient";
import { apiConfig } from "../config";

const CACHE_KEY = "citizen-report.issue-types.v1";

interface IssueTypesContextValue {
  defs: IssueTypeDef[];
  loading: boolean;
  refresh: () => Promise<void>;
}

const IssueTypesContext = createContext<IssueTypesContextValue | null>(null);

function parseCached(raw: string | null): IssueTypeDef[] | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as IssueTypeDef[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function IssueTypesProvider({ children }: { children: ReactNode }) {
  const [defs, setDefs] = useState<IssueTypeDef[]>(BUNDLED_ISSUE_TYPES);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const remote = await fetchIssueTypes(apiConfig());
      if (remote.length > 0) {
        setDefs(remote);
        await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(remote));
      }
    } catch {
      const cached = parseCached(await AsyncStorage.getItem(CACHE_KEY));
      if (cached) setDefs(cached);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      const cached = parseCached(await AsyncStorage.getItem(CACHE_KEY));
      if (cached) setDefs(cached);
      await refresh();
    })();
  }, [refresh]);

  const value = useMemo(() => ({ defs, loading, refresh }), [defs, loading, refresh]);

  return <IssueTypesContext.Provider value={value}>{children}</IssueTypesContext.Provider>;
}

export function useIssueTypes(): IssueTypesContextValue {
  const ctx = useContext(IssueTypesContext);
  if (!ctx) throw new Error("useIssueTypes must be used within IssueTypesProvider");
  return ctx;
}

export async function clearIssueTypeCache(): Promise<void> {
  await AsyncStorage.removeItem(CACHE_KEY);
}
