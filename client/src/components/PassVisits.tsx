import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { PastDateInput, today } from "./PastDateInput";
import { type CheckIn, type ClassPass } from "@shared/schema";

interface PassVisitsProps {
  pass: ClassPass;
  onAdd?: (visitedOn: string) => void;
}

export function PassVisits({ pass, onAdd }: PassVisitsProps) {
  const [visitedOn, setVisitedOn] = useState(today);
  const { data: checkIns, isError } = useQuery<CheckIn[]>({
    queryKey: ["/api/class-passes", pass.id, "check-ins"],
  });

  const used = (pass.totalClasses ?? 0) - (pass.remainingClasses ?? 0);
  const undated = checkIns ? Math.max(0, used - checkIns.length) : 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onAdd?.(visitedOn);
  };

  return (
    <section className="space-y-3">
      <h3 className="font-semibold text-sm">Visits</h3>

      {onAdd && !!pass.remainingClasses && (
        <form onSubmit={handleSubmit} className="space-y-2">
          <Label htmlFor="visitedOn">Add a visit from another day</Label>
          <div className="flex gap-2">
            <PastDateInput
              id="visitedOn"
              value={visitedOn}
              onChange={(e) => setVisitedOn(e.target.value)}
              data-testid="input-visited-on"
            />
            <Button type="submit" variant="outline" data-testid="button-add-visit">Add</Button>
          </div>
        </form>
      )}

      {isError && <p className="text-sm text-destructive">Couldn't load your visits. Close this and try again.</p>}
      {checkIns && used === 0 && <p className="text-sm text-muted-foreground">No visits yet.</p>}
      <ul className="divide-y text-sm">
        {checkIns?.map((checkIn) => (
          <li key={checkIn.id} className="py-2 font-medium">{format(parseISO(checkIn.visitedOn), "MMM d, yyyy")}</li>
        ))}
        {undated > 0 && (
          <li className="py-2 text-muted-foreground">
            {undated} earlier {undated === 1 ? "visit" : "visits"}, date not recorded
          </li>
        )}
      </ul>
    </section>
  );
}
