import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Card } from "@/components/ui/card";
import { dollars } from "@/lib/money";
import type { ClassPass } from "@shared/schema";
import type { summarizeSpending } from "@shared/spending";
import { PassDetailsModal } from "./PassDetailsModal";

export function SpendingSummary({ summary: { total, activities } }: { summary: ReturnType<typeof summarizeSpending> }) {
  const { data: passes } = useQuery<ClassPass[]>({ queryKey: ["/api/class-passes"] });
  const [openPassId, setOpenPassId] = useState<string>();
  const openPass = passes?.find((pass) => pass.id === openPassId);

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
                <li key={entry.id}>
                  <button type="button" className="w-full py-2 flex items-center gap-4 text-left" onClick={() => setOpenPassId(entry.passId)}>
                    <span className="flex-1 min-w-0">
                      <span className="block font-medium">{format(parseISO(entry.day), "MMM d, yyyy")}</span>
                      <span className="block text-muted-foreground">{entry.label}</span>
                    </span>
                    <span className="font-medium">{dollars(entry.amount)}</span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </button>
                </li>
              ))}
            </ul>
          </details>
        </Card>
      ))}

      {openPass && <PassDetailsModal pass={openPass} onClose={() => setOpenPassId(undefined)} />}
    </>
  );
}
