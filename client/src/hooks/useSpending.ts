import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import type { ClassPass, Spending } from "@shared/schema";
import type { SpendEntry } from "@shared/spending";

// All payments and sessions as dated entries. Sessions are placed on the user's own calendar day.
export function useSpending() {
  const { data: passes, isError: passesFailed } = useQuery<ClassPass[]>({ queryKey: ["/api/class-passes"] });
  const { data, isError: spendingFailed } = useQuery<Spending>({ queryKey: ["/api/class-passes", "spending"] });

  const entries = useMemo<SpendEntry[] | undefined>(() => {
    if (!data || !passes) return undefined;
    const passById = new Map(passes.map((pass) => [pass.id, pass]));

    return [
      ...data.payments.flatMap((payment) => {
        const pass = passById.get(payment.passId);
        if (!pass) return [];
        const firstPayment = pass.trackingType === "usage_based" ? "Membership" : "Class pack";
        const label = { purchase: firstPayment, extension: "Extension", renewal: "Renewal" }[payment.kind];
        return [{ id: payment.id, day: payment.paidOn, activity: pass.studioName, label, amount: payment.amount }];
      }),
      ...data.sessions.flatMap((session) => {
        const pass = passById.get(session.passId);
        if (!pass) return [];
        return [{
          id: session.id,
          day: format(new Date(session.sessionDate), "yyyy-MM-dd"),
          activity: pass.studioName,
          label: `${session.units} ${pass.unitType}`,
          amount: session.cost,
          used: { units: session.units, unitType: pass.unitType ?? "units" },
        }];
      }),
    ];
  }, [data, passes]);

  // Every activity by name, whether or not anything has been paid for it yet
  const activities = Array.from(new Set(passes?.map((pass) => pass.studioName))).sort();

  return { entries, activities, isError: passesFailed || spendingFailed };
}
