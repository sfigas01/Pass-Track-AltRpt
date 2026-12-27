import { useId } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface TaxFieldProps {
  rate: string;
  onChange: (rate: string) => void;
  total: string; // what the price above comes to with this rate
}

export function TaxField({ rate, onChange, total }: TaxFieldProps) {
  const id = useId();
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>Tax (%)</Label>
      <div className="flex items-center gap-3">
        <Input
          id={id} type="number" inputMode="decimal" min="0" max="30" step="any" required className="w-24 shrink-0"
          value={rate} onChange={(e) => onChange(e.target.value)} data-testid="input-tax-rate"
        />
        <p className="text-sm" data-testid="text-with-tax">With tax: <span className="font-semibold">{total}</span></p>
      </div>
      <p className="text-xs text-muted-foreground">Ontario is 13%. Change it if you paid somewhere else.</p>
    </div>
  );
}
