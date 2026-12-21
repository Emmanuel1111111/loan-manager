import {
  CircleDollarSign,
  Building2,
  Check,
  DollarSign,
  FileText,
  Users,
  ShieldCheck,
} from "lucide-react";
import { STEP_LABELS, STEP_ORDER, type Step } from "./market-women-state";

// Shared by the new-application wizard and the returned-loan editor: both walk the same six
// sections, so the progress strip lives here rather than in whichever screen needed it first.

const STEP_ICONS: Record<Step, React.ReactNode> = {
  1: <CircleDollarSign size={16} />,
  2: <Building2 size={16} />,
  3: <DollarSign size={16} />,
  4: <Users size={16} />,
  5: <FileText size={16} />,
  6: <ShieldCheck size={16} />,
};

/** The progress strip. A step already passed shows a tick instead of its own icon. */
export function StepIndicator({ step }: { step: Step }) {
  return (
    <ol className="mb-6 flex flex-wrap gap-2">
      {STEP_ORDER.map((n) => (
        <li
          key={n}
          aria-current={n === step ? "step" : undefined}
          className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs ${
            n === step
              ? "border-primary bg-primary/10 font-medium text-primary"
              : n < step
                ? "border-transparent bg-muted text-muted-foreground"
                : "border-dashed text-muted-foreground"
          }`}
        >
          {n < step ? <Check size={14} /> : STEP_ICONS[n]}
          <span className="hidden sm:inline">{STEP_LABELS[n]}</span>
        </li>
      ))}
    </ol>
  );
}
