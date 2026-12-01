import { notFound } from "next/navigation";
import { ProspectDetail } from "@/components/growth/detail";
import { growthActor, growthOwners } from "@/lib/growth/auth";
import { getProspect, growthConfig } from "@/lib/growth/repository";

export default async function Page({params}:{params:Promise<{id:string}>}) {
  const actor=await growthActor();
  const {id}=await params;
  const [data,config]=await Promise.all([getProspect(actor,id),growthConfig()]);
  if (!data) notFound();
  return <ProspectDetail data={data} actor={actor} owners={growthOwners(actor)} config={config} />;
}
