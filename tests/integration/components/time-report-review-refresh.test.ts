/** Actual TSX handlers, following the existing time-reports controller lane.
 * Only scheduling/effects and action transport are substituted. No DOM, server,
 * auth, network or persistence proof is implied by these controller assertions. */
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {runInNewContext} from "node:vm";
import ts from "typescript";
import {isValidElement, type ReactElement} from "react";
import * as jsxRuntime from "react/jsx-runtime";
import {describe, expect, test, vi} from "vitest";
import * as attemptState from "@/features/time-reports/action-state";
import * as reportDomain from "@/features/time-reports/domain";
import * as reportValidation from "@/features/time-reports/validation";
import * as formModule from "@/components/time-reports/TimeReportForm";
import * as personalModule from "@/components/time-reports/PersonalTimesheet";
import {TimeReportEntry} from "@/components/time-reports/TimeReportEntry";
import {TimeReportReview} from "@/components/time-reports/TimeReportReview";
import type {AnnotationInput, TimeReport, TimeReportMutationResult, TimeReportReadResult} from "@/features/time-reports/types";

type Node=ReactElement<Record<string,unknown>>;
function find(tree:unknown,predicate:(node:Node)=>boolean):Node {
  if(Array.isArray(tree)){for(const child of tree){try{return find(child,predicate);}catch{}}}
  else if(isValidElement(tree)){const node=tree as Node;if(predicate(node))return node;return find(node.props.children,predicate);}
  throw new Error("Actual controller node not found");
}
function text(tree:unknown):string {if(Array.isArray(tree))return tree.map(text).join("");if(isValidElement(tree))return text((tree.props as Record<string,unknown>).children);return typeof tree==="string"||typeof tree==="number"?String(tree):"";}
function fire(node:Node,event:string,value?:unknown):unknown {const handler=node.props[event];if(typeof handler!=="function")throw new Error(`Missing actual ${event} handler`);return handler(value);}
function deferred<T>(){let resolve!:(value:T)=>void;const promise=new Promise<T>(done=>{resolve=done;});return {promise,resolve};}

// Existing helpers are file-local to time-reports.test.ts; importing that test
// would redeclare unrelated suites. Keep this local runner narrow to two actual
// controllers rather than adding a helper dependency or copying old test cases.
function controller(name:"TimeReportReview"|"TimeReportWorkspace",props:Record<string,unknown>){
  const slots:unknown[]=[];let cursor=0;
  const confirm=vi.fn(()=>false);
  const hooks={useState:(initial:unknown)=>{const index=cursor++;if(!(index in slots))slots[index]=typeof initial==="function"?initial():initial;return [slots[index],(value:unknown)=>{slots[index]=typeof value==="function"?value(slots[index]):value;}];},useRef:(initial:unknown)=>{const index=cursor++;if(!(index in slots))slots[index]={current:initial};return slots[index];},useEffect:()=>{}};
  const modules:Record<string,unknown>={react:hooks,"react/jsx-runtime":jsxRuntime,"@/components/crm/Dialog":{Dialog:"Dialog"},"@/features/time-reports/actions":{},"@/features/time-reports/action-state":attemptState,"@/features/time-reports/domain":reportDomain,"@/features/time-reports/validation":reportValidation,"./TimeReportForm":formModule,"./PersonalTimesheet":personalModule,"./TimeReportEntry":{TimeReportEntry},"./TimeReportReview":{TimeReportReview}};
  const source=readFileSync(resolve(process.cwd(),`src/components/time-reports/${name}.tsx`),"utf8");
  const output=ts.transpileModule(source,{fileName:`${name}.tsx`,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
  const exported:Record<string,unknown>={};
  runInNewContext(output,{exports:exported,require:(key:string)=>{if(!(key in modules))throw new Error(`Unexpected controller dependency ${key}`);return modules[key];},crypto:globalThis.crypto,window:{confirm,addEventListener(){},removeEventListener(){}}});
  const component=exported[name] as (props:Record<string,unknown>)=>unknown;
  return {render:()=>{cursor=0;return component(props);},confirm};
}
const weekStart="2026-10-19";
const report:TimeReport={id:"2b538f2c-37a5-45e6-baca-03db78dbb21b",userId:"69f8a0a9-eea9-4c5c-845b-22153722688e",date:"2026-10-20",minutes:75,bookedMinutesAtFiling:null,bookingId:null,jobId:null,status:"submitted",note:null,reviewNote:"Tidigare notering",reviewRevision:2,reviewedBy:null,reviewedAt:null,createdAt:"2026-10-20T08:00:00Z"};
const initial:TimeReportReadResult={ok:true,status:"success",data:{userId:"108821c6-40c3-4459-971c-68970d3908e5",canReportOwn:true,canReview:true,weekStart,reports:[report],totalMinutes:75,bookedDates:[],jobs:[],people:[{id:report.userId,label:"Rapportör"}],bookings:[],prefill:null,missingDates:[],byPerson:[{userId:report.userId,minutes:75}],byJob:[{jobId:null,minutes:75}]}};
const conflict:TimeReportMutationResult={status:"error",code:"COMMAND_CONFLICT",message:"stale",uncertain:false};
const confirmMessage="Du har osparade ändringar. Lämna utan att spara?";
function setup(onAnnotate=vi.fn<(input:AnnotationInput)=>Promise<TimeReportMutationResult>>(async()=>conflict)){
  const read=deferred<TimeReportReadResult>(),readAction=vi.fn(()=>read.promise);
  const workspace=controller("TimeReportWorkspace",{initial,initialQuery:{mode:"review",weekStart},readAction});
  fire(find(workspace.render(),node=>node.type==="button"&&!node.props.role&&text(node)==="Granska"),"onClick");
  const dialog=()=>find(workspace.render(),node=>node.props.title==="Granska tidrapport");
  const entry=find(workspace.render(),node=>node.type===TimeReportReview);
  const review=controller("TimeReportReview",{...entry.props,onAnnotate});
  const note=()=>find(review.render(),node=>node.type==="textarea");
  const button=(label:string)=>find(review.render(),node=>node.type==="button"&&text(node)===label);
  const save=()=>fire(find(review.render(),node=>node.type==="form"),"onSubmit",{preventDefault(){}});
  async function settleRead(){read.resolve(initial);await new Promise<void>(done=>setImmediate(done));}
  return {workspace,review,dialog,note,button,save,onAnnotate,readAction,settleRead};
}

describe("15.4 stale annotation explicit refresh discard guard",()=>{
  test.each(["Ändrad lokal notering", ""])("cancel retains dirty note %j and stale lock; confirmed discard reads without resubmitting",async value=>{
    const view=setup();
    expect(view.note().props.disabled).toBe(false);
    fire(view.note(),"onChange",{target:{value}});
    await view.save();
    expect(view.note().props.value).toBe(value);expect(view.note().props.disabled).toBe(true);
    expect(text(view.review.render())).toContain("Läs in tidrapporten igen.");
    expect(view.onAnnotate).toHaveBeenCalledOnce();expect(view.readAction).not.toHaveBeenCalled();
    fire(view.button("Läs in igen"),"onClick");
    expect(view.review.confirm).toHaveBeenCalledExactlyOnceWith(confirmMessage);
    expect(view.dialog().props.open).toBe(true);
    expect(find(view.workspace.render(),node=>node.type===TimeReportReview).props.report).toBe(report);
    expect(view.note().props.value).toBe(value);expect(view.note().props.disabled).toBe(true);
    expect(view.button("Läs in igen")).toBeDefined();
    expect(view.readAction).not.toHaveBeenCalled();expect(view.onAnnotate).toHaveBeenCalledOnce();
    await view.save();expect(view.onAnnotate).toHaveBeenCalledOnce();
    view.review.confirm.mockReturnValueOnce(true);
    fire(view.button("Läs in igen"),"onClick");
    expect(view.review.confirm).toHaveBeenCalledTimes(2);
    expect(view.dialog().props.open).toBe(false);
    expect(view.readAction).toHaveBeenCalledExactlyOnceWith({mode:"review",weekStart});
    expect(view.onAnnotate).toHaveBeenCalledOnce();await view.settleRead();
  });

  test("clean stale refresh does not ask to discard or issue another annotation",async()=>{
    const view=setup();await view.save();
    expect(view.note().props.value).toBe(report.reviewNote);expect(view.note().props.disabled).toBe(true);
    fire(view.button("Läs in igen"),"onClick");
    expect(view.review.confirm).not.toHaveBeenCalled();expect(view.dialog().props.open).toBe(false);
    expect(view.onAnnotate).toHaveBeenCalledOnce();
    expect(view.readAction).toHaveBeenCalledExactlyOnceWith({mode:"review",weekStart});await view.settleRead();
  });

  test("pending and unknown outcomes cannot expose stale refresh and keep the exact explicit retry",async()=>{
    const first=deferred<TimeReportMutationResult>(),second=deferred<TimeReportMutationResult>();
    const onAnnotate=vi.fn<(input:AnnotationInput)=>Promise<TimeReportMutationResult>>().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const view=setup(onAnnotate);fire(view.note(),"onChange",{target:{value:"Behåll detta försök"}});
    const saving=view.save();
    expect(view.note().props.disabled).toBe(true);expect(()=>view.button("Läs in igen")).toThrow("Actual controller node not found");
    const preventDefault=vi.fn();fire(find(view.review.render(),node=>node.type===personalModule.TimeReportLinks),"onNavigate",{preventDefault});
    expect(preventDefault).toHaveBeenCalledOnce();expect(view.review.confirm).not.toHaveBeenCalled();
    first.resolve({status:"error",code:"SERVER_ERROR",message:"Lost response",uncertain:true});await saving;
    expect(view.note().props.disabled).toBe(true);expect(view.note().props.value).toBe("Behåll detta försök");
    expect(()=>view.button("Läs in igen")).toThrow("Actual controller node not found");expect(view.readAction).not.toHaveBeenCalled();
    const retry=fire(view.button("Försök igen med samma försök"),"onClick");
    expect(onAnnotate).toHaveBeenCalledTimes(2);expect(onAnnotate.mock.calls[1][0]).toBe(onAnnotate.mock.calls[0][0]);expect(Object.isFrozen(onAnnotate.mock.calls[0][0])).toBe(true);
    second.resolve({status:"success",reportId:report.id});await retry;
    expect(view.note().props.disabled).toBe(true);expect(text(view.review.render())).toContain("Anteckningen är sparad.");
    expect(view.review.confirm).not.toHaveBeenCalled();expect(view.onAnnotate).toHaveBeenCalledTimes(2);await view.settleRead();
  });
});
