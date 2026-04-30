import { redirect } from "next/navigation";
import { flags } from "@/lib/flags";
import WorldClient from "./WorldClient";

export default function WorldPage() {
  if (!flags.dev) redirect("/play");
  return <WorldClient />;
}
