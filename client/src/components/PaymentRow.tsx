import { useId, useState } from "react";
import { format, parseISO } from "date-fns";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { paymentLabel } from "@/lib/labels";
import { dollars } from "@/lib/money";
import type { ClassPass, Payment } from "@shared/schema";
import { EditableRow } from "./EditableRow";
import { PastDateInput } from "./PastDateInput";

const saved = (payment: Payment) => ({ paidOn: payment.paidOn, amount: (payment.amount / 100).toFixed(2) });

export function PaymentRow({ pass, payment }: { pass: ClassPass; payment: Payment }) {
  const id = useId(); // more than one row can be open at once
  const [values, setValues] = useState(() => saved(payment));

  return (
    <EditableRow
      title={format(parseISO(payment.paidOn), "MMM d, yyyy")}
      detail={paymentLabel(pass, payment)}
      amount={dollars(payment.amount)}
      url={`/api/payments/${payment.id}`}
      onOpen={() => setValues(saved(payment))}
      correction={() => ({ paidOn: values.paidOn, amount: Math.round(parseFloat(values.amount) * 100) })}
    >
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2">
          <Label htmlFor={`${id}-paymentDay`}>Date paid</Label>
          <PastDateInput
            id={`${id}-paymentDay`} value={values.paidOn} data-testid="input-payment-day"
            onChange={(e) => setValues({ ...values, paidOn: e.target.value })}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${id}-paymentAmount`}>Amount ($)</Label>
          <Input
            id={`${id}-paymentAmount`} type="number" inputMode="decimal" min="0.01" max="100000" step="0.01" required
            value={values.amount} data-testid="input-payment-amount"
            onChange={(e) => setValues({ ...values, amount: e.target.value })}
          />
        </div>
      </div>
    </EditableRow>
  );
}
