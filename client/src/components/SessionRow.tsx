import { useId, useState } from "react";
import { format } from "date-fns";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { plusTax, singular } from "@/lib/labels";
import { dollars, toCents, toRate } from "@/lib/money";
import type { ClassPass, UsageSession } from "@shared/schema";
import { shareFreeUnits } from "@shared/free-units";
import { sessionCost } from "@shared/tax";
import { EditableRow } from "./EditableRow";
import { PastDateInput } from "./PastDateInput";
import { TaxField } from "./TaxField";

const saved = (session: UsageSession) => ({
  day: format(new Date(session.sessionDate), "yyyy-MM-dd"),
  units: String(session.units),
  rate: (session.costPerUnit / 100).toFixed(2),
  taxRate: String(session.taxRate),
  notes: session.notes ?? "",
});

export function SessionRow({ pass, session, sessions }: { pass: ClassPass; session: UsageSession; sessions: UsageSession[] }) {
  const id = useId(); // more than one row can be open at once
  const [values, setValues] = useState(() => saved(session));
  const set = (field: keyof typeof values) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setValues({ ...values, [field]: e.target.value });
  const unitType = pass.unitType ?? "units";
  const price = { units: parseFloat(values.units) || 0, costPerUnit: toCents(values.rate), taxRate: toRate(values.taxRate) };
  const sessionDate = new Date(`${values.day || saved(session).day}T12:00:00`); // midday where the user is
  const freeUnits = shareFreeUnits(pass, sessions.map((other) => (other.id === session.id ? { ...session, units: price.units, sessionDate } : other))).get(session.id);

  return (
    <EditableRow
      title={format(new Date(session.sessionDate), "MMM d, yyyy")}
      detail={`${session.units} ${unitType} at ${dollars(session.costPerUnit)}${plusTax(session.taxRate)}${session.freeUnits ? `, ${session.freeUnits} free` : ""}`}
      amount={dollars(session.cost)}
      notes={session.notes}
      url={`/api/usage-sessions/${session.id}`}
      deleteUrl={`/api/usage-sessions/${session.id}`}
      onOpen={() => setValues(saved(session))}
      correction={() => ({
        sessionDate,
        ...price,
        notes: values.notes,
      })}
    >
      <div className="space-y-2">
        <Label htmlFor={`${id}-sessionDay`}>Date</Label>
        <PastDateInput id={`${id}-sessionDay`} value={values.day} onChange={set("day")} data-testid="input-session-day" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2">
          <Label htmlFor={`${id}-sessionUnits`} className="capitalize">{unitType}</Label>
          <Input
            id={`${id}-sessionUnits`} type="number" inputMode="decimal" min="0.1" max="999" step="any" required
            value={values.units} onChange={set("units")} data-testid="input-session-units"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${id}-sessionRate`}>$ per {singular(unitType)}, before tax</Label>
          <Input
            id={`${id}-sessionRate`} type="number" inputMode="decimal" min="0" max="10000" step="0.01" required
            value={values.rate} onChange={set("rate")} data-testid="input-session-rate"
          />
        </div>
      </div>
      <TaxField
        rate={values.taxRate}
        onChange={(taxRate) => setValues({ ...values, taxRate })}
        total={dollars(sessionCost({ ...price, freeUnits }))}
      />
      <div className="space-y-2">
        <Label htmlFor={`${id}-sessionNotes`}>Notes (optional)</Label>
        <Input id={`${id}-sessionNotes`} maxLength={1000} value={values.notes} onChange={set("notes")} data-testid="input-session-notes" />
      </div>
    </EditableRow>
  );
}
