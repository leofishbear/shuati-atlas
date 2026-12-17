import type { Metadata } from "next";
import { DiagnosticsView } from "@/components/DiagnosticsView";

export const metadata: Metadata = { title: "薄弱诊断" };

export default function DiagnosticsPage() {
  return <DiagnosticsView />;
}
