import { useId, useState } from "react";
import { format, parseISO } from "date-fns";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { paymentLabel, plusTax } from "@/lib/labels";
import { dollars, toCents, toRate } from "@/lib/money";
import type { ClassPass, Payment } from "@shared/schema";
import { beforeTax, withTax } from "@shared/tax";
import { EditableRow } from "./EditableRow";
import { PastDateInput } from "./PastDateInput";
import { TaxField } from "./TaxField";

const saved = ({ paidOn, amount, taxRate }: Payment) => ({
  paidOn,
  amount: (beforeTax(amount, taxRate) / 100).toFixed(2),
  taxRate: String(taxRate),
});

export function PaymentRow({ pass, payment }: { pass: ClassPass; payment: Payment }) {
  const id = useId(); // more than one row can be open at once
  const [values, setValues] = useState(() => saved(payment));

  const price = { amount: toCents(values.amount), taxRate: toRate(values.taxRate) };

  return (
    <EditableRow
      title={format(parseISO(payment.paidOn), "MMM d, yyyy")}
      detail={paymentLabel(pass, payment) + (payment.taxRate ? `, ${dollars(beforeTax(payment.amount, payment.taxRate))}${plusTax(payment.taxRate)}` : "")}
      amount={dollars(payment.amount)}
      url={`/api/payments/${payment.id}`}
      onOpen={() => setValues(saved(payment))}
      correction={() => ({ paidOn: values.paidOn, ...price })}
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
          <Label htmlFor={`${id}-paymentAmount`}>$ before tax</Label>
          <Input
            id={`${id}-paymentAmount`} type="number" inputMode="decimal" min="0.01" max="100000" step="0.01" required
            value={values.amount} data-testid="input-payment-amount"
            onChange={(e) => setValues({ ...values, amount: e.target.value })}
          />
        </div>
      </div>
      <TaxField
        rate={values.taxRate}
        onChange={(taxRate) => setValues({ ...values, taxRate })}
        total={dollars(withTax(price.amount, price.taxRate))}
      />
    </EditableRow>
  );
}
