import admin from "firebase-admin";

function getAdmin(){
  if(admin.apps.length) return admin;
  const raw=process.env.FIREBASE_SERVICE_ACCOUNT;
  if(!raw) throw new Error("Backend is not configured: add FIREBASE_SERVICE_ACCOUNT in Netlify environment variables.");
  const service=JSON.parse(raw);
  admin.initializeApp({credential:admin.credential.cert(service)});
  return admin;
}
export default async (req)=>{
  if(req.method!=="POST") return new Response(JSON.stringify({error:"Method not allowed"}),{status:405,headers:{"Content-Type":"application/json"}});
  try{
    const a=getAdmin(),db=a.firestore();
    const authHeader=req.headers.get("authorization")||"";
    const token=authHeader.startsWith("Bearer ")?authHeader.slice(7):"";
    if(!token) return json({error:"Please sign in again."},401);
    const decoded=await a.auth().verifyIdToken(token);
    const body=await req.json();
    const prompt=String(body.prompt||"").trim();
    const engine=body.engine==="pro"?"pro":"free";
    if(!prompt||prompt.length>8000) return json({error:"Enter a prompt under 8,000 characters."},400);
    const cost=engine==="pro"?5:1;
    const userRef=db.collection("users").doc(decoded.uid);
    let remaining=0;
    await db.runTransaction(async tx=>{
      const snap=await tx.get(userRef);
      if(!snap.exists) throw new Error("ACCOUNT_NOT_INITIALIZED");
      const balance=Number(snap.data().credits||0);
      if(balance<cost) throw new Error("NOT_ENOUGH_CREDITS");
      remaining=balance-cost;
      tx.update(userRef,{credits:remaining});
      const txRef=db.collection("credit_transactions").doc();
      tx.set(txRef,{userId:decoded.uid,amount:-cost,type:"usage",description:`${engine} generation`,createdAt:admin.firestore.FieldValue.serverTimestamp()});
    });
    const base=process.env.AI_BASE_URL,apiKey=process.env.AI_API_KEY,model=engine==="pro"?(process.env.AI_PRO_MODEL||process.env.AI_MODEL):(process.env.AI_FREE_MODEL||process.env.AI_MODEL);
    if(!base||!apiKey||!model) return json({error:"AI provider is not configured yet. Ask the AURIX administrator to configure AI environment variables. Your credits were not charged; contact the administrator if the balance changed."},503);
    const ai=await fetch(base.replace(/\/$/,"")+"/chat/completions",{method:"POST",headers:{"Authorization":`Bearer ${apiKey}`,"Content-Type":"application/json"},body:JSON.stringify({model,messages:[{role:"system",content:"You are AURIX AI STUDIO, an assistant that helps create Roblox Luau scripts and game plans. Provide safe, maintainable code, explain where scripts belong in Roblox Studio, and do not claim code was inserted automatically."},{role:"user",content:prompt}],temperature:0.5})});
    const result=await ai.json();
    if(!ai.ok) throw new Error(result.error?.message||"AI provider request failed");
    const output=result.choices?.[0]?.message?.content||"No output returned.";
    await db.collection("generations").add({userId:decoded.uid,prompt,engine,status:"completed",output,createdAt:admin.firestore.FieldValue.serverTimestamp()});
    return json({output,creditsRemaining:remaining},200);
  }catch(e){
    const msg=e.message==="NOT_ENOUGH_CREDITS"?"Not enough credits.":e.message==="ACCOUNT_NOT_INITIALIZED"?"Your account credit record is not initialized yet.":e.message;
    const status=e.message==="NOT_ENOUGH_CREDITS"?402: e.message==="ACCOUNT_NOT_INITIALIZED"?403:500;
    return json({error:msg},status);
  }
};
function json(data,status){return new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});}
