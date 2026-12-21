import type { Loan } from "@/lib/plms/model";

/**
 * The reviewer's reason, shown on a returned loan.
 *
 * Its own file because both the loans table and the correction editor show it, and the editor
 * is reached from the dialogs in loan-return.tsx — importing it from there would put a cycle
 * between the two modules.
 */
export function ReturnNotice({ loan }: { loan: Loan }) {
  if (!loan.return_reason) return null;
  return (
    <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3">
      <p className="text-xs font-medium">Returned for correction</p>
      <p className="mt-1 whitespace-pre-wrap text-sm">{loan.return_reason}</p>
      <p className="mt-2 text-xs text-muted-foreground">
        {loan.returned_by_email ? `From ${loan.returned_by_email}` : "From the reviewer"}
        {loan.returned_at ? ` on ${loan.returned_at.slice(0, 10)}` : ""}
      </p>
    </div>
  );
}
