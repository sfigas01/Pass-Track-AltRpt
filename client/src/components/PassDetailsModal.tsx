import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PassVisits } from "./PassVisits";
import { type ClassPass, type UsageSession } from "@shared/schema";

interface PassDetailsModalProps {
  pass: ClassPass;
  onClose: () => void;
  onAddVisit: (visitedOn: string) => void;
}

const dollars = (cents: number | null) => `$${((cents ?? 0) / 100).toFixed(2)}`;
const day = (date: Date | string) => format(new Date(date), "MMM d, yyyy");
const periodNames: Record<string, string> = { monthly: " a month", yearly: " a year", one_time: ", one time" };

const singular = (unit: string) => unit.replace(/(?<=ss)es$|s$/, ""); // hours, sessions, visits or classes

function passFacts(pass: ClassPass): [label: string, value: string][] {
  const dates: [string, string][] = [
    ["Added", day(pass.purchaseDate)],
    ["Expires", pass.expirationDate ? day(pass.expirationDate) : "Never"],
  ];

  if (pass.trackingType === "usage_based") {
    const membership = dollars(pass.membershipFee) + (periodNames[pass.membershipPeriod ?? ""] ?? "");
    return [
      ["Rate", `${dollars(pass.costPerUnit)} per ${singular(pass.unitType ?? "unit")}`],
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

        {!isUsageBased && <PassVisits pass={pass} onAdd={onAddVisit} />}

        {isUsageBased && (
          <section className="space-y-2">
            <h3 className="font-semibold text-sm">Sessions</h3>
            {isError && <p className="text-sm text-destructive">Couldn't load your sessions. Close this and try again.</p>}
            {sessions?.length === 0 && <p className="text-sm text-muted-foreground">No sessions logged yet.</p>}
            <ul className="divide-y">
              {sessions && [...sessions].reverse().map((session) => (
                <li key={session.id} className="py-2 flex justify-between gap-4 text-sm">
                  <div>
                    <p className="font-medium">{day(session.sessionDate)}</p>
                    <p className="text-muted-foreground">
                      {session.units} {pass.unitType} at {dollars(session.costPerUnit)}
                    </p>
                  </div>
                  <p className="font-medium">{dollars(session.cost)}</p>
                </li>
              ))}
            </ul>
          </section>
        )}
      </DialogContent>
    </Dialog>
  );
}
