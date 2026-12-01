import Link from "next/link";
import { Check, Field, formGrid, GrowthForm } from "./forms";
import { CompanyFields, ContactFields } from "./prospects";
import { Disclosure, FollowUpEditor, Heading, linkClass, MeetingEditor, moneyLabel, NextFields,
  OpportunityEditor, Panel, StageForm, timeLabel } from "./shared";
import { canEditProspect, type Actor } from "@/lib/growth/model";
import type { getProspect, growthConfig } from "@/lib/growth/repository";

export function ProspectDetail({actor,owners,config,data}:{
  actor:Actor;owners:string[];config:Awaited<ReturnType<typeof growthConfig>>;
  data:NonNullable<Awaited<ReturnType<typeof getProspect>>>;
}) {
  const {prospect:p,company,contacts,activities,followUps,meetings,opportunities}=data;
  const {stages,settings}=config;
  const primary=contacts.find(contact=>contact.id===p.contact_id);
  const edit=canEditProspect(actor,p);
  return <>
    <Link prefetch={false} className={linkClass} href="/growth/prospects">All prospects</Link>
    <Heading title={p.company} description={`${p.contact} · ${p.icp} · ${p.owner} · ${p.stage_name}${p.archived_at?" · Archived":""}`} />
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <div className="grid min-w-0 gap-4">
        <Panel title="Next action">
          <p>{p.next_action ?? (p.kind==="active" ? "No next action scheduled" : p.stage_name)}</p>
          {p.next_due && <p className="text-sm">{timeLabel(p.next_due)} IST</p>}
          {p.lost_reason && <p>Lost reason · {p.lost_reason}</p>}
          {p.nurture_reason && <p>Nurture · {p.nurture_reason} · Review {p.nurture_date}</p>}
          {edit && p.kind==="active" && <Disclosure title="Schedule follow-up">
            <GrowthForm command="schedule" id={p.id} submit="Schedule"><div className={formGrid}><NextFields required /></div></GrowthForm>
          </Disclosure>}
        </Panel>
        <Panel title="Prospect and stage">
          <p className="text-sm">{p.priority} priority · {p.source} · {moneyLabel(p.potential_value)}</p>
          {p.expected_close&&<p className="text-sm">Expected close · {p.expected_close}</p>}
          {p.requirement&&<p className="whitespace-pre-wrap break-words text-sm">{p.requirement}</p>}
          {edit&&<>
            <Disclosure title="Change stage"><StageForm prospect={p} stages={stages} /></Disclosure>
            <Disclosure title="Edit prospect details"><GrowthForm command="details" id={p.id}>
              <div className={formGrid}>
                <Field name="requirement" label="Requirement summary" type="textarea" value={p.requirement} />
                <Field name="potential_value" label="Potential value (INR)" type="number" value={p.potential_value} />
                <Field name="expected_close" label="Expected close" type="date" value={p.expected_close} />
                <Field name="priority" label="Priority" value={p.priority} options={[...new Set([...settings.priorities,p.priority])]} required />
              </div>
            </GrowthForm></Disclosure>
            {actor.role==="admin"&&<>
              <Disclosure title="Reassign prospect"><GrowthForm command="assign" id={p.id} submit="Reassign">
                <Field name="owner" label="New owner" options={owners} value={p.owner} required />
              </GrowthForm></Disclosure>
              <Disclosure title="Archive prospect"><GrowthForm command="archive" id={p.id} submit="Archive prospect">
                <p className="text-sm">Archiving closes pending follow-ups and keeps the prospect history.</p>
              </GrowthForm></Disclosure>
            </>}
          </>}
        </Panel>
        <Panel title="Company research and contacts">
          <p className="break-words text-sm">{[company.website,company.industry,company.city,company.state,company.country,company.company_size].filter(Boolean).join(" · ")||"Company research is empty."}</p>
          {company.source_url&&<p className="break-all text-sm">Source · {company.source_url}</p>}
          {company.research_notes&&<p className="whitespace-pre-wrap break-words text-sm">{company.research_notes}</p>}
          {contacts.map(contact=><div key={contact.id} className="space-y-1 border-t border-border pt-3 text-sm">
            <p className="font-medium">{contact.name}{contact.id===p.contact_id?" · Primary":""}</p>
            <p className="break-words">{[contact.designation,contact.department,contact.email,contact.phone,contact.preferred_channel,contact.verification].filter(Boolean).join(" · ")}</p>
            {contact.linkedin_url&&<p className="break-all">{contact.linkedin_url}</p>}
            {contact.do_not_contact ? <p className="text-aarla-red">Do not contact · {contact.suppression_reason}</p> : edit&&<Disclosure title={`Suppress ${contact.name}`}>
              <GrowthForm command="suppress" id={p.id} submit="Suppress contact">
                <input type="hidden" name="record_id" value={contact.id} />
                <Field name="reason" label="Suppression reason" options={["Opted out","Bounced","Invalid","Do not contact","Other"]} required />
              </GrowthForm>
            </Disclosure>}
          </div>)}
          {edit&&<>
            <Disclosure title="Edit company and primary contact"><GrowthForm command="research" id={p.id}><div className={formGrid}>
              <CompanyFields company={company} /><ContactFields contact={primary} />
              <Field name="verification" label="Email verification" options={["Unverified","Verified","Invalid"]} value={primary?.verification} required />
            </div></GrowthForm></Disclosure>
            <Disclosure title="Add related contact"><GrowthForm command="contact" id={p.id} submit="Add contact">
              <div className={formGrid}><ContactFields /></div>
            </GrowthForm></Disclosure>
          </>}
        </Panel>
        <Panel title="Opportunities and proposals">
          {!opportunities.length&&<p className="text-sm">No opportunities recorded.</p>}
          {opportunities.map(o=><div key={o.id} className="space-y-2 border-t border-border pt-3 text-sm">
            <p className="font-medium">{o.title} · {stages.find(s=>s.code===o.stage)?.name} · {moneyLabel(o.estimated_value)}</p>
            {[o.requirement,o.proposal_ref&&`Proposal · ${o.proposal_ref}`,o.expected_close&&`Expected close · ${o.expected_close}`,
              o.result_reason,o.actual_value&&`Actual value · ${moneyLabel(o.actual_value)}`].filter(Boolean).map((line,index)=><p className="break-words" key={index}>{line}</p>)}
            {edit&&<Disclosure title="Edit opportunity"><OpportunityEditor id={p.id} record={o} stages={stages} /></Disclosure>}
          </div>)}
          {edit&&<Disclosure title="Add opportunity"><OpportunityEditor id={p.id} stages={stages} /></Disclosure>}
        </Panel>
      </div>
      <div className="grid min-w-0 gap-4">
        <Panel title="Activity timeline">
          {edit&&<Disclosure title="Record activity"><GrowthForm command="activity" id={p.id} submit="Record activity">
            <div className={formGrid}>
              <Field name="type" label="Activity type" options={settings.activity_types} required />
              <Field name="event" label="Metric category" options={[{value:"outreach",label:"Outreach completed"},{value:"reply",label:"Reply received"}]} />
              <Field name="occurred_at" label="Activity date and time (IST, defaults to now)" type="datetime-local" />
              <Field name="external_ref" label="External reference or thread ID" />
              <Field name="summary" label="Activity summary" type="textarea" required />
              <Field name="outcome" label="Outcome" type="textarea" />
              {p.kind==="active"&&<><NextFields />{Object.keys(settings.follow_up_rules).length>0&&
                <Check name="use_rule" label="Apply the configured follow-up timing if fields are blank" />}</>}
            </div>
          </GrowthForm></Disclosure>}
          {!activities.length&&<p className="text-sm">No recorded activity.</p>}
          <ol className="divide-y divide-border">
            {activities.map(a=><li className="space-y-1 py-3 text-sm" key={a.id}>
              <p className="font-medium">{a.type} · {a.owner} · {timeLabel(a.occurred_at)}</p>
              <p className="whitespace-pre-wrap break-words">{a.summary}</p>
              {a.outcome&&<p className="break-words">{a.outcome}</p>}
              {a.external_ref&&<p className="break-all">Reference · {a.external_ref}</p>}
            </li>)}
          </ol>
        </Panel>
        <Panel title="Follow-ups">
          {!followUps.length&&<p className="text-sm">No follow-ups recorded.</p>}
          {followUps.map(f=><div key={f.id} className="space-y-2 border-t border-border pt-3 text-sm">
            <p className="font-medium">{f.action} · {f.status==="pending" && +f.due_at<+data.loadedAt ? "Overdue" : f.status}</p>
            <p>{timeLabel(f.due_at)} · {f.owner}</p>
            {f.completion_note&&<p className="break-words">{f.completion_note}</p>}
            {edit&&f.status==="pending"&&<FollowUpEditor record={f} />}
          </div>)}
        </Panel>
        <Panel title="Meeting notes">
          {edit&&<Disclosure title="Record a meeting"><MeetingEditor id={p.id} /></Disclosure>}
          {!meetings.length&&<p className="text-sm">No meetings recorded.</p>}
          {meetings.map(m=><div key={m.id} className="space-y-2 border-t border-border pt-3 text-sm">
            <p className="font-medium">{m.type} · {timeLabel(m.scheduled_at)} · {m.completed_at?"Completed":"Scheduled"}</p>
            {[m.attendees&&`Attendees · ${m.attendees}`,m.notes,m.requirement&&`Requirement · ${m.requirement}`,
              m.budget&&`Budget · ${m.budget}`,m.timeline&&`Timeline · ${m.timeline}`,m.referrals&&`Referrals · ${m.referrals}`,
              m.next_step&&`Next step · ${m.next_step} · ${timeLabel(m.next_step_date)}`]
              .filter(Boolean).map((line,index)=><p className="whitespace-pre-wrap break-words" key={index}>{line}</p>)}
            {edit&&!m.completed_at&&<Disclosure title="Update or complete meeting"><MeetingEditor id={p.id} meeting={m} /></Disclosure>}
          </div>)}
        </Panel>
      </div>
    </div>
  </>;
}
