import { useQuery } from "@tanstack/react-query";
import type { ClassPass, UsageSession } from "@shared/schema";

export function useSessions(pass: ClassPass | null, enabled = true) {
  return useQuery<UsageSession[]>({
    queryKey: ["/api/class-passes", pass?.id, "sessions"],
    enabled: !!pass && enabled,
  });
}
