import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { plusTax, singular } from "@/lib/labels";
import { dollars } from "@/lib/money";
import { PassVisits } from "./PassVisits";
import { PaymentRow } from "./PaymentRow";
import { SessionRow } from "./SessionRow";
import { type ClassPass, type Payment, type UsageSession } from "@shared/schema";

interface PassDetailsModalProps {
  pass: ClassPass;
  onClose: () => void;
  onAddVisit?: (visitedOn: string) => void; // left out where visits are only shown
}

const day = (date: Date | string) => format(new Date(date), "MMM d, yyyy");
const periodNames: Record<string, string> = { monthly: " a month", yearly: " a year", one_time: ", one time" };

function passFacts(pass: ClassPass): [label: string, value: string][] {
  const dates: [string, string][] = [
    ["Added", day(pass.purchaseDate)],
    ["Expires", pass.expirationDate ? day(pass.expirationDate) : "Never"],
  ];

  if (pass.trackingType === "usage_based") {
    const membership = dollars(pass.membershipFee) + (periodNames[pass.membershipPeriod ?? ""] ?? "");
    return [
      ["Rate", `${dollars(pass.costPerUnit)} per ${singular(pass.unitType ?? "unit")}${plusTax(pass.taxRate)}`],
      ["Membership", pass.membershipFee ? membership : "None"],
      ...dates,
    ];
  }

  const total = pass.totalClasses ?? 0;
  const left = pass.remainingClasses ?? 0;
  return [
    ["Cost", dollars(pass.cost)],
    ["Classes used", `${total - left} of ${total}`],
    ["Classes left", `${left}`],
    ...dates,
  ];
}

export function PassDetailsModal({ pass, onClose, onAddVisit }: PassDetailsModalProps) {
  const isUsageBased = pass.trackingType === "usage_based";
  const { data: sessions, isError } = useQuery<UsageSession[]>({
    queryKey: ["/api/class-passes", pass.id, "sessions"],
    enabled: isUsageBased,
  });
  const { data: payments, isError: paymentsFailed } = useQuery<Payment[]>({
    queryKey: ["/api/class-passes", pass.id, "payments"],
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto" data-testid="modal-pass-details">
        <DialogHeader>
          <DialogTitle>{pass.studioName}</DialogTitle>
          <DialogDescription>{isUsageBased ? "Pay per use" : "Class pack"}</DialogDescription>
        </DialogHeader>

        <dl className="space-y-2 text-sm">
          {passFacts(pass).map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="font-medium text-right">{value}</dd>
            </div>
          ))}
        </dl>

        {pass.notes && <p className="text-sm whitespace-pre-wrap break-words p-3 bg-muted/30 rounded-md">{pass.notes}</p>}

        {paymentsFailed && <p className="text-sm text-destructive">Couldn't load your payments. Close this and try again.</p>}
        {!!payments?.length && (
          <section className="space-y-2" data-testid="section-payments">
            <h3 className="font-semibold text-sm">Payments</h3>
            <ul className="divide-y">
              {[...payments].reverse().map((payment) => <PaymentRow key={payment.id} pass={pass} payment={payment} />)}
            </ul>
          </section>
        )}

        {!isUsageBased && <PassVisits pass={pass} onAdd={onAddVisit} />}

        {isUsageBased && (
          <section className="space-y-2" data-testid="section-sessions">
            <h3 className="font-semibold text-sm">Sessions</h3>
            {isError && <p className="text-sm text-destructive">Couldn't load your sessions. Close this and try again.</p>}
            {sessions?.length === 0 && <p className="text-sm text-muted-foreground">No sessions logged yet.</p>}
            <ul className="divide-y">
              {sessions && [...sessions].reverse().map((session) => <SessionRow key={session.id} pass={pass} session={session} />)}
            </ul>
          </section>
        )}
      </DialogContent>
    </Dialog>
  );
}
