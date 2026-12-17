import type { Metadata } from "next";
import { ImportView } from "@/components/ImportView";

export const metadata: Metadata = { title: "导入题库" };

export default function ImportPage() {
  return <ImportView />;
}
