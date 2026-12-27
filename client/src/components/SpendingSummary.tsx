import { format, parseISO } from "date-fns";
import { ChevronDown } from "lucide-react";
import { Card } from "@/components/ui/card";
import { dollars } from "@/lib/money";
import type { summarizeSpending } from "@shared/spending";

export function SpendingSummary({ summary: { total, activities } }: { summary: ReturnType<typeof summarizeSpending> }) {
  return (
    <>
      <div className="text-center">
        <p className="text-3xl font-bold" data-testid="text-spending-total">{dollars(total)}</p>
        <p className="text-sm text-muted-foreground">counted on the day you paid</p>
      </div>

      {activities.length === 0 && (
        <p className="text-sm text-muted-foreground text-center">Nothing paid between these dates.</p>
      )}

      {activities.map(({ name, total, entries, allIn }) => (
        <Card key={name} className="p-4" data-testid={`card-spending-${name}`}>
          <details className="group">
            <summary className="flex items-center gap-2 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
              <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
              <div className="flex-1 min-w-0">
                <p className="font-semibold truncate">{name}</p>
                {allIn && (
                  <p className="text-sm text-muted-foreground">
                    {Number(allIn.units.toFixed(2))} {allIn.unitType}, {dollars(allIn.costPerUnit)} each all-in
                  </p>
                )}
              </div>
              <span className="font-semibold">{dollars(total)}</span>
            </summary>
            <ul className="divide-y mt-3 text-sm">
              {entries.map((entry) => (
                <li key={entry.id} className="py-2 flex justify-between gap-4">
                  <div>
                    <p className="font-medium">{format(parseISO(entry.day), "MMM d, yyyy")}</p>
                    <p className="text-muted-foreground">{entry.label}</p>
                  </div>
                  <p className="font-medium">{dollars(entry.amount)}</p>
                </li>
              ))}
            </ul>
          </details>
        </Card>
      ))}
    </>
  );
}
