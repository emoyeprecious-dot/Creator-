// Dense Admin provider usage and cost collector.
// All provider credentials remain server-side. This endpoint never accepts cost input.
const json=(res,status,body)=>{res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');res.end(JSON.stringify(body));};
const isoDay=value=>new Date(value).toISOString().slice(0,10);
async function request(url,headers={}){const response=await fetch(url,{headers,signal:AbortSignal.timeout(15000)});const text=await response.text();if(!response.ok)throw new Error('Provider returned '+response.status+': '+text.slice(0,220));return {text,headers:response.headers};}
function parseLines(text){return text.split(/\r?\n/).filter(Boolean).flatMap(line=>{try{const value=JSON.parse(line);return Array.isArray(value)?value:[value]}catch{return []}});}
async function handler(req,res){
 if(req.method!=='GET')return json(res,405,{error:'Method not allowed'});
 const auth=String(req.headers.authorization||'');const token=auth.startsWith('Bearer ')?auth.slice(7):'';
 const supabaseUrl=process.env.SUPABASE_URL,publicKey=process.env.SUPABASE_PUBLISHABLE_KEY;
 if(!token||!supabaseUrl||!publicKey)return json(res,401,{error:'Administrator authentication is required.'});
 try{
  const userResponse=await fetch(supabaseUrl+'/auth/v1/user',{headers:{apikey:publicKey,Authorization:'Bearer '+token},signal:AbortSignal.timeout(10000)});
  if(!userResponse.ok)return json(res,401,{error:'Administrator session is invalid or expired.'});
  const user=await userResponse.json();
  const roleUrl=supabaseUrl+'/rest/v1/admin_roles?select=role&user_id=eq.'+encodeURIComponent(user.id);
  const roleResponse=await fetch(roleUrl,{headers:{apikey:publicKey,Authorization:'Bearer '+token},signal:AbortSignal.timeout(10000)});
  if(!roleResponse.ok)return json(res,403,{error:'Unable to verify Dense administrator permissions.'});
  const roles=await roleResponse.json();
  if(!roles.some(row=>['super_admin','admin','administrator'].includes(String(row.role||'').toLowerCase())))return json(res,403,{error:'Dense administrator access is required.'});

  const url=new URL(req.url,'https://dense-admin.local');
  const from=url.searchParams.get('from')||new Date(new Date().getFullYear(),new Date().getMonth(),1).toISOString();
  const to=url.searchParams.get('to')||new Date().toISOString();
  const fromDay=isoDay(from),toDay=isoDay(to);
  const providers=[],costs=[],errors=[];
  const addProvider=(name,status,usage,cost,note)=>providers.push({name,status,usage,cost:cost??null,note:note||''});
  const tasks=[];

  tasks.push((async()=>{
   if(!process.env.VERCEL_BILLING_TOKEN){addProvider('Vercel','not_configured','—',null,'Add VERCEL_BILLING_TOKEN with billing access. Billing API access is restricted to eligible Pro and Enterprise teams.');return;}
   try{
    const team=process.env.VERCEL_TEAM_ID||'team_svohHKwz8hAjsl0ieGPLZaOn';
    const q=new URLSearchParams({from,to,teamId:team});
    const result=await request('https://api.vercel.com/v1/billing/charges?'+q,{Authorization:'Bearer '+process.env.VERCEL_BILLING_TOKEN,'Accept-Encoding':'gzip'});
    const charges=parseLines(result.text);const totals=new Map();
    for(const row of charges){const amount=Number(row.BilledCost??row.billedCost??row.cost??0);const currency=String(row.BillingCurrency??row.billingCurrency??'USD').toUpperCase();const stamp=row.ChargePeriodStart??row.chargePeriodStart??row.UsageStart??row.usageStart??row.ChargePeriodEnd??row.chargePeriodEnd;const month=stamp?String(stamp).slice(0,7):fromDay.slice(0,7);if(Number.isFinite(amount)){const key=currency+'|'+month;totals.set(key,(totals.get(key)||0)+amount);}}
    for(const [key,amount] of totals){const [currency,month]=key.split('|');costs.push({provider:'Vercel',currency,month,amount,source:'Vercel billing charges',actual:true});}
    const total=charges.length+' billing records';
    const current=new Date().toISOString().slice(0,7),currentTotal=[...totals].filter(([key])=>key.endsWith('|'+current)).reduce((n,[,v])=>n+v,0);
    addProvider('Vercel','connected',total,totals.size?currentTotal:null,charges.length?'FOCUS billing charges':'No charge records returned for this period.');
   }catch(e){errors.push('Vercel: '+e.message);addProvider('Vercel','error','Unavailable',null,e.message);}
  })());

  tasks.push((async()=>{
   if(!process.env.SUPABASE_MANAGEMENT_TOKEN){addProvider('Supabase','not_configured','—',null,'Add SUPABASE_MANAGEMENT_TOKEN. Supabase usage metrics are available; monetary billing must be reconciled with the organization invoice.');return;}
   try{
    const ref=process.env.SUPABASE_PROJECT_REF||'mevzzvpddflbduavwggo';
    const headers={Authorization:'Bearer '+process.env.SUPABASE_MANAGEMENT_TOKEN};
    const endpoints=['usage.api-counts','usage.api-requests-count'];
    const values=await Promise.all(endpoints.map(async endpoint=>{const r=await request('https://api.supabase.com/v1/projects/'+ref+'/analytics/endpoints/'+endpoint,headers);return JSON.parse(r.text)}));
    const summarize=value=>{const rows=value.result||[];if(!Array.isArray(rows))return 0;return rows.reduce((sum,row)=>sum+Object.entries(row).reduce((n,[key,v])=>n+(key!=='timestamp'&&typeof v==='number'?v:0),0),0)};
    const usage='API metrics '+summarize(values[0]).toLocaleString()+' · requests '+summarize(values[1]).toLocaleString();
    addProvider('Supabase','usage_only',usage,null,'Live usage metrics retrieved. No monetary invoice amount is exposed by these metrics; cost is not guessed.');
   }catch(e){errors.push('Supabase: '+e.message);addProvider('Supabase','error','Unavailable',null,e.message);}
  })());

  tasks.push((async()=>{
   if(!process.env.FLUTTERWAVE_SECRET_KEY){addProvider('Flutterwave','not_configured','—',null,'Add FLUTTERWAVE_SECRET_KEY to retrieve settlement fee records.');return;}
   try{
    const totals=new Map();let count=0;
    for(let page=1;page<=20;page++){
     const q=new URLSearchParams({from:fromDay,to:toDay,page:String(page)});
     const r=await request('https://api.flutterwave.com/v3/settlements?'+q,{Authorization:'Bearer '+process.env.FLUTTERWAVE_SECRET_KEY,Accept:'application/json'});
     const body=JSON.parse(r.text),rows=Array.isArray(body.data)?body.data:[];
     count+=rows.length;
     for(const row of rows){const currency=String(row.currency||'NGN').toUpperCase();const fee=Number(row.app_fee||0)+Number(row.merchant_fee||0)+Number(row.stampduty_charge||0);const stamp=row.transaction_date||row.created_at||row.processed_date;const month=stamp?String(stamp).slice(0,7):fromDay.slice(0,7);if(Number.isFinite(fee)){const key=currency+'|'+month;totals.set(key,(totals.get(key)||0)+fee);}}
     const pages=Number(body.meta?.page_info?.total_pages||body.meta?.total_pages||body.meta?.page_info?.totalPages||page);
     if(page>=pages||rows.length===0)break;
    }
    for(const [key,amount] of totals){const [currency,month]=key.split('|');costs.push({provider:'Flutterwave',currency,month,amount,source:'Flutterwave settlement fee fields',actual:true});}
    const current=fromDay.slice(0,7),currentTotal=[...totals].filter(([key])=>key.endsWith('|'+current)).reduce((n,[,v])=>n+v,0);
    addProvider('Flutterwave','connected',count+' settlements',totals.size?currentTotal:null,'Current-month fees and stamp duty; monthly records retained separately.');
   }catch(e){errors.push('Flutterwave: '+e.message);addProvider('Flutterwave','error','Unavailable',null,e.message);}
  })());

  tasks.push((async()=>{
   if(!process.env.RESEND_API_KEY){addProvider('Resend','not_configured','—',null,'Add RESEND_API_KEY with full-access usage permission.');return;}
   try{
    const r=await request('https://api.resend.com/usage',{Authorization:'Bearer '+process.env.RESEND_API_KEY,Accept:'application/json'});
    const body=JSON.parse(r.text),data=body.data||body,emails=data.emails?.monthly;
    const usage=emails?emails.used+' / '+(emails.limit??'unlimited')+' monthly emails':'Usage returned';
    addProvider('Resend','usage_only',usage,null,'Usage and quota are available; the Usage API does not return an invoice amount.');
   }catch(e){errors.push('Resend: '+e.message);addProvider('Resend','error','Unavailable',null,e.message);}
  })());

  await Promise.all(tasks);
  json(res,200,{from,to,updatedAt:new Date().toISOString(),providers,costs,errors,coverage:{actualBilling:['Vercel','Flutterwave'],usageOnly:['Supabase','Resend']}});
 }catch(e){json(res,500,{error:e.message||'Unable to retrieve infrastructure usage.'});}
}
module.exports=handler;
