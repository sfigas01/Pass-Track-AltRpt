import { format } from "date-fns";
import { Input } from "@/components/ui/input";

// The user's own calendar day, as YYYY-MM-DD.
export const today = () => format(new Date(), "yyyy-MM-dd");

export function DatePaidInput(props: React.ComponentProps<typeof Input>) {
  return <Input type="date" min="2000-01-01" max={today()} required data-testid="input-paid-on" {...props} />;
}
