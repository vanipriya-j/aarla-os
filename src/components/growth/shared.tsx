import Link from "next/link";
import type { ReactNode } from "react";
import { Check, Field, formGrid, GrowthForm } from "./forms";
import { growthTimezone, localInput, type FollowUp, type Meeting, type Opportunity, type Prospect, type Stage } from "@/lib/growth/model";

export const linkClass = "font-medium text-aarla-red hover:underline";
export const moneyLabel = (value:string|number|null) => value === null ? "—" : new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2}).format(Number(value));
export const timeLabel = (date:Date|null) => date ? new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:growthTimezone}).format(date) : "—";

export function Heading({title,description}:{title:string;description?:string}) {
  return <header><h1 className="font-display text-3xl text-deep-navy md:text-4xl">{title}</h1>
    {description && <p className="mt-2 text-sm text-charcoal/70">{description}</p>}</header>;
}

export function Panel({title,children}:{title:string;children:ReactNode}) {
  return <section className="card-surface min-w-0 space-y-3 p-4 md:p-5"><h2 className="font-display text-xl text-deep-navy">{title}</h2>{children}</section>;
}

export function Disclosure({title,children}:{title:string;children:ReactNode}) {
  return <details className="card-surface min-w-0 p-4"><summary className="cursor-pointer font-medium text-deep-navy">{title}</summary>
    <div className="mt-4">{children}</div></details>;
}

export function ProspectLink({prospect}:{prospect:Pick<Prospect,"id"|"company">}) {
  return <Link prefetch={false} href={`/growth/prospects/${prospect.id}`} className={linkClass}>{prospect.company}</Link>;
}

export const stageOptions = (stages:Stage[]) => stages.map(stage=>({value:stage.code,label:stage.name}));

export function NextFields({action,due,required=false}:{action?:string|null;due?:Date|null;required?:boolean}) {
  return <>
    <Field name="next_action" label="Next action" value={action} required={required} />
    <Field name="next_due" label="Next-action date and time (IST)" type="datetime-local" value={localInput(due)} required={required} />
  </>;
}

export function StageForm({prospect,stages}:{prospect:Prospect;stages:Stage[]}) {
  return <GrowthForm command="stage" id={prospect.id} submit="Update stage">
    <div className={formGrid}>
      <Field name="stage" label="Stage" options={stageOptions(stages)} value={prospect.stage} required />
      <Field name="reason" label="Lost or nurture reason" value={prospect.lost_reason||prospect.nurture_reason} />
      <Field name="nurture_date" label="Nurture review date" type="date" value={prospect.nurture_date} />
    </div>
    {prospect.kind !== "active" && <div className={formGrid}><NextFields /></div>}
  </GrowthForm>;
}

export function FollowUpEditor({record}:{record:FollowUp}) {
  return <Disclosure title="Complete, reschedule or skip">
    <GrowthForm command="followUp" id={record.prospect_id} submit="Save follow-up">
      <input type="hidden" name="record_id" value={record.id} />
      <div className={formGrid}>
        <Field name="operation" label="Action" options={[{value:"completed",label:"Complete"},{value:"rescheduled",label:"Reschedule"},{value:"skipped",label:"Skip"}]} required />
        <Field name="note" label="Completion, reschedule or skip note" required />
        <Field name="reschedule" label="New due time if rescheduling (IST)" type="datetime-local" />
        <p className="self-end text-sm text-charcoal/70">Schedule a replacement when closing the last pending action.</p>
        <NextFields />
      </div>
    </GrowthForm>
  </Disclosure>;
}

export function MeetingEditor({id,meeting}:{id:string;meeting?:Meeting}) {
  return <GrowthForm command="meeting" id={id} submit="Save meeting">
    {meeting && <input type="hidden" name="record_id" value={meeting.id} />}
    <div className={formGrid}>
      <Field name="scheduled_at" label="Meeting date and time (IST)" type="datetime-local" value={localInput(meeting?.scheduled_at)} required />
      <Field name="type" label="Meeting type" value={meeting?.type} required />
      <Field name="attendees" label="Attendees" value={meeting?.attendees} />
      <Field name="notes" label="Meeting notes" type="textarea" value={meeting?.notes} />
      <Field name="requirement" label="Requirement discovered" type="textarea" value={meeting?.requirement} />
      <Field name="budget" label="Budget information" value={meeting?.budget} />
      <Field name="timeline" label="Timeline" value={meeting?.timeline} />
      <Field name="referrals" label="Referrals and introductions" value={meeting?.referrals} />
      <NextFields />
      <Check name="completed" label="Mark meeting complete" />
    </div>
  </GrowthForm>;
}

export function OpportunityEditor({id,record,stages}:{id:string;record?:Opportunity;stages:Stage[]}) {
  return <GrowthForm command="opportunity" id={id} submit="Save opportunity">
    {record && <input type="hidden" name="record_id" value={record.id} />}
    <div className={formGrid}>
      <Field name="title" label="Opportunity title" value={record?.title} required />
      <Field name="stage" label="Opportunity stage" options={stageOptions(stages)} value={record?.stage ?? "qualified"} required />
      <Field name="requirement" label="Requirement" type="textarea" value={record?.requirement} />
      <Field name="estimated_value" label="Estimated value (INR)" type="number" value={record?.estimated_value} />
      <Field name="expected_close" label="Expected close" type="date" value={record?.expected_close} />
      <Field name="proposal_ref" label="Proposal reference" value={record?.proposal_ref} />
      <Field name="reason" label="Win or loss reason" value={record?.result_reason} />
      <Field name="actual_value" label="Actual value when won (INR)" type="number" value={record?.actual_value} />
    </div>
  </GrowthForm>;
}
