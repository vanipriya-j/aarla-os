import { localInput, type Prospect } from "./model";

export type Search = Record<string,string|string[]|undefined>;
export const readFilter = (params:Search,key:string) => typeof params[key] === "string" ? params[key] : "";

export function filterProspects(prospects:Prospect[], params:Search) {
  const text = readFilter(params,"q").trim().toLowerCase();
  return prospects.filter(p=>
    (!text || [p.company,p.contact,p.email,p.phone,p.website,p.city].some(field=>field?.toLowerCase().includes(text))) &&
    ["icp_id","owner","stage","source","city","priority"].every(key=>
      !readFilter(params,key) || p[key as keyof Prospect]===readFilter(params,key)) &&
    (!readFilter(params,"next") || localInput(p.next_due).slice(0,10)===readFilter(params,"next"))
  ).sort((a,b)=>{
    switch(readFilter(params,"sort")) {
      case "company": return a.company.localeCompare(b.company);
      case "due": return (a.next_due?.getTime() ?? Infinity)-(b.next_due?.getTime() ?? Infinity);
      case "value": return Number(b.potential_value??0)-Number(a.potential_value??0);
      default: return +b.created_at - +a.created_at;
    }
  });
}
