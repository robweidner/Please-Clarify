// The caller is the server. Never accept recipients or content from a browser.
Deno.serve(async req => {
 const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if (!key || req.method!=="POST" || req.headers.get("authorization")!=="Bearer "+key)
   return new Response(null,{status:403});
 const {to,code,report,id}=await req.json();
 const token=Deno.env.get("RESEND_API_KEY");
 if(!token || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) ||
    !/^[a-f0-9]{64}$/.test(id) || !(code ? /^\d{6}$/.test(code) : typeof report==="string" && report.length<8000))
   return new Response(null,{status:400});
 const r=await fetch("https://api.resend.com/emails",{
   method:"POST",signal:AbortSignal.timeout(8000),
   headers:{Authorization:"Bearer "+token,"Content-Type":"application/json","Idempotency-Key":"discovery-"+id+(code?"-code":"-brief")},
   body:JSON.stringify({from:"Rob Weidner <discovery@mail.robweidner.com>",reply_to:"me@robweidner.com",to:[to],
    subject:code?"Your verification code | Rob Weidner":"If I Were Your CTO | Your 30-day brief",
    text:code?"Your code is "+code+". It expires in 10 minutes. If you didn’t request this, ignore this email.":"Your AI-generated brief\n\n"+report+"\n\nWant to discuss it? Reply to this email or visit https://robweidner.com/contact/"})
 });
 return new Response(JSON.stringify({sent:r.ok}),{status:r.ok?200:502,headers:{"content-type":"application/json"}});
});
