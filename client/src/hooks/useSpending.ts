import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { paymentLabel } from "@/lib/labels";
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
        return [{ id: payment.id, passId: pass.id, day: payment.paidOn, activity: pass.studioName, label: paymentLabel(pass, payment), amount: payment.amount }];
      }),
      ...data.sessions.flatMap((session) => {
        const pass = passById.get(session.passId);
        if (!pass || session.paidFrom !== "extra") return []; // already paid for when the balance was loaded
        const isRound = pass.trackingType === "prepaid";
        return [{
          id: session.id,
          passId: pass.id,
          day: format(new Date(session.sessionDate), "yyyy-MM-dd"),
          activity: pass.studioName,
          label: isRound ? `${session.course}, paid extra` : `${session.units} ${pass.unitType}`,
          amount: session.cost,
          used: isRound ? undefined : { units: session.units, unitType: pass.unitType ?? "units" },
        }];
      }),
    ];
  }, [data, passes]);

  // Every activity by name, whether or not anything has been paid for it yet
  const activities = Array.from(new Set(passes?.map((pass) => pass.studioName))).sort();

  return { entries, activities, isError: passesFailed || spendingFailed };
}
