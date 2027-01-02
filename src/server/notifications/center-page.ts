import type { createSupabaseServerClient } from "@/server/db/supabase-server-client";
import { CENTER_PAGE_SIZE, ALL_CENTER_FILTERS, validCenterRequest, parseCenterItem, compareCenterItems, centerItemMatches, type CenterPage, type CenterReadRequest, type CenterCursor } from "@/components/notifications/center-page-contract";
type Client = Awaited<ReturnType<typeof createSupabaseServerClient>>;
export function unavailableCenterPage(input: CenterReadRequest, denied=false): CenterPage {
  const request=validCenterRequest(input)?input:{filters:ALL_CENTER_FILTERS,after:null};
  return {items:[],unreadCount:0,unavailable:true,scanStatus:{kind:"hidden"},page:{version:1,filters:{...request.filters},after:request.after,hasMore:false,nextCursor:null},...(denied?{denied:true as const}:{})};
}
/** Position is not authority: every call receives freshly resolved server scope. */
export async function readCenterPageRows(db: Client,scope:{tenantId:string;recipientUserId:string},input:CenterReadRequest):Promise<CenterPage> {
  const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  if(!validCenterRequest(input)||!uuid.test(scope.tenantId)||!uuid.test(scope.recipientUserId))return unavailableCenterPage(input);
  const observation = { attempts: 0, responses: 0, ok: false, status: 0 };
  try {
    // Observe only this read's existing authenticated transport, never the shared client.
    const queryClient = db.schema("public");
    const delegate = queryClient.fetch;
    if (!Object.hasOwn(queryClient, "fetch") || typeof delegate !== "function") {
      return unavailableCenterPage(input);
    }
    queryClient.fetch = async (input, init) => {
      observation.attempts += 1;
      if (observation.attempts !== 1) throw new Error("Center read attempted more than once");
      const response = await delegate(input, init);
      observation.ok = response.ok;
      observation.status = response.status;
      observation.responses += 1;
      return response;
    };
    let query=queryClient.from("notifications").select("id,category,title,body,route,read_at,created_at").eq("tenant_id",scope.tenantId).eq("recipient_user_id",scope.recipientUserId);
    if(input.filters.readState==="unread")query=query.is("read_at",null);else if(input.filters.readState==="read")query=query.not("read_at","is",null);
    const category=input.filters.moduleOrCategory==="quotes"?"quote.follow_up_due":input.filters.moduleOrCategory;
    if(category!=="all")query=query.eq("category",category);
    if(input.filters.fromDate)query=query.gte("created_at",`${input.filters.fromDate} 00:00:00 Europe/Stockholm`);
    if(input.after)query=query.or(`created_at.lt.${input.after.createdAt},and(created_at.eq.${input.after.createdAt},id.lt.${input.after.id})`);
    const response:unknown=await query.order("created_at",{ascending:false}).order("id",{ascending:false}).limit(CENTER_PAGE_SIZE+1).retry(false);
    if (observation.status === 401 || observation.status === 403) {
      return unavailableCenterPage(input, true);
    }
    if(!response||typeof response!=="object")return unavailableCenterPage(input);
    const result=response as Record<string,unknown>;
    if (result.status === 401 || result.status === 403) {
      return unavailableCenterPage(input, true);
    }
    // The SDK can normalize a raw 404 array to a decoded 200 success.
    // Accept data only when this one unconsumed raw response agrees with it.
    if(observation.attempts!==1 || observation.responses!==1 || observation.ok!==true
      || (observation.status!==200 && observation.status!==206)
      || observation.status!==result.status
      || result.success!==true || result.error!==null
      || (result.status!==200 && result.status!==206)
      || !Array.isArray(result.data) || result.data.length>CENTER_PAGE_SIZE+1
      || (result.status===206 && result.data.length!==CENTER_PAGE_SIZE+1)) {
      return unavailableCenterPage(input);
    }
    const items:NonNullable<ReturnType<typeof parseCenterItem>>[]=[];const ids=new Set<string>();
    for(const raw of result.data){if(!raw||typeof raw!=="object"||Array.isArray(raw))return unavailableCenterPage(input);const row=raw as Record<string,unknown>;
      if(Object.keys(row).length!==7||!["id","category","title","body","route","read_at","created_at"].every(k=>Object.hasOwn(row,k)))return unavailableCenterPage(input);
      const item=parseCenterItem({id:row.id,category:row.category,title:row.title,body:row.body,route:row.route,readAt:row.read_at,createdAt:row.created_at});
      if(!item||ids.has(item.id)||!centerItemMatches(item,input.filters)||items.length>0&&compareCenterItems(items[items.length-1],item)>=0||input.after&&(item.id===input.after.id||compareCenterItems(item,input.after)<=0))return unavailableCenterPage(input);
      ids.add(item.id);items.push(item);
    }
    const hasMore=items.length>CENTER_PAGE_SIZE;const delivered=items.slice(0,CENTER_PAGE_SIZE);const last=delivered[delivered.length-1];
    const nextCursor:CenterCursor|null=hasMore?{version:1,filters:{...input.filters},createdAt:last.createdAt,id:last.id}:null;
    // Raw status observation does not establish real request authority or RLS;
    // those remain separate qualification obligations.
    return {items:delivered,unreadCount:delivered.filter(i=>i.readAt===null).length,unavailable:false,scanStatus:{kind:"hidden"},page:{version:1,filters:{...input.filters},after:input.after,hasMore,nextCursor}};
  }catch{return unavailableCenterPage(input, observation.status===401 || observation.status===403);}
}
