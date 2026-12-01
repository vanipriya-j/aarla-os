import { notFound } from "next/navigation";
import { GrowthSettings, Icps, Meetings, Overview, Pipeline, Today } from "@/components/growth/screens";
import { growthActor, growthOwners } from "@/lib/growth/auth";
import { growthConfig, growthRecords, listProspects } from "@/lib/growth/repository";

export default async function Page({params}:{
  params:Promise<{section:string}>;
}) {
  const [{section},actor]=await Promise.all([params,growthActor()]);
  if (section==="settings") {
    if (actor.role!=="admin") notFound();
    return <GrowthSettings config={await growthConfig()} owners={growthOwners(actor)} />;
  }
  if (!["today","icps","pipeline","meetings","reports"].includes(section)||
      (section==="today"&&actor.role==="mentor")) notFound();
  const prospects=await listProspects(actor);
  if (section==="pipeline") return <Pipeline actor={actor} config={await growthConfig()} prospects={prospects} />;
  const records=await growthRecords(actor);
  if (section==="today") return <Today actor={actor} prospects={prospects} records={records} />;
  if (section==="meetings") return <Meetings actor={actor} prospects={prospects} records={records} />;
  if (section==="icps") return <Icps actor={actor} config={await growthConfig()} prospects={prospects} records={records} />;
  return <Overview report prospects={prospects} records={records} />;
}
