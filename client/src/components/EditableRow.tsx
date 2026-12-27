import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { refusalMessage } from "@/lib/errors";
import { apiRequest, queryClient } from "@/lib/queryClient";

interface EditableRowProps {
  title: string;
  detail: string;
  amount: string;
  notes?: string | null;
  url: string;
  deleteUrl?: string; // left out where the row can only be corrected
  noun?: string;
  correction: () => unknown; // what to save, read when Save is tapped
  onOpen: () => void;        // put the saved values in the fields
  children: React.ReactNode; // the fields
}

// A dated amount in a pass's history that opens into a form.
export function EditableRow({ title, detail, amount, notes, url, deleteUrl, noun = "session", correction, onOpen, children }: EditableRowProps) {
  const [editing, setEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const change = useMutation({
    mutationFn: (method: "PUT" | "DELETE") => (method === "PUT" ? apiRequest("PUT", url, correction()) : apiRequest("DELETE", deleteUrl!)),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["/api/class-passes"] });
      setEditing(false);
    },
  });

  if (!editing) {
    const open = () => {
      onOpen();
      setConfirmingDelete(false);
      change.reset();
      setEditing(true);
    };
    return (
      <li className="py-2 flex items-center gap-3 text-sm">
        <div className="flex-1 min-w-0">
          <p className="font-medium">{title}</p>
          <p className="text-muted-foreground">{detail}</p>
          {notes && <p className="text-muted-foreground break-words">{notes}</p>}
        </div>
        <p className="font-medium">{amount}</p>
        <Button variant="ghost" size="icon" className="shrink-0" aria-label={`Edit ${title}, ${detail}`} onClick={open}>
          <Pencil className="h-4 w-4" />
        </Button>
      </li>
    );
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    change.mutate("PUT");
  };

  return (
    <li className="py-3">
      <form onSubmit={handleSubmit} className="space-y-3">
        {children}
        {change.isError && <p role="alert" className="text-sm text-destructive">{refusalMessage(change.error, "That didn't save. Check the details and try again.")}</p>}
        <div className="flex gap-2">
          <Button type="button" variant="outline" className="flex-1" onClick={() => setEditing(false)}>Cancel</Button>
          <Button type="submit" className="flex-1" disabled={change.isPending} data-testid="button-save-correction">Save</Button>
        </div>
        {deleteUrl && (
          <Button
            type="button"
            variant="ghost"
            className="w-full text-destructive"
            disabled={change.isPending}
            onClick={() => (confirmingDelete ? change.mutate("DELETE") : setConfirmingDelete(true))}
            data-testid="button-delete-session"
          >
            {confirmingDelete ? "Tap again to delete" : `Delete ${noun}`}
          </Button>
        )}
      </form>
    </li>
  );
}
