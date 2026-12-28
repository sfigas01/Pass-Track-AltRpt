import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { paymentLabel, singular } from "@/lib/labels";
import { dollars, toRate } from "@/lib/money";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { ClassPass, Spending } from "@shared/schema";
import { DEFAULT_TAX_RATE, withTax } from "@shared/tax";
import { TaxField } from "./TaxField";

interface Entry {
  id: string;
  kind: "payment" | "session" | "pass";
  day: string;
  label: string;
  amount: number;
  looksUntaxed: boolean;
}

// Whole-dollar prices were typed before tax; ones with cents already include it.
const isWholeDollars = (cents: number) => Math.round(cents) % 100 === 0;

// Everything on a pass that has no tax rate: its price for new sessions first, then payments and sessions, newest first.
function untaxedEntries(pass: ClassPass, { payments, sessions }: Spending): Entry[] {
  const isPayPerUse = pass.trackingType === "usage_based";
  const paid: Entry[] = [
    ...payments.filter((payment) => payment.passId === pass.id && !payment.taxRate)
      .map((payment) => ({
        id: payment.id, kind: "payment" as const, day: payment.paidOn,
        label: paymentLabel(pass, payment), amount: payment.amount, looksUntaxed: isWholeDollars(payment.amount),
      })),
    ...sessions.filter((session) => isPayPerUse && session.passId === pass.id && !session.taxRate && session.cost)
      .map((session) => ({
        id: session.id, kind: "session" as const, day: format(new Date(session.sessionDate), "yyyy-MM-dd"),
        label: `${session.units} ${pass.unitType}`, amount: session.cost, looksUntaxed: isWholeDollars(session.cost / (session.units - session.freeUnits)),
      })),
  ].sort((a, b) => b.day.localeCompare(a.day));

  const rate: Entry[] = isPayPerUse && !pass.archived && !pass.taxRate && pass.costPerUnit
    ? [{
        id: pass.id, kind: "pass", day: "", label: `Rate for new sessions, per ${singular(pass.unitType ?? "unit")}`,
        amount: pass.costPerUnit, looksUntaxed: isWholeDollars(pass.costPerUnit),
      }]
    : [];
  return [...rate, ...paid];
}

export function AddTaxModal() {
  const { data: passes } = useQuery<ClassPass[]>({ queryKey: ["/api/class-passes"] });
  const { data: spending } = useQuery<Spending>({ queryKey: ["/api/class-passes", "spending"] });
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [taxRate, setTaxRate] = useState(String(DEFAULT_TAX_RATE));

  const groups = passes && spending
    ? passes.map((pass) => ({ pass, entries: untaxedEntries(pass, spending) })).filter(({ entries }) => entries.length)
    : [];
  const all = groups.flatMap(({ entries }) => entries);
  const chosen = all.filter(({ id }) => picked.includes(id));
  const idsOf = (kind: Entry["kind"]) => chosen.filter((entry) => entry.kind === kind).map(({ id }) => id);
  const rate = toRate(taxRate);
  const added = chosen.filter(({ kind }) => kind !== "pass").reduce((sum, { amount }) => sum + withTax(amount, rate) - amount, 0);

  const save = useMutation({
    mutationFn: () => apiRequest("POST", "/api/class-passes/add-tax", {
      taxRate: rate, paymentIds: idsOf("payment"), sessionIds: idsOf("session"), passIds: idsOf("pass"),
    }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["/api/class-passes"] });
      setOpen(false);
    },
  });

  if (!all.length) return null;

  const toggle = (ids: string[], checked: boolean) =>
    setPicked(checked ? Array.from(new Set([...picked, ...ids])) : picked.filter((id) => !ids.includes(id)));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    save.mutate();
  };

  return (
    <>
      <Button
        variant="ghost" className="w-full text-muted-foreground" data-testid="button-add-tax"
        onClick={() => {
          setPicked(all.filter(({ looksUntaxed }) => looksUntaxed).map(({ id }) => id));
          save.reset();
          setOpen(true);
        }}
      >
        Add tax to older entries
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto" data-testid="modal-add-tax">
          <DialogHeader>
            <DialogTitle>Add tax to older entries</DialogTitle>
            <DialogDescription>Whole-dollar prices are ticked, since those look like they were typed before tax. Untick any that already include it.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            {groups.map(({ pass, entries }) => {
              const ids = entries.map(({ id }) => id);
              return (
                <fieldset key={pass.id} className="rounded-md border p-3">
                  <Label className="flex items-center gap-3 font-semibold pb-2">
                    <Checkbox checked={ids.every((id) => picked.includes(id))} onCheckedChange={(checked) => toggle(ids, checked === true)} />
                    {pass.studioName}
                  </Label>
                  <div className="divide-y">
                    {entries.map((entry) => (
                      <Label key={entry.id} className="flex items-center gap-3 py-2 font-normal">
                        <Checkbox checked={picked.includes(entry.id)} onCheckedChange={(checked) => toggle([entry.id], checked === true)} />
                        <span className="flex-1 min-w-0">
                          {entry.day && <span className="block font-medium">{format(parseISO(entry.day), "MMM d, yyyy")}</span>}
                          <span className="block text-muted-foreground">{entry.label}</span>
                        </span>
                        <span className="text-right">
                          <span className="block font-medium">{dollars(picked.includes(entry.id) ? withTax(entry.amount, rate) : entry.amount)}</span>
                          {picked.includes(entry.id) && <span className="block text-muted-foreground">was {dollars(entry.amount)}</span>}
                        </span>
                      </Label>
                    ))}
                  </div>
                </fieldset>
              );
            })}

            <TaxField rate={taxRate} onChange={setTaxRate} total={`${dollars(added)} more in your spending`} />
            {save.isError && <p role="alert" className="text-sm text-destructive">That didn't save, and nothing changed. Try again.</p>}
            <div className="flex gap-2">
              <Button type="button" variant="outline" className="flex-1" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" className="flex-1" disabled={!chosen.length || !rate || save.isPending} data-testid="button-save-tax">
                Add tax to {chosen.length}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
