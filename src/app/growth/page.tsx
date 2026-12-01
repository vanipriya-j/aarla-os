import { Overview } from "@/components/growth/screens";
import { growthActor } from "@/lib/growth/auth";
import { growthRecords, listProspects } from "@/lib/growth/repository";

export default async function Page() {
  const actor=await growthActor();
  const [prospects,records]=await Promise.all([listProspects(actor),growthRecords(actor)]);
  return <Overview prospects={prospects} records={records} />;
}
