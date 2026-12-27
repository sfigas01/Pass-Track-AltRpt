import { useQuery } from "@tanstack/react-query";
import { prepaidBalance } from "@shared/balance";
import type { ClassPass, Payment, UsageSession } from "@shared/schema";

export function usePrepaidBalance(pass: ClassPass) {
  const { data: payments } = useQuery<Payment[]>({ queryKey: ["/api/class-passes", pass.id, "payments"] });
  const { data: rounds } = useQuery<UsageSession[]>({ queryKey: ["/api/class-passes", pass.id, "sessions"] });
  return payments && rounds && prepaidBalance(payments, rounds, pass.freeRounds);
}
