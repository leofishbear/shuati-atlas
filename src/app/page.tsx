import type { Metadata } from "next";
import { HomeCatalog } from "@/components/HomeCatalog";

export const metadata: Metadata = { title: "题库目录" };

export default function HomePage() {
  return <HomeCatalog />;
}
