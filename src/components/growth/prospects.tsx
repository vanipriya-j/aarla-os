import Link from "next/link";
import { DataTable } from "@/components/ui/DataTable";
import { CsvImport, Field, formGrid, GrowthForm, buttonClass } from "./forms";
import { Disclosure, Heading, linkClass, moneyLabel, NextFields, ProspectLink, stageOptions, timeLabel } from "./shared";
import { csvFields } from "@/lib/growth/csv";
import { filterProspects, readFilter, type Search } from "@/lib/growth/filters";
import { type Actor, type Company, type Contact, type Icp, type Prospect, type Settings, type Stage } from "@/lib/growth/model";

export function ContactFields({contact}:{contact?:Contact}) {
  return <>
    <Field name="contact" label="Contact name" value={contact?.name} required />
    <Field name="email" label="Business email" type="email" value={contact?.email} />
    <Field name="phone" label="Phone or WhatsApp" type="tel" value={contact?.phone} />
    <Field name="designation" label="Designation" value={contact?.designation} />
    <Field name="department" label="Department or function" value={contact?.department} />
    <Field name="linkedin_url" label="LinkedIn URL" value={contact?.linkedin_url} />
    <Field name="preferred_channel" label="Preferred contact channel" value={contact?.preferred_channel} />
  </>;
}

export function CompanyFields({company}:{company?:Company}) {
  return <>
    <Field name="company" label="Company name" value={company?.name} required />
    <Field name="website" label="Company website" value={company?.website} />
    <Field name="industry" label="Industry" value={company?.industry} />
    <Field name="city" label="City" value={company?.city} />
    <Field name="state" label="State" value={company?.state} />
    <Field name="country" label="Country" value={company?.country} />
    <Field name="company_size" label="Company size" value={company?.company_size} />
    <Field name="source_url" label="Source URL" value={company?.source_url} />
    <Field name="research_notes" label="Research notes" type="textarea" value={company?.research_notes} />
  </>;
}

export function ProspectList({actor,owners,config,prospects,params}:{
  actor:Actor; owners:string[]; config:{stages:Stage[];icps:Icp[];settings:Settings};
  prospects:Prospect[]; params:Search;
}) {
  const {icps,stages,settings}=config;
  const archived=readFilter(params,"archived")==="1";
  const rows=filterProspects(prospects,params);
  const maxPage=Math.max(1,Math.ceil(rows.length/25));
  const page=Math.min(maxPage,Math.max(1,Number.parseInt(readFilter(params,"page"),10)||1));
  const editor=actor.role!=="mentor"&&!archived;
  const bulk=actor.role==="admin"&&!archived;
  const icpOptions=icps.map(i=>({value:i.id,label:i.name}));
  const activeIcps=icps.filter(i=>i.active).map(i=>({value:i.id,label:i.name}));
  const ownerOptions=[...new Set([...owners,...prospects.map(p=>p.owner)])];
  const options=(key:"source"|"city"|"priority",defaults:string[] = [])=>
    [...new Set([...defaults,...prospects.flatMap(p=>p[key] ? [p[key]] : [])])].sort();
  const query=new URLSearchParams(Object.entries(params).flatMap(([key,value])=>typeof value==="string"?[[key,value]]:[]));
  query.delete("page");
  const columns=[
    {key:"company",header:"Company",render:(p:Prospect)=><ProspectLink prospect={p} />},
    {key:"contact",header:"Primary contact",render:(p:Prospect)=>p.contact},
    {key:"icp",header:"ICP",render:(p:Prospect)=>p.icp},
    {key:"owner",header:"Owner",render:(p:Prospect)=>p.owner},
    {key:"stage",header:"Stage",render:(p:Prospect)=>p.stage_name},
    {key:"last",header:"Last interaction",render:(p:Prospect)=>timeLabel(p.last_interaction)},
    {key:"next",header:"Next action",render:(p:Prospect)=>p.next_action??"—"},
    {key:"due",header:"Next-action date (IST)",render:(p:Prospect)=>timeLabel(p.next_due)},
    {key:"value",header:"Potential value",render:(p:Prospect)=>moneyLabel(p.potential_value)},
    {key:"priority",header:"Priority",render:(p:Prospect)=>p.priority},
  ];
  const table=<DataTable rows={rows.slice((page-1)*25,page*25)} rowKey={p=>p.id} emptyMessage="No prospects match these filters." columns={bulk ? [
    {key:"selection",header:"Select",render:p=><input type="checkbox" aria-label={`Select ${p.company}`} name="selected" value={p.id} />},...columns,
  ]:columns} />;
  const assignment= <>
    <Field name="icp_id" label="ICP" options={activeIcps} required />
    {actor.role==="admin" && <Field name="owner" label="Owner" options={owners} value={settings.default_owner&&owners.includes(settings.default_owner)?settings.default_owner:actor.username} required />}
    <Field name="source" label="Lead source" options={settings.sources} value={settings.sources[0]} required />
    <Field name="priority" label="Priority" options={settings.priorities} value={settings.priorities[0]} required />
    <NextFields required />
  </>;
  return <>
    <Heading title="Prospects" description="Research companies, assign work and track each prospect’s next action." />
    {editor && (activeIcps.length ? <div className="grid items-start gap-3 lg:grid-cols-2">
      <Disclosure title="Add prospect">
        <GrowthForm command="create" submit="Create prospect" openProspect>
          <div className={formGrid}><CompanyFields /><ContactFields />{assignment}</div>
        </GrowthForm>
      </Disclosure>
      <Disclosure title="Import prospects from CSV">
        <p className="mb-3 text-sm"><Link prefetch={false} download className={linkClass} href="/growth/prospects/export?template=1">Download example CSV</Link></p>
        <p className="mb-3 text-sm text-charcoal/70">Map columns and preview up to 500 records before importing. Company and contact names are required. {csvFields.length} fields can be mapped.</p>
        <CsvImport>{assignment}</CsvImport>
      </Disclosure>
    </div> : <p className="card-surface p-4 text-sm">An active ICP is required before adding prospects. <Link prefetch={false} href="/growth/icps" className={linkClass}>View ICPs</Link></p>)}
    <form className="card-surface grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4" action="/growth/prospects">
      <Field name="q" label="Search prospects" value={readFilter(params,"q")} />
      <Field name="icp_id" label="ICP" options={icpOptions} value={readFilter(params,"icp_id")} />
      {actor.role!=="growth" && <Field name="owner" label="Owner" options={ownerOptions} value={readFilter(params,"owner")} />}
      <Field name="stage" label="Stage" options={stageOptions(stages)} value={readFilter(params,"stage")} />
      <Field name="source" label="Lead source" options={options("source",settings.sources)} value={readFilter(params,"source")} />
      <Field name="city" label="City" options={options("city")} value={readFilter(params,"city")} />
      <Field name="priority" label="Priority" options={options("priority",settings.priorities)} value={readFilter(params,"priority")} />
      <Field name="next" label="Next-action date (IST)" type="date" value={readFilter(params,"next")} />
      <Field name="sort" label="Sort by" options={[{value:"recent",label:"Recently added"},{value:"company",label:"Company name"},
        {value:"due",label:"Next action due"},{value:"value",label:"Potential value"}]} value={readFilter(params,"sort")||"recent"} />
      <Field name="archived" label="Record status" options={[{value:"0",label:"Current"},{value:"1",label:"Archived"}]} value={archived?"1":"0"} />
      <div className="flex items-end gap-3"><button className={buttonClass}>Apply filters</button><Link prefetch={false} className={linkClass} href="/growth/prospects">Clear</Link></div>
    </form>
    <div className="flex flex-wrap justify-between gap-2 text-sm">
      <p>{rows.length} prospect{rows.length===1?"":"s"} · Page {page} of {maxPage}</p>
      {actor.role!=="mentor" && <Link prefetch={false} download href={`/growth/prospects/export?${query}`} className={linkClass}>Export filtered CSV</Link>}
    </div>
    {bulk && rows.length>0 ? <GrowthForm command="">
      {table}
      <div className="card-surface grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field name="owner" label="Assign selected to" options={owners} />
        <button className={`${buttonClass} self-end`} name="command" value="assign">Assign selected</button>
        <Field name="stage" label="Move selected to stage" options={stageOptions(stages.filter(s=>s.kind==="active"))} />
        <button className={`${buttonClass} self-end`} name="command" value="bulkStage">Move selected</button>
      </div>
    </GrowthForm>:table}
    <div className="flex gap-4 text-sm">
      {page>1&&<Link prefetch={false} className={linkClass} href={`/growth/prospects?${query}&page=${page-1}`}>Previous page</Link>}
      {page<maxPage&&<Link prefetch={false} className={linkClass} href={`/growth/prospects?${query}&page=${page+1}`}>Next page</Link>}
    </div>
  </>;
}
