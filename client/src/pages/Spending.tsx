import { useState } from "react";
import { Link } from "wouter";
import { format, parseISO } from "date-fns";
import { ArrowLeft, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useSpending } from "@/hooks/useSpending";
import { dollars } from "@/lib/money";
import { calendarYear, summarizeSpending } from "@shared/spending";

export default function Spending() {
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const { entries, isError } = useSpending();

  const firstYear = Math.min(thisYear, ...(entries ?? []).map((entry) => Number(entry.day.slice(0, 4))));
  const { total, activities } = summarizeSpending(entries ?? [], calendarYear(year));

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-30 bg-background border-b px-4 py-3 flex items-center gap-2">
        <Button asChild variant="ghost" size="icon" aria-label="Back to passes">
          <Link href="/"><ArrowLeft className="h-4 w-4" /></Link>
        </Button>
        <h1 className="text-xl font-bold">Spending</h1>
      </header>

      <main className="px-4 py-4 space-y-4 max-w-2xl mx-auto">
        <div className="flex items-center justify-between">
          <Button variant="outline" size="icon" aria-label="Previous year" disabled={year <= firstYear} onClick={() => setYear(year - 1)}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <p className="text-lg font-semibold" data-testid="text-spending-year">{year}</p>
          <Button variant="outline" size="icon" aria-label="Next year" disabled={year >= thisYear} onClick={() => setYear(year + 1)}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>

        {isError && <p className="text-sm text-destructive">Couldn't load your spending. Refresh the page to try again.</p>}

        {entries && (
          <>
            <div className="text-center">
              <p className="text-3xl font-bold" data-testid="text-spending-total">{dollars(total)}</p>
              <p className="text-sm text-muted-foreground">counted on the day you paid</p>
            </div>

            {activities.length === 0 && (
              <p className="text-sm text-muted-foreground text-center">Nothing paid in {year}.</p>
            )}

            {activities.map((activity) => (
              <Card key={activity.name} className="p-4" data-testid={`card-spending-${activity.name}`}>
                <details className="group">
                  <summary className="flex items-center gap-2 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                    <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
                    <span className="font-semibold flex-1 min-w-0 truncate">{activity.name}</span>
                    <span className="font-semibold">{dollars(activity.total)}</span>
                  </summary>
                  <ul className="divide-y mt-3 text-sm">
                    {activity.entries.map((entry) => (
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
        )}
      </main>
    </div>
  );
}
