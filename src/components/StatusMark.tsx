import { STATUS_LABEL } from "@/lib/format";
import type { MasteryStatus } from "@/lib/types";

export function StatusMark({ status }: { status: MasteryStatus }) {
  return <span className={`badge badge-${status}`}>{STATUS_LABEL[status]}</span>;
}
