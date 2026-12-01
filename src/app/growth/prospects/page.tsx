import { ProspectList } from "@/components/growth/prospects";
import { readFilter, type Search } from "@/lib/growth/filters";
import { growthActor, growthOwners } from "@/lib/growth/auth";
import { growthConfig, listProspects } from "@/lib/growth/repository";

export default async function Page({searchParams}:{searchParams:Promise<Search>}) {
  const [actor,params]=await Promise.all([growthActor(),searchParams]);
  const [config,prospects]=await Promise.all([growthConfig(),listProspects(actor,readFilter(params,"archived")==="1")]);
  return <ProspectList actor={actor} owners={growthOwners(actor)} config={config} prospects={prospects} params={params} />;
}
