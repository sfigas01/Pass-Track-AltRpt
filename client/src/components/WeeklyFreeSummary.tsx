import { useSessions } from "@/hooks/useSessions";
import { Progress } from "@/components/ui/progress";
import type { ClassPass } from "@shared/schema";
import { dayOf, freeUnitsLeft } from "@shared/free-units";

export function WeeklyFreeSummary({ pass }: { pass: ClassPass }) {
  const { data: sessions } = useSessions(pass, pass.weeklyFreeUnits > 0);
  if (!sessions || !pass.weeklyFreeUnits) return null;
  const left = freeUnitsLeft(pass, sessions, dayOf(new Date()));

  return (
    <div className="space-y-2" data-testid={`weekly-free-${pass.id}`}>
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-xs text-muted-foreground">Free this week</p>
          <p className="text-lg font-semibold">{left} of {pass.weeklyFreeUnits} {pass.unitType} left</p>
        </div>
        <p className="text-xs text-muted-foreground">Resets Monday</p>
      </div>
      <Progress value={(left / pass.weeklyFreeUnits) * 100} className="h-2" />
    </div>
  );
}
