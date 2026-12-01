"use client";

import { useEffect, useId, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { importGrowth, saveGrowth } from "@/app/actions/growth-actions";
import { csvFields, parseCsv } from "@/lib/growth/csv";

export const inputClass = "w-full min-w-0 rounded-lg border border-border bg-white px-3 py-2 text-sm";
export const buttonClass = "rounded-lg bg-aarla-red px-4 py-2 text-sm font-medium text-white disabled:opacity-50";
export const formGrid = "grid gap-3 sm:grid-cols-2";

export function Field({name,label,type="text",value,options,required=false}: {
  name:string; label:string; type?:string; value?:string|null;
  options?: (string | {value:string;label:string})[]; required?:boolean;
}) {
  const id = useId();
  return <div className="grid min-w-0 content-start gap-1 text-sm text-deep-navy">
    <label htmlFor={id}>{label}</label>
    {options ? <select id={id} name={name} className={inputClass} defaultValue={value ?? ""} required={required}>
      <option value="">Choose…</option>
      {options.map(option => typeof option === "string"
        ? <option key={option}>{option}</option>
        : <option key={option.value} value={option.value}>{option.label}</option>)}
    </select> : type === "textarea"
      ? <textarea id={id} name={name} defaultValue={value ?? ""} className={inputClass} rows={3} required={required} />
      : <input id={id} name={name} type={type} defaultValue={value ?? ""} className={inputClass} required={required}
        step={type === "number" ? "0.01" : undefined} />}
  </div>;
}

export function Check({name,label,checked=false}:{name:string;label:string;checked?:boolean}) {
  return <label className="flex items-center gap-2 text-sm"><input type="checkbox" name={name} defaultChecked={checked} />{label}</label>;
}

const noticeKey = "aarla-growth-notice";

function refreshPage(message:string) {
  try {
    sessionStorage.setItem(noticeKey, JSON.stringify({url: location.href, message}));
  } catch { /* the updated page still renders when storage is unavailable */ }
  location.reload();
}

const subscribe = () => () => {};

function readNotice():string|null {
  try {
    const notice = JSON.parse(sessionStorage.getItem(noticeKey) ?? "null");
    return notice?.url === location.href && typeof notice.message === "string" ? notice.message : null;
  } catch {
    return null;
  }
}

export function GrowthNotice() {
  const message = useSyncExternalStore(subscribe, readNotice, () => null);
  useEffect(()=>{
    if (!message) return;
    try { sessionStorage.removeItem(noticeKey); } catch { /* storage may be disabled */ }
  },[message]);
  return message ? <p role="status" className="card-surface p-3 text-sm text-[#516341]">{message}</p> : null;
}

export function GrowthForm({command,id="",submit="Save",children,openProspect=false}:{
  command:string;id?:string;submit?:string;children:ReactNode;openProspect?:boolean;
}) {
  const [state, setState] = useState<{ok:boolean;message:string}|null>(null);
  const [pending, startTransition] = useTransition();
  return <form className="grid gap-3" onSubmit={event=>{
    event.preventDefault();
    const form = event.currentTarget;
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const values = new FormData(form,submitter);
    setState(null);
    startTransition(async ()=>{
      try {
        const result = await saveGrowth(command,id,values);
        setState(result);
        if (result.ok) {
          if (openProspect && "prospectId" in result) location.assign(`/growth/prospects/${result.prospectId}`);
          else refreshPage(result.message);
        }
      } catch {
        setState({ok:false,message:"Could not save. Try again."});
      }
    });
  }}>
    <fieldset disabled={pending} className="grid min-w-0 gap-3">
      {children}
      {!!command && <button type="submit" className={`${buttonClass} justify-self-start`} disabled={pending}>{pending ? "Saving…" : submit}</button>}
    </fieldset>
    {state && <p role={state.ok ? "status" : "alert"} className={state.ok ? "text-sm text-[#516341]" : "text-sm text-aarla-red"}>{state.message}</p>}
  </form>;
}

type ImportResult = {row:number;company:string;contact:string;error:string|null};
const fieldLabel = (item:string) => item.replaceAll("_"," ").replace(/^./, letter=>letter.toUpperCase());

export function CsvImport({children}:{children:ReactNode}) {
  const [csv,setCsv] = useState<ReturnType<typeof parseCsv>>();
  const [mapping,setMapping] = useState<Record<string,string>>({});
  const [message,setMessage] = useState("");
  const [preview,setPreview] = useState<ImportResult[]>();
  const [finished,setFinished] = useState(false);
  const [pending,setPending] = useState(false);
  const [confirmation,setConfirmation] = useState<{rows:Record<string,string>[];form:FormData}>();
  async function upload(file?:File) {
    setCsv(undefined);
    setPreview(undefined);
    setConfirmation(undefined);
    setFinished(false);
    setMessage("");
    if (!file) return;
    try {
      if (file.size > 400_000) throw new Error("Use a CSV smaller than 400 KB.");
      const parsed = parseCsv(await file.text());
      setCsv(parsed);
      setMapping(Object.fromEntries(csvFields.map(key => [
        key, String(parsed.headers.findIndex(header=>header.trim().toLowerCase().replaceAll(" ","_")===key)),
      ])));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not read CSV.");
    }
  }
  async function process(form:FormData, confirm:boolean) {
    if (!csv) return;
    setPending(true);
    setMessage("");
    try {
      const rows = csv.rows.map(row=>Object.fromEntries(csvFields.map(key=>[key,row[Number(mapping[key])] ?? ""])));
      const data = confirm ? confirmation : {rows,form};
      if (!data) return;
      const reviewed = confirm && preview ? preview : undefined;
      const submission = reviewed
        ? data.rows.filter((_,index)=>!reviewed[index].error)
        : data.rows;
      const result = await importGrowth(submission,data.form,confirm);
      if (!result.ok) return setMessage(result.message);
      let index = 0;
      setPreview(reviewed ? reviewed.map(row=>row.error ? row : {...result.results[index++],row:row.row}) : result.results);
      setConfirmation(confirm ? undefined : data);
      setFinished(confirm);
    } catch {
      setMessage("Could not process the CSV. Try again.");
    } finally {
      setPending(false);
    }
  }
  const valid = preview?.filter(row=>!row.error).length ?? 0;
  return <form className="grid gap-4" onChange={()=>{setPreview(undefined);setConfirmation(undefined);setFinished(false);}} onSubmit={event=>{
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    void process(new FormData(event.currentTarget),submitter?.value==="confirm");
  }}>
    <label className="grid gap-1 text-sm">Prospect CSV<input className={inputClass} type="file" accept=".csv,text/csv" onChange={event=>void upload(event.target.files?.[0])} /></label>
    {csv && <>
      <div className={formGrid}>
        {csvFields.map(key=><label className="grid gap-1 text-sm" key={key}>{fieldLabel(key)}
          <select className={inputClass} value={mapping[key]} onChange={event=>setMapping({...mapping,[key]:event.target.value})}>
            <option value="-1">Unmapped</option>
            {csv.headers.map((header,index)=><option key={index} value={index}>{index+1}. {header}</option>)}
          </select>
        </label>)}
        {children}
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={buttonClass} disabled={pending||finished}>Preview {csv.rows.length} rows</button>
        {confirmation && valid>0 && <button className={buttonClass} value="confirm" disabled={pending}>Confirm import of {valid} rows</button>}
      </div>
    </>}
    {message && <p role="alert" className="text-sm text-aarla-red">{message}</p>}
    {pending && <p role="status">Checking records…</p>}
    {preview && <div className="grid gap-2">
      <p role="status">{finished ? "Imported" : "Ready"} · {valid} · {finished ? "Skipped" : "Invalid or duplicate"} · {preview.length-valid}</p>
      {finished && <button type="button" className={`${buttonClass} justify-self-start`}
        onClick={()=>refreshPage(`Imported ${valid} prospect(s). Skipped ${preview.length-valid}.`)}>View refreshed prospect list</button>}
      <ul className="max-h-80 overflow-auto rounded-lg border border-border divide-y divide-border text-sm">
        {preview.map(row=><li key={row.row} className="px-3 py-2">Row {row.row} · {row.company || "Unnamed company"} · {row.contact || "Unnamed contact"} · {row.error || (finished ? "Imported" : "Ready")}</li>)}
      </ul>
    </div>}
  </form>;
}
