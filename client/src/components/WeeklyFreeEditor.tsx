import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { ClassPass } from "@shared/schema";
import { today } from "./PastDateInput";

export function WeeklyFreeEditor({ pass }: { pass: ClassPass }) {
  const [values, setValues] = useState<{ units: string; from: string }>();
  const save = useMutation({
    mutationFn: ({ units, from }: { units: string; from: string }) =>
      apiRequest("PUT", `/api/class-passes/${pass.id}/weekly-free`, { weeklyFreeUnits: Number(units), weeklyFreeFrom: from }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["/api/class-passes"] });
      setValues(undefined);
    },
  });
  const unitType = pass.unitType ?? "units";

  if (!values) {
    const open = () => {
      setValues({ units: String(pass.weeklyFreeUnits || ""), from: pass.weeklyFreeFrom ?? today() });
      save.reset();
    };
    return (
      <section className="flex items-center justify-between gap-3 text-sm" data-testid="section-weekly-free">
        <div>
          <h3 className="font-semibold">Free {unitType} each week</h3>
          <p className="text-muted-foreground">
            {pass.weeklyFreeUnits && pass.weeklyFreeFrom
              ? `${pass.weeklyFreeUnits} a week since ${format(parseISO(pass.weeklyFreeFrom), "MMM d, yyyy")}`
              : "None"}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={open} data-testid="button-edit-weekly-free">{pass.weeklyFreeUnits ? "Edit" : "Add"}</Button>
      </section>
    );
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    save.mutate(values);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3 rounded-md border p-3" data-testid="section-weekly-free">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2">
          <Label htmlFor="weeklyFreeUnits">Free {unitType} a week</Label>
          <Input
            id="weeklyFreeUnits" type="number" inputMode="decimal" min="0" max="168" step="any" required
            value={values.units} onChange={(e) => setValues({ ...values, units: e.target.value })} data-testid="input-weekly-free"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="weeklyFreeFrom">Starting</Label>
          <Input
            id="weeklyFreeFrom" type="date" min="2000-01-01" max="2100-12-31" required
            value={values.from} onChange={(e) => setValues({ ...values, from: e.target.value })} data-testid="input-weekly-free-from"
          />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        Weeks run Monday to Sunday. Sessions from the start date on are priced again, and earlier ones are charged in full.
      </p>
      {save.isError && <p role="alert" className="text-sm text-destructive">That didn't save. Check the details and try again.</p>}
      <div className="flex gap-2">
        <Button type="button" variant="outline" className="flex-1" onClick={() => setValues(undefined)}>Cancel</Button>
        <Button type="submit" className="flex-1" disabled={save.isPending} data-testid="button-save-weekly-free">Save</Button>
      </div>
    </form>
  );
}
