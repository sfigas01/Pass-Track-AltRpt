import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { dollars, toCents } from "@/lib/money";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { RATE_SHEETS } from "@shared/rate-sheets";
import type { ClassPass, Course } from "@shared/schema";

type Draft = { name: string; rates: { name: string; price: string }[] }[];

const toDraft = (courses: Course[]): Draft => courses.map(({ name, rates }) => ({
  name,
  rates: rates.map((rate) => ({ name: rate.name, price: (rate.price / 100).toFixed(2) })),
}));

const replaceAt = <T,>(items: T[], index: number, item: T) => items.map((old, i) => (i === index ? item : old));
const removeAt = <T,>(items: T[], index: number) => items.filter((_, i) => i !== index);
const emptyRate = (name = "") => ({ name, price: "" });

export function CoursesEditor({ pass }: { pass: ClassPass }) {
  const [draft, setDraft] = useState<Draft>();
  const [freeRounds, setFreeRounds] = useState("0");
  const save = useMutation({
    mutationFn: (courses: Draft) => apiRequest("PUT", `/api/class-passes/${pass.id}/courses`, {
      freeRounds: Number(freeRounds),
      courses: courses.map(({ name, rates }) => ({ name, rates: rates.map((rate) => ({ name: rate.name, price: toCents(rate.price) })) })),
    }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["/api/class-passes"] });
      setDraft(undefined);
    },
  });

  if (!draft) {
    const open = () => {
      const courses = toDraft(pass.courses);
      setDraft(courses.length ? courses : [{ name: "", rates: [emptyRate("Regular"), emptyRate("Evening")] }]);
      setFreeRounds(String(pass.freeRounds));
      save.reset();
    };
    return (
      <section className="space-y-2" data-testid="section-courses">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold text-sm">Courses and rates</h3>
          <Button variant="outline" size="sm" onClick={open} data-testid="button-edit-courses">{pass.courses.length ? "Edit" : "Add"}</Button>
        </div>
        <ul className="divide-y text-sm">
          {pass.courses.map(({ name, rates }) => (
            <li key={name} className="py-2">
              <p className="font-medium">{name}</p>
              <p className="text-muted-foreground">{rates.map((rate) => `${rate.name} ${dollars(rate.price)}`).join(" · ")}</p>
            </li>
          ))}
        </ul>
      </section>
    );
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    save.mutate(draft);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4" data-testid="section-courses">
      <h3 className="font-semibold text-sm">Courses and rates, before tax</h3>
      {RATE_SHEETS.map((sheet) => (
        <Button
          key={sheet.name} type="button" variant="outline" className="w-full" data-testid="button-rate-sheet"
          onClick={() => {
            setDraft(toDraft(sheet.courses));
            setFreeRounds(String(sheet.freeRounds));
          }}
        >
          Fill in {sheet.name} rates
        </Button>
      ))}
      {draft.map((course, c) => {
        const change = (next: Partial<Draft[number]>) => setDraft(replaceAt(draft, c, { ...course, ...next }));
        return (
          <fieldset key={c} className="space-y-2 rounded-md border p-3">
            <div className="flex gap-2">
              <Input
                aria-label="Course name" placeholder="Course name" maxLength={100} required
                value={course.name} onChange={(e) => change({ name: e.target.value })} data-testid={`input-course-${c}`}
              />
              <Button type="button" variant="ghost" size="icon" className="shrink-0" aria-label={`Remove ${course.name || "course"}`} onClick={() => setDraft(removeAt(draft, c))}>
                <X className="h-4 w-4" />
              </Button>
            </div>
            {course.rates.map((rate, r) => {
              const changeRate = (next: Partial<typeof rate>) => change({ rates: replaceAt(course.rates, r, { ...rate, ...next }) });
              return (
                <div key={r} className="flex gap-2">
                  <Input
                    aria-label="Rate name" placeholder="Rate name" maxLength={100} required
                    value={rate.name} onChange={(e) => changeRate({ name: e.target.value })}
                  />
                  <Input
                    aria-label={`${rate.name} price`} placeholder="$" type="number" inputMode="decimal" min="0" max="10000" step="0.01" required className="w-28 shrink-0"
                    value={rate.price} onChange={(e) => changeRate({ price: e.target.value })} data-testid={`input-price-${c}-${r}`}
                  />
                  <Button type="button" variant="ghost" size="icon" className="shrink-0" aria-label={`Remove ${rate.name || "rate"}`} onClick={() => change({ rates: removeAt(course.rates, r) })}>
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              );
            })}
            <Button type="button" variant="ghost" size="sm" onClick={() => change({ rates: [...course.rates, emptyRate()] })}>
              <Plus className="h-4 w-4 mr-1" />
              Add a rate
            </Button>
          </fieldset>
        );
      })}
      <Button
        type="button" variant="outline" className="w-full" data-testid="button-add-course"
        // A new course starts with the same rate names as the one before it
        onClick={() => setDraft([...draft, { name: "", rates: (draft[draft.length - 1]?.rates ?? []).map(({ name }) => emptyRate(name)) }])}
      >
        <Plus className="h-4 w-4 mr-1" />
        Add a course
      </Button>
      <div className="space-y-2">
        <Label htmlFor="freeRounds">Free rounds included</Label>
        <Input id="freeRounds" type="number" min="0" max="99" step="1" required value={freeRounds} onChange={(e) => setFreeRounds(e.target.value)} />
      </div>
      {save.isError && <p role="alert" className="text-sm text-destructive">That didn't save. Check that every course and rate has its own name.</p>}
      <div className="flex gap-2">
        <Button type="button" variant="outline" className="flex-1" onClick={() => setDraft(undefined)}>Cancel</Button>
        <Button type="submit" className="flex-1" disabled={save.isPending} data-testid="button-save-courses">Save</Button>
      </div>
    </form>
  );
}
