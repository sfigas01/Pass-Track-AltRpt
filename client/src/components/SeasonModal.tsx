import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { overlappingSeason } from "@shared/spending";
import type { Season, SeasonInput } from "@shared/schema";

interface SeasonModalProps {
  season: SeasonInput & { id?: string }; // an id means it is already saved
  seasons: Season[];
  activities: string[];
  onClose: () => void;
  onSaved: (id: string | undefined) => void;
}

export function SeasonModal({ season, seasons, activities, onClose, onSaved }: SeasonModalProps) {
  const [values, setValues] = useState<SeasonInput>({
    name: season.name,
    startsOn: season.startsOn,
    endsOn: season.endsOn,
    activities: season.activities,
  });
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const finish = async (id: string | undefined) => {
    await queryClient.invalidateQueries({ queryKey: ["/api/seasons"] });
    onSaved(id);
  };
  const save = useMutation({
    mutationFn: async (): Promise<Season> => {
      const res = season.id
        ? await apiRequest("PUT", `/api/seasons/${season.id}`, values)
        : await apiRequest("POST", "/api/seasons", values);
      return res.json();
    },
    onSuccess: (saved) => finish(saved.id),
  });
  const remove = useMutation({
    mutationFn: () => apiRequest("DELETE", `/api/seasons/${season.id}`),
    onSuccess: () => finish(undefined),
  });

  const complete = !!values.startsOn && !!values.endsOn;
  const overlap = complete && overlappingSeason(values, seasons.filter((other) => other.id !== season.id));
  const problem =
    complete && values.endsOn < values.startsOn ? "The last day is before the first day."
    : overlap ? `These dates overlap with ${overlap.name}, so its spending would count twice.`
    : save.isError || remove.isError ? "That didn't save. Check your connection and try again."
    : undefined;
  const blocked = values.activities.length === 0 || !!overlap || values.endsOn < values.startsOn;

  // A season can name an activity whose pass was deleted since.
  const choices = Array.from(new Set([...activities, ...season.activities])).sort();
  const toggle = (activity: string, checked: boolean) => setValues({
    ...values,
    activities: checked ? [...values.activities, activity] : values.activities.filter((name) => name !== activity),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    save.mutate();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto" data-testid="modal-season">
        <DialogHeader>
          <DialogTitle>{season.id ? "Edit Season" : "New Season"}</DialogTitle>
          <DialogDescription>Any dates work, including across New Year.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="seasonName">Name</Label>
            <Input
              id="seasonName"
              placeholder="Golf, winter 2026–27"
              maxLength={100}
              value={values.name}
              onChange={(e) => setValues({ ...values, name: e.target.value })}
              data-testid="input-season-name"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="seasonStart">First day</Label>
              <Input
                id="seasonStart"
                type="date"
                min="2000-01-01"
                max="2100-12-31"
                value={values.startsOn}
                onChange={(e) => setValues({ ...values, startsOn: e.target.value })}
                data-testid="input-season-start"
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="seasonEnd">Last day</Label>
              <Input
                id="seasonEnd"
                type="date"
                min="2000-01-01"
                max="2100-12-31"
                value={values.endsOn}
                onChange={(e) => setValues({ ...values, endsOn: e.target.value })}
                data-testid="input-season-end"
                required
              />
            </div>
          </div>
          <fieldset className="space-y-3">
            <legend className="text-sm font-medium mb-2">Activities</legend>
            {choices.length === 0 && <p className="text-sm text-muted-foreground">Add a pass first.</p>}
            {choices.map((activity) => (
              <Label key={activity} className="flex items-center gap-2 font-normal">
                <Checkbox
                  checked={values.activities.includes(activity)}
                  onCheckedChange={(checked) => toggle(activity, checked === true)}
                />
                {activity}
              </Label>
            ))}
          </fieldset>

          {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}

          <div className="flex gap-2 pt-2">
            <Button type="button" variant="outline" className="flex-1" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" className="flex-1" disabled={blocked || save.isPending} data-testid="button-save-season">
              Save
            </Button>
          </div>
          {season.id && (
            <Button
              type="button"
              variant="ghost"
              className="w-full text-destructive"
              disabled={remove.isPending}
              onClick={() => (confirmingDelete ? remove.mutate() : setConfirmingDelete(true))}
              data-testid="button-delete-season"
            >
              {confirmingDelete ? "Tap again to delete. Your passes and payments stay." : "Delete season"}
            </Button>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}
