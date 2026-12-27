import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import { PastDateInput, today } from "./PastDateInput";
import { TaxField } from "./TaxField";
import { dollars, toCents, toRate } from "@/lib/money";
import { DEFAULT_TAX_RATE, withTax } from "@shared/tax";
import { type ClassPass } from "@shared/schema";

const extendPassSchema = z.object({
  additionalClasses: z.coerce.number().min(1, "Must add at least 1 class").max(50, "Cannot add more than 50 classes"),
  additionalCost: z.coerce.number().min(0, "Cost cannot be negative"),
  taxRate: z.coerce.number().min(0).max(30),
  paidOn: z.string().min(1, "Pick the date you paid"),
});

type ExtendPassForm = z.infer<typeof extendPassSchema>;

interface ExtendPassModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (data: ExtendPassForm) => void;
  pass?: ClassPass;
}

export function ExtendPassModal({
  open,
  onOpenChange,
  onSubmit,
  pass,
}: ExtendPassModalProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);

  const form = useForm<ExtendPassForm>({
    resolver: zodResolver(extendPassSchema),
    defaultValues: {
      additionalClasses: 1,
      additionalCost: 0,
      taxRate: DEFAULT_TAX_RATE,
      paidOn: today(),
    },
  });

  // This dialog stays mounted, so "today" has to be refreshed each time it opens.
  useEffect(() => {
    if (open) form.reset({ additionalClasses: 1, additionalCost: 0, taxRate: pass?.taxRate || DEFAULT_TAX_RATE, paidOn: today() });
  }, [open, form, pass?.taxRate]);

  const handleSubmit = async (data: ExtendPassForm) => {
    setIsSubmitting(true);
    try {
      await onSubmit(data);
      onOpenChange(false);
    } catch (error) {
      console.error("Failed to extend pass:", error);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" data-testid="modal-extend-pass">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Plus className="w-5 h-5" />
            Extend Pass
          </DialogTitle>
          {pass && (
            <p className="text-sm text-muted-foreground">
              Adding classes to {pass.studioName}
            </p>
          )}
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="additionalClasses"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Additional Classes</FormLabel>
                  <FormControl>
                    <Input
                      type="number"
                      placeholder="Number of classes to add"
                      {...field}
                      data-testid="input-additional-classes"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="additionalCost"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Additional cost before tax ($)</FormLabel>
                  <FormControl>
                    <Input
                      type="number"
                      step="0.01"
                      placeholder="0.00"
                      {...field}
                      data-testid="input-additional-cost"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <TaxField
              rate={String(form.watch("taxRate"))}
              onChange={(taxRate) => form.setValue("taxRate", taxRate as unknown as number)} // read as a number on submit
              total={dollars(withTax(toCents(String(form.watch("additionalCost"))), toRate(String(form.watch("taxRate")))))}
            />

            <FormField
              control={form.control}
              name="paidOn"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Date Paid</FormLabel>
                  <FormControl>
                    <PastDateInput data-testid="input-paid-on" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {pass && (
              <div className="p-3 bg-muted/30 rounded-md text-sm space-y-1">
                <div className="flex justify-between">
                  <span>Current classes:</span>
                  <span className="font-medium">{pass.totalClasses}</span>
                </div>
                <div className="flex justify-between">
                  <span>Classes remaining:</span>
                  <span className="font-medium">{pass.remainingClasses}</span>
                </div>
                <div className="flex justify-between">
                  <span>Current cost:</span>
                  <span className="font-medium">${(pass.cost / 100).toFixed(2)}</span>
                </div>
              </div>
            )}

            <div className="flex gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                className="flex-1"
                onClick={() => onOpenChange(false)}
                data-testid="button-cancel-extend"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                className="flex-1"
                disabled={isSubmitting}
                data-testid="button-submit-extend"
              >
                {isSubmitting ? "Extending..." : "Extend Pass"}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}