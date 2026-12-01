import { growthActor } from "@/lib/growth/auth";
import { csvFields, csvText } from "@/lib/growth/csv";
import { listProspects } from "@/lib/growth/repository";
import { localInput } from "@/lib/growth/model";
import { filterProspects } from "@/lib/growth/filters";

export async function GET(request:Request) {
  const actor=await growthActor().catch(()=>null);
  if (!actor||actor.role==="mentor") return new Response("Access denied",{status:403});
  const params=new URL(request.url).searchParams;
  const template=params.get("template")==="1";
  const rows=template ? [[...csvFields],csvFields.map(field=>({
    company:"Example Company",contact:"Example Contact",website:"example.com",email:"contact@example.com",city:"Chennai",
  } as Record<string,string>)[field]??"")] : [
    ["company","contact","website","email","phone","city","icp","owner","stage","source","priority","next_action","next_due_ist","potential_value_inr"],
    ...filterProspects(await listProspects(actor,params.get("archived")==="1"),Object.fromEntries(params)).map(p=>
      [p.company,p.contact,p.website,p.email,p.phone,p.city,p.icp,p.owner,p.stage_name,p.source,p.priority,p.next_action,localInput(p.next_due),p.potential_value]),
  ];
  return new Response(csvText(rows),{headers:{
    "Content-Type":"text/csv; charset=utf-8",
    "Content-Disposition":`attachment; filename="growth-${template?"example":"prospects"}.csv"`,
    "Cache-Control":"private, no-store",
  }});
}
