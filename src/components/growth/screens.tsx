import Link from "next/link";
import { DataTable } from "@/components/ui/DataTable";
import { SummaryCard } from "@/components/ui/SummaryCard";
import { Check, Field, formGrid, GrowthForm } from "./forms";
import { Disclosure, FollowUpEditor, Heading, linkClass, MeetingEditor, moneyLabel, Panel,
  ProspectLink, StageForm, timeLabel } from "./shared";
import { canEditProspect, localInput, type Actor, type Icp, type Prospect } from "@/lib/growth/model";
import type { growthConfig, growthRecords } from "@/lib/growth/repository";
import { growthMetrics, rate, weekStart } from "@/lib/growth/report";

type Records = Awaited<ReturnType<typeof growthRecords>>;
type Config = Awaited<ReturnType<typeof growthConfig>>;
const days = (date:Date) => Math.max(0,Math.floor((Date.now()-+date)/86_400_000));
const recent = (date:Date) => days(date)<7;

function Cards({items}:{items:[string,string|number][]}) {
  return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
    {items.map(([name,value])=><SummaryCard key={name} label={name} value={String(value)} />)}
  </div>;
}

function Performance({prospects,records,by}:{prospects:Prospect[];records:Records;by:"icp"|"owner"}) {
  const groups=[...new Set(prospects.map(p=>p[by]))].sort().map(label=>{
    const rows=prospects.filter(p=>p[by]===label);
    return {label,count:rows.length,metrics:growthMetrics(rows,records)};
  });
  return <DataTable rows={groups} rowKey={row=>row.label} emptyMessage="No prospect data yet." columns={[
    {key:"name",header:by==="icp"?"ICP":"Owner",render:row=>row.label},
    {key:"count",header:"Prospects",render:row=>row.count},
    {key:"contacted",header:"First contacts",render:row=>row.metrics.firstContacts},
    {key:"reply",header:"Reply rate",render:row=>rate(row.metrics.contactedReplies,row.metrics.firstContacts)},
    {key:"meeting",header:"Meeting rate",render:row=>rate(row.metrics.meetingProspects,row.count)},
    {key:"proposals",header:"Open proposals",render:row=>moneyLabel(row.metrics.proposalValue)},
    {key:"wins",header:"Wins",render:row=>row.metrics.won},
    {key:"value",header:"Won value",render:row=>moneyLabel(row.metrics.wonValue)},
  ]} />;
}

export function Overview({prospects,records,report=false}:{prospects:Prospect[];records:Records;report?:boolean}) {
  const m=growthMetrics(prospects,records);
  const weekly=new Map<string,number>();
  const reasons=new Map<string,number>();
  for (const p of prospects) {
    const week=weekStart(p.created_at);
    weekly.set(week,(weekly.get(week)??0)+1);
    if (p.lost_reason) reasons.set(p.lost_reason,(reasons.get(p.lost_reason)??0)+1);
  }
  for (const o of records.opportunities) {
    if (o.kind==="lost"&&o.result_reason) reasons.set(o.result_reason,(reasons.get(o.result_reason)??0)+1);
  }
  return <>
    <Heading title={report?"Growth reports":"Growth overview"} description={report
      ? "Measure outreach and pipeline outcomes across the prospects you can access."
      : "Track market discovery, follow-ups and opportunities."} />
    {report ? <Cards items={[
      ["Outreach completed",m.outreach],["Follow-up completion rate",rate(m.completed,m.eligible)],
      ["Reply rate",rate(m.contactedReplies,m.firstContacts)],["Meeting rate",rate(m.meetingProspects,prospects.length)],
      ["Qualification rate",rate(m.qualifiedProspects,prospects.length)],["Proposal rate",rate(m.proposalProspects,prospects.length)],
      ["Win rate",rate(m.won,m.won+m.lost)],["Open pipeline value",moneyLabel(m.pipelineValue)],["Won value",moneyLabel(m.wonValue)],
    ]} /> : <Cards items={[
      ["Active prospects",m.active],["Added this week",m.addedThisWeek],["First contacts completed",m.firstContacts],
      ["Follow-ups completed",m.completed],["Overdue follow-ups",m.overdue],["Prospects who replied",m.replies],
      ["Meetings booked",m.meetings],["Qualified opportunities",m.qualified],["Open proposal value",moneyLabel(m.proposalValue)],
      ["Won revenue",moneyLabel(m.wonValue)],
    ]} />}
    <Panel title="Performance by ICP"><Performance prospects={prospects} records={records} by="icp" /></Panel>
    <Panel title="Performance by Growth Associate"><Performance prospects={prospects} records={records} by="owner" /></Panel>
    {report&&<>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="Prospects added by week">
          <DataTable rows={[...weekly].sort(([a],[b])=>b.localeCompare(a))} rowKey={row=>row[0]} emptyMessage="No prospects added yet." columns={[
            {key:"week",header:"Week starting",render:row=>row[0]},{key:"count",header:"Prospects",render:row=>row[1]},
          ]} />
        </Panel>
        <Panel title="Lost reasons">
          <DataTable rows={[...reasons].sort((a,b)=>b[1]-a[1])} rowKey={row=>row[0]} emptyMessage="No loss reasons recorded." columns={[
            {key:"reason",header:"Reason",render:row=>row[0]},{key:"count",header:"Frequency",render:row=>row[1]},
          ]} />
        </Panel>
      </div>
      <Panel title="Stage ageing">
        <DataTable rows={prospects.filter(p=>p.kind==="active").sort((a,b)=>+a.stage_since-+b.stage_since)} rowKey={p=>p.id} emptyMessage="No active prospects." columns={[
          {key:"company",header:"Company",render:p=><ProspectLink prospect={p} />},
          {key:"stage",header:"Stage",render:p=>p.stage_name},
          {key:"days",header:"Days in stage",render:p=>days(p.stage_since)},
        ]} />
      </Panel>
      <p className="text-sm text-charcoal/70">Reply rate uses contacted prospects. Meeting, qualification and proposal rates use all current prospects. Win rate uses won and lost opportunities. Follow-up completion uses due or closed follow-ups.</p>
    </>}
  </>;
}

export function Today({actor,prospects,records}:{actor:Actor;prospects:Prospect[];records:Records}) {
  const now=new Date();
  const day=localInput(now).slice(0,10);
  const byId=new Map(prospects.map(p=>[p.id,p]));
  const pending=records.followUps.filter(f=>f.status==="pending");
  const latest=new Map<string,string>();
  for (const activity of records.activities) {
    if ((activity.event==="outreach"||activity.event==="reply")&&!latest.has(activity.prospect_id)) latest.set(activity.prospect_id,activity.event);
  }
  const openMeetings=records.meetings.filter(m=>!m.completed_at);
  const followGroups=[
    {label:"Overdue follow-ups",items:pending.filter(f=>+f.due_at<+now)},
    {label:"Due today",items:pending.filter(f=>+f.due_at>=+now&&localInput(f.due_at).startsWith(day))},
  ];
  const prospectGroups=[
    {label:"Newly assigned prospects · last 7 days",items:prospects.filter(p=>p.kind==="active"&&recent(p.assigned_at))},
    {label:"Replies awaiting action",items:prospects.filter(p=>p.kind==="active"&&latest.get(p.id)==="reply")},
    {label:"Prospects without a next action",items:prospects.filter(p=>p.kind==="active"&&!p.next_action)},
  ];
  return <>
    <Heading title="Today" description="Follow-up dates and meeting times are shown in IST." />
    <div className="grid items-start gap-4 lg:grid-cols-2">
      {followGroups.map(group=><Panel key={group.label} title={group.label}>
        {!group.items.length&&<p className="text-sm">No follow-ups in this queue.</p>}
        {group.items.map(f=>{
          const p=byId.get(f.prospect_id);
          return p&&<div key={f.id} className="space-y-2 border-t border-border pt-3 text-sm">
            <ProspectLink prospect={p} />
            <p>{f.action} · {timeLabel(f.due_at)} · {f.owner}</p>
            {canEditProspect(actor,p)&&<FollowUpEditor record={f} />}
          </div>;
        })}
      </Panel>)}
      {prospectGroups.map(group=><Panel key={group.label} title={group.label}>
        {!group.items.length&&<p className="text-sm">No prospects in this queue.</p>}
        {group.items.map(p=><div key={p.id} className="border-t border-border pt-2 text-sm"><ProspectLink prospect={p} /><p>{p.stage_name} · {p.owner}</p></div>)}
      </Panel>)}
      <Panel title="Upcoming meetings">
        {!openMeetings.length&&<p className="text-sm">No scheduled meetings.</p>}
        {openMeetings.map(m=>{
          const p=byId.get(m.prospect_id);
          return p&&<p key={m.id} className="text-sm"><ProspectLink prospect={p} /> · {m.type} · {timeLabel(m.scheduled_at)}</p>;
        })}
      </Panel>
      <Panel title="Recently completed follow-ups">
        {records.followUps.filter(f=>f.status==="completed"&&f.completed_at&&recent(f.completed_at)).sort((a,b)=>+b.completed_at!-+a.completed_at!)
          .slice(0,10).map(f=>{
            const p=byId.get(f.prospect_id);
            return p&&<p key={f.id} className="text-sm"><ProspectLink prospect={p} /> · {f.action} · {timeLabel(f.completed_at)}</p>;
          })}
        {!records.followUps.some(f=>f.status==="completed"&&f.completed_at&&recent(f.completed_at))&&<p className="text-sm">No follow-ups completed in the last seven days.</p>}
      </Panel>
    </div>
  </>;
}

function IcpForm({icp}:{icp?:Icp}) {
  return <GrowthForm command="icp" id={icp?.id} submit={icp?"Save ICP":"Create ICP"}>
    <div className={formGrid}>
      <Field name="name" label="ICP name" value={icp?.name} required />
      <Check name="active" label="Active" checked={icp?.active ?? true} />
      <Field name="description" label="Description" value={icp?.description} type="textarea" />
      <Field name="qualification_notes" label="Qualification notes" value={icp?.qualification_notes} type="textarea" />
    </div>
  </GrowthForm>;
}

export function Icps({actor,config,prospects,records}:{actor:Actor;config:Config;prospects:Prospect[];records:Records}) {
  return <>
    <Heading title="Ideal customer profiles" description="Define qualification criteria and track sales outcomes by ICP." />
    {actor.role==="admin"&&<Disclosure title="Add ICP"><IcpForm /></Disclosure>}
    {!config.icps.length&&<p className="card-surface p-5 text-sm">No ICPs configured.</p>}
    <div className="grid items-start gap-4 lg:grid-cols-2">
      {config.icps.map(icp=>{
        const rows=prospects.filter(p=>p.icp_id===icp.id);
        const m=growthMetrics(rows,records);
        return <Panel key={icp.id} title={icp.name}>
          <p className="text-sm">{icp.active?"Active":"Inactive"} · {rows.length} prospects</p>
          {icp.description&&<p className="whitespace-pre-wrap break-words text-sm">{icp.description}</p>}
          {icp.qualification_notes&&<p className="whitespace-pre-wrap break-words text-sm">Qualification · {icp.qualification_notes}</p>}
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <div><dt>Reply rate</dt><dd>{rate(m.contactedReplies,m.firstContacts)}</dd></div>
            <div><dt>Meeting rate</dt><dd>{rate(m.meetingProspects,rows.length)}</dd></div>
            <div><dt>Open proposals</dt><dd>{moneyLabel(m.proposalValue)}</dd></div>
            <div><dt>Wins</dt><dd>{m.won}</dd></div>
          </dl>
          {actor.role==="admin"&&<Disclosure title="Edit ICP"><IcpForm icp={icp} /></Disclosure>}
        </Panel>;
      })}
    </div>
  </>;
}

export function Pipeline({actor,config,prospects}:{actor:Actor;config:Config;prospects:Prospect[]}) {
  return <>
    <Heading title="Pipeline" description="Review stage ageing and move prospects as work progresses." />
    {config.stages.map(stage=>{
      const group=prospects.filter(p=>p.stage===stage.code);
      return <Panel key={stage.code} title={`${stage.name} · ${group.length}`}>
        {!group.length&&<p className="text-sm">No prospects in this stage.</p>}
        <div className="grid gap-3 lg:grid-cols-2">
          {group.map(p=><div key={p.id} className="space-y-2 rounded-lg border border-border bg-pale-cream p-3 text-sm">
            <p><ProspectLink prospect={p} /> · {p.contact}</p>
            <p>{p.owner} · {p.icp} · {moneyLabel(p.potential_value)} · {days(p.stage_since)} days in stage</p>
            <p>{p.next_action??"—"}{p.next_due&&` · ${timeLabel(p.next_due)}`}</p>
            {canEditProspect(actor,p)&&<Disclosure title="Change stage"><StageForm prospect={p} stages={config.stages} /></Disclosure>}
          </div>)}
        </div>
      </Panel>;
    })}
  </>;
}

export function Meetings({actor,prospects,records}:{actor:Actor;prospects:Prospect[];records:Records}) {
  const byId=new Map(prospects.map(p=>[p.id,p]));
  return <>
    <Heading title="Meetings" description="Schedule conversations, capture requirements and agree on next steps." />
    {actor.role!=="mentor"&&<p className="text-sm">To schedule a meeting, open a <Link prefetch={false} href="/growth/prospects" className={linkClass}>prospect workspace</Link>.</p>}
    {[false,true].map(completed=>{
      const items=records.meetings.filter(m=>Boolean(m.completed_at)===completed);
      return <Panel title={completed?"Completed meetings":"Upcoming and outstanding meetings"} key={String(completed)}>
        {!items.length&&<p className="text-sm">No meetings in this list.</p>}
        {items.map(m=>{
          const p=byId.get(m.prospect_id);
          return p&&<div className="space-y-2 border-t border-border pt-3 text-sm" key={m.id}>
            <p><ProspectLink prospect={p} /> · {m.type} · {timeLabel(m.scheduled_at)} IST</p>
            {m.notes&&<p className="whitespace-pre-wrap break-words">{m.notes}</p>}
            {m.next_step&&<p>Next step · {m.next_step} · {timeLabel(m.next_step_date)}</p>}
            {!completed&&canEditProspect(actor,p)&&<Disclosure title="Update or complete meeting"><MeetingEditor id={p.id} meeting={m} /></Disclosure>}
          </div>;
        })}
      </Panel>;
    })}
  </>;
}

export function GrowthSettings({config,owners}:{config:Config;owners:string[]}) {
  const {settings,stages}=config;
  return <>
    <Heading title="Growth settings" description="Set stage names and ordering, assignment defaults and follow-up timing." />
    <Panel title="Options and assignment">
      <GrowthForm command="settings">
        <p className="text-sm">Enter one option per line. Use Activity type=hours for follow-up rules.</p>
        <div className={formGrid}>
          <Field name="activity_types" label="Activity types" type="textarea" value={settings.activity_types.join("\n")} required />
          <Field name="priorities" label="Priorities" type="textarea" value={settings.priorities.join("\n")} required />
          <Field name="sources" label="Lead sources" type="textarea" value={settings.sources.join("\n")} required />
          <Field name="rules" label="Follow-up rules (hours after activity)" type="textarea" value={Object.entries(settings.follow_up_rules).map(([type,hours])=>`${type}=${hours}`).join("\n")} />
          <Field name="owner" label="Default owner for admin-created prospects (blank assigns to creator)" options={owners} value={settings.default_owner} />
        </div>
      </GrowthForm>
    </Panel>
    <Panel title="Pipeline stages">
      <Disclosure title="Add stage">
        <GrowthForm command="configureStage" submit="Add stage"><div className={formGrid}>
          <Field name="name" label="Stage name" required /><Field name="position" label="Position" type="number" value={String(Math.max(0,...stages.map(s=>s.position))+1)} required />
        </div></GrowthForm>
      </Disclosure>
      <div className="grid gap-2 lg:grid-cols-2">
        {stages.map(s=><Disclosure key={s.code} title={`${s.position}. ${s.name}${s.kind==="active"?"":` · ${s.kind}`}`}>
          <GrowthForm command="configureStage" id={s.code}><div className={formGrid}>
            <Field name="name" label="Stage name" value={s.name} required />
            <Field name="position" label="Position" type="number" value={String(s.position)} required />
          </div></GrowthForm>
        </Disclosure>)}
      </div>
    </Panel>
  </>;
}
