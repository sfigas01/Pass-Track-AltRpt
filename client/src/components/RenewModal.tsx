import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PastDateInput, today } from "./PastDateInput";
import { type ClassPass } from "@shared/schema";

interface RenewModalProps {
  pass: ClassPass;
  onClose: () => void;
  onSubmit: (data: { amount: number; paidOn: string }) => void;
}

export function RenewModal({ pass, onClose, onSubmit }: RenewModalProps) {
  const [amount, setAmount] = useState(((pass.membershipFee ?? 0) / 100).toFixed(2));
  const [paidOn, setPaidOn] = useState(today);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit({ amount: Math.round(parseFloat(amount) * 100), paidOn });
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md" data-testid="modal-renew">
        <DialogHeader>
          <DialogTitle>Renew Membership</DialogTitle>
          <DialogDescription>Record another membership fee for {pass.studioName}</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="renewAmount">Amount ($)</Label>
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
              Renew
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
