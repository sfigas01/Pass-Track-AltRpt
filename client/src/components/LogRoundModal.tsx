import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { refusalMessage } from "@/lib/errors";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { ClassPass } from "@shared/schema";
import { newRound, RoundFields, roundToSave } from "./RoundFields";

export function LogRoundModal({ pass, onClose }: { pass: ClassPass; onClose: () => void }) {
  const [values, setValues] = useState(() => newRound(pass));
  const save = useMutation({
    mutationFn: () => apiRequest("POST", `/api/class-passes/${pass.id}/rounds`, roundToSave(values)),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["/api/class-passes"] });
      onClose();
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    save.mutate();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto" data-testid="modal-log-round">
        <DialogHeader>
          <DialogTitle>Log Round</DialogTitle>
          <DialogDescription>{pass.studioName}</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <RoundFields pass={pass} values={values} onChange={setValues} />
          {save.isError && (
            <p role="alert" className="text-sm text-destructive">
              {refusalMessage(save.error, "That didn't save. Check the details and try again.")}
            </p>
          )}
          <div className="flex gap-2 pt-2">
            <Button type="button" variant="outline" className="flex-1" onClick={onClose}>Cancel</Button>
            <Button type="submit" className="flex-1" disabled={!values.course || save.isPending} data-testid="button-save-round">Log Round</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
