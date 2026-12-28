import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CalendarIcon, Plus } from "lucide-react";
import { format } from "date-fns";
import { cn } from "@/lib/utils";
import { PastDateInput, today } from "./PastDateInput";
import { TaxField } from "./TaxField";
import { singular } from "@/lib/labels";
import { dollars, toCents, toRate } from "@/lib/money";
import { DEFAULT_TAX_RATE, withTax } from "@shared/tax";
import { type InsertClassPass } from "@shared/schema";

interface AddPassModalProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onSubmit?: (data: InsertClassPass & { paidOn: string }) => void;
  children?: React.ReactNode;
}

type TrackingType = 'class_pack' | 'usage_based' | 'prepaid';

export function AddPassModal({ open, onOpenChange, onSubmit, children }: AddPassModalProps) {
  const [trackingType, setTrackingType] = useState<TrackingType>('class_pack');
  const [formData, setFormData] = useState<any>({});
  const [expirationDate, setExpirationDate] = useState<Date>();
  const [doesNotExpire, setDoesNotExpire] = useState(false);
  const [costDisplayValue, setCostDisplayValue] = useState('');
  const [membershipFeeValue, setMembershipFeeValue] = useState('');
  const [weeklyFreeValue, setWeeklyFreeValue] = useState('');
  const [costPerUnitValue, setCostPerUnitValue] = useState('');
  const [taxRate, setTaxRate] = useState(String(DEFAULT_TAX_RATE));
  const [chosenPaidOn, setChosenPaidOn] = useState<string>();
  const paidOn = chosenPaidOn ?? today();

  const taxed = (typed: string) => dollars(withTax(toCents(typed), toRate(taxRate)));
  const totalWithTax = trackingType !== 'usage_based'
    ? taxed(costDisplayValue)
    : `${taxed(costPerUnitValue)} per ${singular(formData.unitType || 'unit')}` +
      (toCents(membershipFeeValue) ? `, ${taxed(membershipFeeValue)} membership` : '');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    let passData: any;
    
    if (trackingType === 'class_pack') {
      // Parse cost from display value
      const costValue = parseFloat(costDisplayValue) || 0;
      const costInCents = Math.round(costValue * 100);
      
      // Validate required fields
      if (!formData.studioName || !formData.totalClasses || costDisplayValue === '') {
        return;
      }

      passData = {
        trackingType: 'class_pack' as const,
        studioName: formData.studioName,
        totalClasses: formData.totalClasses,
        cost: costInCents,
        taxRate: toRate(taxRate),
        notes: formData.notes || undefined,
        expirationDate: doesNotExpire ? undefined : expirationDate,
        paidOn,
      };
    } else if (trackingType === 'prepaid') {
      if (!formData.studioName || !toCents(costDisplayValue)) {
        return;
      }

      passData = {
        trackingType: 'prepaid' as const,
        studioName: formData.studioName,
        cost: toCents(costDisplayValue),
        taxRate: toRate(taxRate),
        freeRounds: formData.freeRounds || 0,
        notes: formData.notes || undefined,
        expirationDate: doesNotExpire ? undefined : expirationDate,
        paidOn,
      };
    } else {
      // Usage-based tracking
      const costPerUnit = parseFloat(costPerUnitValue) || 0;
      const costPerUnitCents = Math.round(costPerUnit * 100);
      const membershipFee = parseFloat(membershipFeeValue) || 0;
      const membershipFeeCents = Math.round(membershipFee * 100);
      
      // Validate required fields
      if (!formData.studioName || !formData.unitType || costPerUnitValue === '') {
        return;
      }

      passData = {
        trackingType: 'usage_based' as const,
        studioName: formData.studioName,
        unitType: formData.unitType,
        costPerUnit: costPerUnitCents,
        membershipFee: membershipFeeCents > 0 ? membershipFeeCents : undefined,
        membershipPeriod: membershipFeeCents > 0 && formData.membershipPeriod ? formData.membershipPeriod : undefined,
        weeklyFreeUnits: parseFloat(weeklyFreeValue) || 0,
        cost: membershipFeeCents, // Store membership fee in cost field (can be 0)
        taxRate: toRate(taxRate),
        notes: formData.notes || undefined,
        expirationDate: doesNotExpire ? undefined : expirationDate,
        paidOn,
      };
    }

    onSubmit?.(passData);
    
    // Reset form
    setFormData({});
    setExpirationDate(undefined);
    setDoesNotExpire(false);
    setCostDisplayValue('');
    setMembershipFeeValue('');
    setWeeklyFreeValue('');
    setCostPerUnitValue('');
    setTaxRate(String(DEFAULT_TAX_RATE));
    setChosenPaidOn(undefined);
    setTrackingType('class_pack');
    onOpenChange?.(false);
  };

  const updateFormData = (field: string, value: any) => {
    setFormData((prev: any) => ({ ...prev, [field]: value }));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {children && <DialogTrigger asChild>{children}</DialogTrigger>}
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto" data-testid="modal-add-pass">
        <DialogHeader>
          <DialogTitle>Add New Pass</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Tracking Type Toggle */}
          <div className="space-y-2">
            <Label>Tracking Type</Label>
            <Tabs value={trackingType} onValueChange={(value) => setTrackingType(value as TrackingType)}>
              <TabsList className="grid w-full grid-cols-3">
                <TabsTrigger value="class_pack" data-testid="tab-class-pack">Class Pack</TabsTrigger>
                <TabsTrigger value="usage_based" data-testid="tab-usage-based">Pay Per Use</TabsTrigger>
                <TabsTrigger value="prepaid" data-testid="tab-prepaid">Prepaid</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>

          <div className="space-y-2">
            <Label htmlFor="studioName">{trackingType === 'class_pack' ? 'Studio Name' : 'Activity Name'}</Label>
            <Input
              id="studioName"
              placeholder={trackingType === 'class_pack' ? 'e.g. CorePower Yoga' : 'e.g. Golf Simulator'}
              value={formData.studioName || ''}
              onChange={(e) => updateFormData('studioName', e.target.value)}
              data-testid="input-studio-name"
              required
            />
          </div>

          {trackingType !== 'usage_based' ? (
            <>
              {trackingType === 'class_pack' ? <div className="space-y-2">
                <Label htmlFor="totalClasses">Number of Classes</Label>
                <Input
                  id="totalClasses"
                  type="number"
                  min="1"
                  placeholder="10"
                  value={formData.totalClasses || ''}
                  onChange={(e) => updateFormData('totalClasses', parseInt(e.target.value) || 0)}
                  data-testid="input-total-classes"
                  required
                />
              </div> : (
                <div className="space-y-2">
                  <Label htmlFor="newFreeRounds">Free rounds included (Optional)</Label>
                  <Input
                    id="newFreeRounds"
                    type="number"
                    min="0"
                    max="99"
                    placeholder="0"
                    value={formData.freeRounds || ''}
                    onChange={(e) => updateFormData('freeRounds', parseInt(e.target.value) || 0)}
                    data-testid="input-free-rounds"
                  />
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor="cost">{trackingType === 'class_pack' ? 'Cost before tax' : 'Money loaded, before tax'}</Label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-muted-foreground">$</span>
                  <Input
                    id="cost"
                    type="text"
                    inputMode="decimal"
                    placeholder="120.00"
                    className="pl-8"
                    value={costDisplayValue}
                    onChange={(e) => {
                      const inputValue = e.target.value;
                      if (inputValue === '' || /^\d*\.?\d*$/.test(inputValue)) {
                        setCostDisplayValue(inputValue);
                      }
                    }}
                    data-testid="input-cost"
                    required
                  />
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="space-y-2">
                <Label htmlFor="unitType">Unit Type</Label>
                <Select value={formData.unitType || ''} onValueChange={(value) => updateFormData('unitType', value)}>
                  <SelectTrigger data-testid="select-unit-type">
                    <SelectValue placeholder="Select unit type" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="hours">Hours</SelectItem>
                    <SelectItem value="sessions">Sessions</SelectItem>
                    <SelectItem value="visits">Visits</SelectItem>
                    <SelectItem value="classes">Classes</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="costPerUnit">Cost per {singular(formData.unitType || 'unit')} before tax</Label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-muted-foreground">$</span>
                  <Input
                    id="costPerUnit"
                    type="text"
                    inputMode="decimal"
                    placeholder="25.00"
                    className="pl-8"
                    value={costPerUnitValue}
                    onChange={(e) => {
                      const inputValue = e.target.value;
                      if (inputValue === '' || /^\d*\.?\d*$/.test(inputValue)) {
                        setCostPerUnitValue(inputValue);
                      }
                    }}
                    data-testid="input-cost-per-unit"
                    required
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="membershipFee">Membership fee before tax (Optional)</Label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-muted-foreground">$</span>
                  <Input
                    id="membershipFee"
                    type="text"
                    inputMode="decimal"
                    placeholder="0.00"
                    className="pl-8"
                    value={membershipFeeValue}
                    onChange={(e) => {
                      const inputValue = e.target.value;
                      if (inputValue === '' || /^\d*\.?\d*$/.test(inputValue)) {
                        setMembershipFeeValue(inputValue);
                      }
                    }}
                    data-testid="input-membership-fee"
                  />
                </div>
              </div>

              {membershipFeeValue && parseFloat(membershipFeeValue) > 0 && (
                <div className="space-y-2">
                  <Label htmlFor="membershipPeriod">Membership Period</Label>
                  <Select value={formData.membershipPeriod || ''} onValueChange={(value) => updateFormData('membershipPeriod', value)}>
                    <SelectTrigger data-testid="select-membership-period">
                      <SelectValue placeholder="Select period" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="monthly">Monthly</SelectItem>
                      <SelectItem value="yearly">Yearly</SelectItem>
                      <SelectItem value="one_time">One Time</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor="newWeeklyFree">Free {formData.unitType || 'units'} each week (Optional)</Label>
                <Input
                  id="newWeeklyFree"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max="168"
                  step="any"
                  placeholder="0"
                  value={weeklyFreeValue}
                  onChange={(e) => setWeeklyFreeValue(e.target.value)}
                  data-testid="input-new-weekly-free"
                />
              </div>
            </>
          )}

          <TaxField rate={taxRate} onChange={setTaxRate} total={totalWithTax} />

          {(trackingType !== 'usage_based' || parseFloat(membershipFeeValue) > 0) && (
            <div className="space-y-2">
              <Label htmlFor="paidOn">Date Paid</Label>
              <PastDateInput data-testid="input-paid-on" id="paidOn" value={paidOn} onChange={(e) => setChosenPaidOn(e.target.value)} />
            </div>
          )}

          <div className="space-y-2">
            <Label>Expiration Date</Label>
            
            <div className="flex items-center space-x-2 mb-2">
              <Checkbox
                id="does-not-expire"
                checked={doesNotExpire}
                onCheckedChange={(checked) => {
                  setDoesNotExpire(!!checked);
                  if (checked) {
                    setExpirationDate(undefined);
                  }
                }}
                data-testid="checkbox-does-not-expire"
              />
              <Label
                htmlFor="does-not-expire"
                className="text-sm font-normal cursor-pointer"
              >
                This pass does not expire
              </Label>
            </div>

            {!doesNotExpire && (
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    className={cn(
                      "w-full justify-start text-left font-normal",
                      !expirationDate && "text-muted-foreground"
                    )}
                    data-testid="button-expiration-date"
                  >
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {expirationDate ? format(expirationDate, "MMM d, yyyy") : "Pick a date"}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={expirationDate}
                    onSelect={setExpirationDate}
                    initialFocus
                  />
                </PopoverContent>
              </Popover>
            )}

            {doesNotExpire && (
              <div className="text-sm text-muted-foreground p-3 bg-muted/30 rounded-md">
                This pass will never expire and can be used indefinitely.
              </div>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="notes">Notes (optional)</Label>
            <Textarea
              id="notes"
              placeholder="Add any notes about this pass..."
              value={formData.notes || ''}
              onChange={(e) => updateFormData('notes', e.target.value)}
              data-testid="input-notes"
              className="resize-none"
              rows={3}
            />
          </div>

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
              data-testid="button-save-pass"
            >
              <Plus className="w-4 h-4 mr-1" />
              Add Pass
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}