import { Children, createElement, isValidElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { PersonalTimesheet } from "@/components/time-reports/PersonalTimesheet";
import type { TimeReport, TimeReportReadResult } from "@/features/time-reports/types";

const weekStart = "2026-10-19";
function report(id:string,date:string,minutes:number,jobId:string|null,userId="own"):TimeReport {
  return {id,userId,date,minutes,jobId,bookingId:null,note:null,reviewNote:null,reviewRevision:0,
    reviewedBy:null,reviewedAt:null,createdAt:`${date}T12:00:00Z`,status:"submitted",bookedMinutesAtFiling:null};
}
function ready(reports:readonly TimeReport[]):TimeReportReadResult {
  return {ok:true,status:"success",data:{userId:"own",weekStart,canReportOwn:true,canReview:false,reports,
    bookedDates:["2026-10-21"],jobs:[{id:"job-a",label:"Armaturer"},{id:"job-empty",label:"Ej rapporterad"}],
    people:[],bookings:[],prefill:null,totalMinutes:170,missingDates:["2026-10-21"],byPerson:[],byJob:[]}};
}
const render=(result:TimeReportReadResult, onReport?: (report:TimeReport)=>void) =>
  renderToStaticMarkup(createElement(PersonalTimesheet,{result,weekStart,onRetry:()=>{},onReport}));
const textAt=(html:string,testId:string) => html.match(new RegExp(`data-testid="${testId}"[^>]*>([^<]*)<`))?.[1];

describe("personal week display-only report matrix",()=>{
  test("combines only own submitted reports inside the loaded week, including unlinked time",()=>{
    const reports=[
      {...report("a1","2026-10-19",75,"job-a"),note:"Första anteckningen",bookingId:"booking"},
      report("a2","2026-10-19",45,"job-a"),
      report("a3","2026-10-20",30,"job-a"),
      {...report("u","2026-10-25",20,null),reviewedAt:"2026-10-25T18:00:00Z",reviewNote:"Granskad"},
      report("other","2026-10-19",480,"foreign","other"),
      report("outside","2026-10-26",500,"outside"),
    ];
    const html=render(ready(reports),()=>{});
    expect(textAt(html,"time-report-week-total")).toBe("2 h 50 min");
    expect(textAt(html,"time-report-week-cell-job-a-2026-10-19")).toBe("2 h");
    expect(textAt(html,"time-report-week-cell-job-a-2026-10-20")).toBe("0 h 30 min");
    expect(textAt(html,"time-report-week-job-total-job-a")).toBe("2 h 30 min");
    expect(textAt(html,"time-report-week-cell-unlinked-2026-10-25")).toBe("0 h 20 min");
    expect(textAt(html,"time-report-week-day-total-2026-10-25")).toBe("0 h 20 min");
    expect(html.match(/data-testid="time-report-week-day-total-/g)).toHaveLength(7);
    expect(html.match(/data-testid="time-report-week-cell-job-a-/g)).toHaveLength(7);
    expect(html).toMatch(/data-testid="time-report-week-cell-job-a-2026-10-21"[^>]*><span aria-hidden="true">—<\/span><span class="sr-only">Ingen rapporterad tid/);
    expect(html).toContain("tidrapport för dagen");
    expect(html).toContain("Första anteckningen");
    expect(html).toContain("Granskad");
    expect(html).toContain('href="/scheduling"');
    expect(html).toContain('href="/jobs/job-a"');
    expect(html.match(/>Visa tidrapport<\/button>/g)).toHaveLength(4);
    expect(html.match(/<article\b/g)).toHaveLength(7);
    expect(html).not.toContain('time-report-week-job-foreign');
    expect(html).not.toContain('time-report-week-job-outside');
    expect(html).not.toContain('time-report-week-job-job-empty');
  });
  test("empty week shows seven factual zero day totals without fabricating a job row",()=>{
    const html=render(ready([]));
    expect(textAt(html,"time-report-week-total")).toBe("0 h");
    expect(html).toContain("Inga tidrapporter den här veckan.");
    expect(html.match(/data-testid="time-report-week-day-total-/g)).toHaveLength(7);
    expect(html).not.toContain('data-testid="time-report-week-job-');
    expect(html).not.toContain('Visa tidrapport');
  });
  test("a failed read does not pretend the week is empty and offers the existing retry",()=>{
    const html=render({ok:false,status:"error",code:"READ_FAILED"});
    expect(html).toContain("Försök igen");
    expect(html).not.toContain("time-report-week-total");
    expect(html).not.toContain("Inga tidrapporter den här veckan.");
  });
  test.each(["ACCESS_DENIED", "INVALID_INPUT"])("known pre-read refusal %s uses fixed safe copy and preserves alert and retry", code => {
    const result: TimeReportReadResult = {
      ok: false, status: "error", code,
      message: "PRIVATE_REASON_DO_NOT_RENDER tenant=foreign <script>untrusted()</script>",
    };
    const onRetry = () => {};
    const failure = PersonalTimesheet({ result, weekStart, onRetry });
    const html = render(result);
    expect(html).toContain("Tidrapporterna kan inte visas.");
    expect(html).not.toContain("Anslutning krävs");
    expect(html).not.toContain("PRIVATE_REASON_DO_NOT_RENDER");
    expect(html).not.toContain("tenant=foreign");
    expect(html).not.toContain("untrusted()");
    expect(html).toContain('role="alert"');
    expect(html).toContain("Försök igen");
    expect(html).not.toContain("time-report-week-total");
    expect(html).not.toContain("time-report-week-day-total");
    expect(html).not.toContain("time-report-row-");
    expect(html).not.toContain("Inga tidrapporter");
    const retry = Children.toArray(failure.props.children).find((child): child is ReactElement<{ type: string; onClick: () => void }> =>
      isValidElement(child) && child.type === "button");
    expect(retry).toBeDefined();
    expect(retry?.props.type).toBe("button");
    expect(retry?.props.onClick).toBe(onRetry);
  });

  test.each(["READ_FAILED", "UNRECOGNIZED_READ_STATE"])("read failure or unknown code %s keeps connection guidance without server details", code => {
    const html = render({ ok: false, status: "error", code, message: "PRIVATE_REASON_DO_NOT_RENDER <img src=untrusted>" });
    expect(html).toContain("Anslutning krävs. Veckan kunde inte läsas.");
    expect(html).not.toContain("Tidrapporterna kan inte visas.");
    expect(html).not.toContain("PRIVATE_REASON_DO_NOT_RENDER");
    expect(html).not.toContain("untrusted");
    expect(html).toContain('role="alert"');
    expect(html).toContain("Försök igen");
    expect(html).not.toContain("time-report-week-total");
    expect(html).not.toContain("time-report-week-day-total");
    expect(html).not.toContain("time-report-row-");
    expect(html).not.toContain("Inga tidrapporter");
  });

});
