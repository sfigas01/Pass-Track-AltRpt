import { Progress } from "@/components/ui/progress";
import { usePrepaidBalance } from "@/hooks/usePrepaidBalance";
import { dollars } from "@/lib/money";
import { isRunningLow } from "@shared/balance";
import type { ClassPass } from "@shared/schema";

export function PrepaidSummary({ pass }: { pass: ClassPass }) {
  const balance = usePrepaidBalance(pass);
  if (!balance) return null;
  const { loaded, left, freeLeft } = balance;

  return (
    <div className="space-y-2 p-3 bg-muted/30 rounded-md" data-testid={`balance-${pass.id}`}>
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-xs text-muted-foreground">Balance left</p>
          <p className="text-2xl font-bold">{dollars(left)}</p>
        </div>
        <div className="text-right text-xs text-muted-foreground">
          <p>of {dollars(loaded)} loaded</p>
          {pass.freeRounds > 0 && <p>{freeLeft} of {pass.freeRounds} free rounds left</p>}
        </div>
      </div>
      <Progress value={loaded ? (left / loaded) * 100 : 0} className="h-2" />
      {isRunningLow(left, pass.courses) && (
        <p className="text-sm text-destructive">Running low: less than two rounds at your highest rate.</p>
      )}
    </div>
  );
}
