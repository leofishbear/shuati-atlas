import type { Metadata } from "next";
import { MistakeBook } from "@/components/MistakeBook";

export const metadata: Metadata = { title: "错题本" };

export default function MistakesPage() {
  return <MistakeBook />;
}
