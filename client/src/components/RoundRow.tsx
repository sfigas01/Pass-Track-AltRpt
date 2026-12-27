import { useState } from "react";
import { format } from "date-fns";
import { paidFromLabels, plusTax } from "@/lib/labels";
import { dollars } from "@/lib/money";
import type { ClassPass, UsageSession } from "@shared/schema";
import { EditableRow } from "./EditableRow";
import { RoundFields, roundToSave, savedRound } from "./RoundFields";

export function RoundRow({ pass, round }: { pass: ClassPass; round: UsageSession }) {
  const [values, setValues] = useState(() => savedRound(round));
  const source = paidFromLabels[round.paidFrom] + (round.paidFrom === "extra" ? `, ${dollars(round.costPerUnit)}${plusTax(round.taxRate)}` : "");

  return (
    <EditableRow
      title={[round.course, round.rateName].filter(Boolean).join(", ")}
      detail={`${format(new Date(round.sessionDate), "MMM d, yyyy")} · ${source}`}
      amount={dollars(round.balanceUsed || round.cost)}
      notes={round.notes}
      url={`/api/rounds/${round.id}`}
      deleteUrl={`/api/usage-sessions/${round.id}`}
      noun="round"
      onOpen={() => setValues(savedRound(round))}
      correction={() => roundToSave(values)}
    >
      <RoundFields pass={pass} values={values} onChange={setValues} />
    </EditableRow>
  );
}
