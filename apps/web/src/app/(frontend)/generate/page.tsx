import { redirect } from "next/navigation";
import { flags } from "@/lib/flags";
import GeneratePageClient from "./GeneratePageClient";

export default function GeneratePage() {
  if (!flags.worldGen) redirect("/worlds");
  return <GeneratePageClient />;
}
