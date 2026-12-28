import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CalendarIcon, Plus } from "lucide-react";
import { format } from "date-fns";
import { cn } from "@/lib/utils";
import { TaxField } from "./TaxField";
import { dollars, toRate } from "@/lib/money";
import { useSessions } from "@/hooks/useSessions";
import { shareFreeUnits } from "@shared/free-units";
import { sessionCost } from "@shared/tax";
import { type ClassPass } from "@shared/schema";

interface LogSessionModalProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  pass: ClassPass | null;
  onSubmit?: (data: { passId: string; sessionDate: Date; units: number; costPerUnit?: number; taxRate: number }) => void;
}

export function LogSessionModal({ open, onOpenChange, pass, onSubmit }: LogSessionModalProps) {
  const [sessionDate, setSessionDate] = useState<Date>(new Date());
  const [unitsUsed, setUnitsUsed] = useState<string>('');
  const [costPerUnitOverride, setCostPerUnitOverride] = useState<string>('');

  const [chosenTaxRate, setChosenTaxRate] = useState<string>();
  const typedTaxRate = chosenTaxRate ?? String(pass?.taxRate ?? 0);
  const taxRate = toRate(typedTaxRate);

  const { data: sessions } = useSessions(pass, !!pass?.weeklyFreeUnits);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!pass || !unitsUsed || parseFloat(unitsUsed) <= 0) {
      return;
    }

    const data: { passId: string; sessionDate: Date; units: number; costPerUnit?: number; taxRate: number } = {
      passId: pass.id,
      sessionDate,
      units: parseFloat(unitsUsed),
      taxRate,
    };

    // Include override if provided
    if (costPerUnitOverride && parseFloat(costPerUnitOverride) > 0) {
      data.costPerUnit = Math.round(parseFloat(costPerUnitOverride) * 100); // convert to cents
    }

    onSubmit?.(data);
    
    // Reset form
    setSessionDate(new Date());
    setUnitsUsed('');
    setCostPerUnitOverride('');
    setChosenTaxRate(undefined);
    onOpenChange?.(false);
  };

  if (!pass) return null;

  // Use override if provided, otherwise use default
  const effectiveCostPerUnit = costPerUnitOverride && parseFloat(costPerUnitOverride) > 0
    ? parseFloat(costPerUnitOverride)
    : ((pass.costPerUnit || 0) / 100);
  
  const units = parseFloat(unitsUsed) || 0;
  const freeUnits = shareFreeUnits(pass, [...(sessions ?? []), { id: "new", units, sessionDate, createdAt: new Date() }]).get("new") ?? 0;
  const calculatedCost = sessionCost({
    units,
    freeUnits,
    costPerUnit: Math.round(effectiveCostPerUnit * 100),
    taxRate,
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" data-testid="modal-log-session">
        <DialogHeader>
          <DialogTitle>Log Session - {pass.studioName}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label>Session Date</Label>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  className={cn(
                    "w-full justify-start text-left font-normal",
                    !sessionDate && "text-muted-foreground"
                  )}
                  data-testid="button-session-date"
                >
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {sessionDate ? format(sessionDate, "MMM d, yyyy") : "Pick a date"}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar
                  mode="single"
                  selected={sessionDate}
                  onSelect={(date) => date && setSessionDate(date)}
                  initialFocus
                />
              </PopoverContent>
            </Popover>
          </div>

          <div className="space-y-2">
            <Label htmlFor="unitsUsed">
              {pass.unitType ? `${pass.unitType.charAt(0).toUpperCase()}${pass.unitType.slice(1)} Used` : 'Units Used'}
            </Label>
            <Input
              id="unitsUsed"
              type="text"
              inputMode="decimal"
              placeholder="2.5"
              value={unitsUsed}
              onChange={(e) => {
                const inputValue = e.target.value;
                if (inputValue === '' || /^\d*\.?\d*$/.test(inputValue)) {
                  setUnitsUsed(inputValue);
                }
              }}
              data-testid="input-units-used"
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="costPerUnit">
              Cost per {pass.unitType ? pass.unitType.slice(0, -1) : 'Unit'} before tax (Optional)
            </Label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">$</span>
              <Input
                id="costPerUnit"
                type="text"
                inputMode="decimal"
                placeholder={((pass.costPerUnit || 0) / 100).toFixed(2)}
                value={costPerUnitOverride}
                onChange={(e) => {
                  const inputValue = e.target.value;
                  if (inputValue === '' || /^\d*\.?\d*$/.test(inputValue)) {
                    setCostPerUnitOverride(inputValue);
                  }
                }}
                className="pl-7"
                data-testid="input-cost-override"
              />
            </div>
            <p className="text-xs text-muted-foreground">
              Default: ${((pass.costPerUnit || 0) / 100).toFixed(2)} per {pass.unitType ? pass.unitType.slice(0, -1) : 'unit'}
            </p>
          </div>

          {freeUnits > 0 && (
            <p className="text-sm" data-testid="text-free-units">
              <span className="font-medium">{freeUnits} free</span> this week, {Number((units - freeUnits).toFixed(3))} to pay for
            </p>
          )}

          <TaxField rate={typedTaxRate} onChange={setChosenTaxRate} total={dollars(calculatedCost)} />

          <div className="flex gap-2 pt-4">
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              onClick={() => onOpenChange?.(false)}
              data-testid="button-cancel"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              className="flex-1"
              data-testid="button-save-session"
            >
              <Plus className="w-4 h-4 mr-1" />
              Log Session
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
