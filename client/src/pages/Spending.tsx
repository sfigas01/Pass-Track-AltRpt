import { useState } from "react";
import { Link } from "wouter";
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import { AddTaxModal } from "@/components/AddTaxModal";
import { SeasonSpending } from "@/components/SeasonSpending";
import { SpendingSummary } from "@/components/SpendingSummary";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useSpending } from "@/hooks/useSpending";
import { calendarYear, summarizeSpending } from "@shared/spending";

export default function Spending() {
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const { entries, activities, isError } = useSpending();
  const firstYear = Math.min(thisYear, ...(entries ?? []).map((entry) => Number(entry.day.slice(0, 4))));

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-30 bg-background border-b px-4 py-3 flex items-center gap-2">
        <Button asChild variant="ghost" size="icon" aria-label="Back to passes">
          <Link href="/"><ArrowLeft className="h-4 w-4" /></Link>
        </Button>
        <h1 className="text-xl font-bold">Spending</h1>
      </header>

      <main className="px-4 py-4 max-w-2xl mx-auto">
        {isError && <p className="text-sm text-destructive">Couldn't load your spending. Refresh the page to try again.</p>}

        {entries && (
          <Tabs defaultValue="year">
            <TabsList className="grid grid-cols-2">
              <TabsTrigger value="year">Year</TabsTrigger>
              <TabsTrigger value="season">Season</TabsTrigger>
            </TabsList>

            <TabsContent value="year" className="space-y-4 mt-4">
              <div className="flex items-center justify-between">
                <Button variant="outline" size="icon" aria-label="Previous year" disabled={year <= firstYear} onClick={() => setYear(year - 1)}>
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <p className="text-lg font-semibold" data-testid="text-spending-year">{year}</p>
                <Button variant="outline" size="icon" aria-label="Next year" disabled={year >= thisYear} onClick={() => setYear(year + 1)}>
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
              <SpendingSummary summary={summarizeSpending(entries, calendarYear(year))} />
            </TabsContent>

            <TabsContent value="season" className="space-y-4 mt-4">
              <SeasonSpending entries={entries} activities={activities} />
            </TabsContent>
          </Tabs>
        )}
        <div className="mt-6"><AddTaxModal /></div>
      </main>
    </div>
  );
}
