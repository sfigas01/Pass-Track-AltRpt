import { useId } from "react";
import { format } from "date-fns";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { usePrepaidBalance } from "@/hooks/usePrepaidBalance";
import { paidFromLabels } from "@/lib/labels";
import { dollars, toCents, toRate } from "@/lib/money";
import { PAID_FROM, type ClassPass, type PaidFrom, type UsageSession } from "@shared/schema";
import { withTax } from "@shared/tax";
import { PastDateInput, today } from "./PastDateInput";
import { TaxField } from "./TaxField";

export interface RoundValues {
  day: string;
  course: string;
  rateName: string;
  price: string;
  taxRate: string;
  paidFrom: PaidFrom;
  notes: string;
}

export const newRound = (pass: ClassPass): RoundValues => ({
  day: today(), course: "", rateName: "", price: "", taxRate: String(pass.taxRate), paidFrom: "balance", notes: "",
});

export const savedRound = (round: UsageSession): RoundValues => ({
  day: format(new Date(round.sessionDate), "yyyy-MM-dd"),
  course: round.course ?? "",
  rateName: round.rateName ?? "",
  price: (round.costPerUnit / 100).toFixed(2),
  taxRate: String(round.taxRate),
  paidFrom: round.paidFrom,
  notes: round.notes ?? "",
});

export const roundToSave = ({ day, price, taxRate, ...rest }: RoundValues) => ({
  ...rest,
  sessionDate: new Date(`${day}T12:00:00`), // midday where the user is
  price: toCents(price),
  taxRate: toRate(taxRate),
});

const withCurrent = (names: string[], current: string) => (current && !names.includes(current) ? [current, ...names] : names);

interface RoundFieldsProps {
  pass: ClassPass;
  values: RoundValues;
  onChange: (values: RoundValues) => void;
}

export function RoundFields({ pass, values, onChange }: RoundFieldsProps) {
  const id = useId();
  const balance = usePrepaidBalance(pass);
  const rates = pass.courses.find(({ name }) => name === values.course)?.rates ?? [];

  const pickCourse = (course: string) => onChange({ ...values, course, rateName: "", price: "" });
  const pickRate = (rateName: string) => {
    const rate = rates.find(({ name }) => name === rateName);
    onChange({ ...values, rateName, price: rate ? (rate.price / 100).toFixed(2) : values.price });
  };
  const left = {
    balance: balance && `${dollars(balance.left)} left`,
    free: balance && `${balance.freeLeft} left`,
    extra: "Not covered by the pass",
  };

  return (
    <>
      <div className="space-y-2">
        <Label htmlFor={`${id}-day`}>Date</Label>
        <PastDateInput id={`${id}-day`} value={values.day} onChange={(e) => onChange({ ...values, day: e.target.value })} data-testid="input-round-day" />
      </div>

      <div className="space-y-2">
        <Label htmlFor={`${id}-course`}>Course</Label>
        {pass.courses.length ? (
          <Select value={values.course} onValueChange={pickCourse} required>
            <SelectTrigger id={`${id}-course`} data-testid="select-round-course"><SelectValue placeholder="Pick a course" /></SelectTrigger>
            <SelectContent>
              {withCurrent(pass.courses.map(({ name }) => name), values.course).map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}
            </SelectContent>
          </Select>
        ) : (
          <>
            <Input
              id={`${id}-course`} maxLength={100} required value={values.course} data-testid="input-round-course"
              onChange={(e) => onChange({ ...values, course: e.target.value })}
            />
            <p className="text-xs text-muted-foreground">Add your courses and rates in Details to pick them here.</p>
          </>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        {rates.length > 0 && (
          <div className="space-y-2">
            <Label htmlFor={`${id}-rate`}>Rate</Label>
            <Select value={values.rateName} onValueChange={pickRate}>
              <SelectTrigger id={`${id}-rate`} data-testid="select-round-rate"><SelectValue placeholder="Pick a rate" /></SelectTrigger>
              <SelectContent>
                {withCurrent(rates.map(({ name }) => name), values.rateName).map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        )}
        <div className="space-y-2">
          <Label htmlFor={`${id}-price`}>$ before tax</Label>
          <Input
            id={`${id}-price`} type="number" inputMode="decimal" min="0" max="10000" step="0.01" required
            value={values.price} onChange={(e) => onChange({ ...values, price: e.target.value })} data-testid="input-round-price"
          />
        </div>
      </div>

      <fieldset>
        <legend className="text-sm font-medium mb-2">Paid from</legend>
        <RadioGroup value={values.paidFrom} onValueChange={(paidFrom) => onChange({ ...values, paidFrom: paidFrom as PaidFrom })}>
          {PAID_FROM.map((source) => (
            <Label key={source} className="flex items-center gap-2 font-normal">
              <RadioGroupItem value={source} data-testid={`radio-${source}`} />
              <span className="flex-1">{paidFromLabels[source]}</span>
              <span className="text-muted-foreground">{left[source]}</span>
            </Label>
          ))}
        </RadioGroup>
      </fieldset>

      {values.paidFrom === "extra" && (
        <TaxField
          rate={values.taxRate}
          onChange={(taxRate) => onChange({ ...values, taxRate })}
          total={dollars(withTax(toCents(values.price), toRate(values.taxRate)))}
        />
      )}

      <div className="space-y-2">
        <Label htmlFor={`${id}-notes`}>Notes (optional)</Label>
        <Input id={`${id}-notes`} maxLength={1000} value={values.notes} onChange={(e) => onChange({ ...values, notes: e.target.value })} />
      </div>
    </>
  );
}
