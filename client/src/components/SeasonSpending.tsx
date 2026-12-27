import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { Copy, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { copyToNextYear } from "@/lib/seasons";
import { currentSeason, summarizeSpending, type SpendEntry } from "@shared/spending";
import type { Season, SeasonInput } from "@shared/schema";
import { today } from "./PastDateInput";
import { SeasonModal } from "./SeasonModal";
import { SpendingSummary } from "./SpendingSummary";

const formatDay = (day: string) => format(parseISO(day), "MMM d, yyyy");

export function SeasonSpending({ entries, activities }: { entries: SpendEntry[]; activities: string[] }) {
  const { data: seasons, isError } = useQuery<Season[]>({ queryKey: ["/api/seasons"] });
  const [selectedId, setSelectedId] = useState<string>();
  const [editing, setEditing] = useState<SeasonInput & { id?: string }>();

  if (isError) return <p className="text-sm text-destructive">Couldn't load your seasons. Refresh the page to try again.</p>;
  if (!seasons) return null;

  const season = seasons.find(({ id }) => id === selectedId) ?? currentSeason(seasons, today());
  const startNew = () => setEditing({ name: "", startsOn: "", endsOn: "", activities: [] });

  return (
    <>
      {season ? (
        <>
          <div className="flex gap-2">
            <Select value={season.id} onValueChange={setSelectedId}>
              <SelectTrigger aria-label="Season" data-testid="select-season"><SelectValue /></SelectTrigger>
              <SelectContent>
                {seasons.map(({ id, name }) => <SelectItem key={id} value={id}>{name}</SelectItem>)}
              </SelectContent>
            </Select>
            <Button variant="outline" size="icon" className="shrink-0" aria-label="New season" onClick={startNew}>
              <Plus className="h-4 w-4" />
            </Button>
          </div>
          <p className="text-sm text-muted-foreground text-center">
            {formatDay(season.startsOn)} to {formatDay(season.endsOn)}
          </p>
          <SpendingSummary
            summary={summarizeSpending(entries, { start: season.startsOn, end: season.endsOn }, season.activities)}
          />
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" onClick={() => setEditing(season)} data-testid="button-edit-season">
              <Pencil className="h-4 w-4 mr-1" />
              Edit
            </Button>
            <Button variant="outline" className="flex-1" onClick={() => setEditing(copyToNextYear(season))} data-testid="button-copy-season">
              <Copy className="h-4 w-4 mr-1" />
              Copy to next year
            </Button>
          </div>
        </>
      ) : (
        <div className="text-center space-y-4 py-8">
          <p className="text-muted-foreground">Name a stretch of dates, like winter golf, to see what it cost in total.</p>
          <Button onClick={startNew} data-testid="button-new-season">
            <Plus className="h-4 w-4 mr-1" />
            New season
          </Button>
        </div>
      )}

      {editing && (
        <SeasonModal
          season={editing}
          seasons={seasons}
          activities={activities}
          onClose={() => setEditing(undefined)}
          onSaved={(id) => {
            setSelectedId(id);
            setEditing(undefined);
          }}
        />
      )}
    </>
  );
}
