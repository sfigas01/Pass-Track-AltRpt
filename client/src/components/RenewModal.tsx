import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PastDateInput, today } from "./PastDateInput";
import { TaxField } from "./TaxField";
import { dollars, toCents, toRate } from "@/lib/money";
import { beforeTax, withTax } from "@shared/tax";
import { type ClassPass } from "@shared/schema";

interface RenewModalProps {
  pass: ClassPass;
  onClose: () => void;
  onSubmit: (data: { amount: number; taxRate: number; paidOn: string }) => void;
}

export function RenewModal({ pass, onClose, onSubmit }: RenewModalProps) {
  const isPrepaid = pass.trackingType === "prepaid";
  const [amount, setAmount] = useState(isPrepaid ? "" : (beforeTax(pass.membershipFee ?? 0, pass.taxRate) / 100).toFixed(2));
  const [taxRate, setTaxRate] = useState(String(pass.taxRate));
  const [paidOn, setPaidOn] = useState(today);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit({ amount: toCents(amount), taxRate: toRate(taxRate), paidOn });
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md" data-testid="modal-renew">
        <DialogHeader>
          <DialogTitle>{isPrepaid ? "Add Money" : "Renew Membership"}</DialogTitle>
          <DialogDescription>
            {isPrepaid ? "Add to the balance of" : "Record another membership fee for"} {pass.studioName}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="renewAmount">Amount before tax ($)</Label>
            <Input
              id="renewAmount"
              type="number"
              inputMode="decimal"
              min="0.01"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              data-testid="input-renew-amount"
              required
            />
          </div>
          <TaxField rate={taxRate} onChange={setTaxRate} total={dollars(withTax(toCents(amount), toRate(taxRate)))} />
          <div className="space-y-2">
            <Label htmlFor="renewPaidOn">Date Paid</Label>
            <PastDateInput data-testid="input-paid-on" id="renewPaidOn" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
          </div>
          <div className="flex gap-2 pt-2">
            <Button type="button" variant="outline" className="flex-1" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" className="flex-1" data-testid="button-submit-renew">
              <RefreshCw className="w-4 h-4 mr-1" />
              {isPrepaid ? "Add" : "Renew"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
