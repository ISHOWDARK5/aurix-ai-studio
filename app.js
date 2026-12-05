import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, GoogleAuthProvider, signInWithPopup, signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, doc, getDoc } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

// Public Firebase web configuration. Never put service-account credentials here.
const firebaseConfig = {
  apiKey: "AIzaSyA99rQmAhmAxZxWrJhpIIG8S_K39wWoh6E",
  authDomain: "aurix-ai-studio.firebaseapp.com",
  projectId: "aurix-ai-studio",
  storageBucket: "aurix-ai-studio.firebasestorage.app",
  messagingSenderId: "183950650427",
  appId: "1:183950650427:web:b5db15d2343de31926801e",
  measurementId: "G-QG69Z1Y4Q4"
};
const app=initializeApp(firebaseConfig),auth=getAuth(app),db=getFirestore(app);
let mode="login",currentUser=null,credits=0;
const $=id=>document.getElementById(id);
$("loginTab").onclick=()=>setMode("login");$("registerTab").onclick=()=>setMode("register");
function setMode(m){mode=m;$("loginTab").classList.toggle("selected",m==="login");$("registerTab").classList.toggle("selected",m==="register");$("authSubmit").innerHTML=m==="login"?'Sign in <span>→</span>':'Create account <span>→</span>';}
$("authForm").addEventListener("submit",async e=>{e.preventDefault();$("authMessage").textContent="Please wait…";try{const email=$("email").value,password=$("password").value;if(mode==="register")await createUserWithEmailAndPassword(auth,email,password);else await signInWithEmailAndPassword(auth,email,password);}catch(err){$("authMessage").textContent=err.message;}});
$("googleSignIn").onclick=async()=>{try{await signInWithPopup(auth,new GoogleAuthProvider())}catch(e){$("authMessage").textContent=e.message}};
$("signOut").onclick=()=>signOut(auth);
$("newChat").onclick=()=>{$("prompt").value="";$("result").hidden=true;};
$("pluginInfo").onclick=()=>alert("The Roblox Studio plugin will be connected in a later development step.");
function chooseEngine(value){
  $("engine").value=value;
  document.querySelectorAll(".engine-choice[data-engine]").forEach(btn=>btn.classList.toggle("selected",btn.dataset.engine===value && !btn.disabled));
  $("costLabel").textContent=value==="pro"?"✦ 5 credits":"✦ 1 credit";
  $("planPill").textContent=value==="pro"?"PRO ENGINE":"AUTO ENGINE";
}
document.querySelectorAll(".engine-choice[data-engine]").forEach(btn=>btn.addEventListener("click",()=>chooseEngine(btn.dataset.engine)));
chooseEngine("free");
onAuthStateChanged(auth,async user=>{currentUser=user;$("authCard").hidden=!!user;$("builder").hidden=!user;$("signOut").hidden=!user;$("sideUser").textContent=user?.email||"Guest";$("sidePlan").textContent=user?"AURIX member":"Not signed in";if(user){try{const snap=await getDoc(doc(db,"users",user.uid));credits=snap.exists()?Number(snap.data().credits||0):0;$("creditCount").textContent=credits;}catch(e){$("creditCount").textContent="—";$("authMessage").textContent="Account connected. Credit balance will appear after backend setup.";}}else $("creditCount").textContent="—";});
$("generate").onclick=async()=>{if(!currentUser)return;const prompt=$("prompt").value.trim();if(!prompt){alert("Describe what you want to create first.");return;}const btn=$("generate");btn.disabled=true;btn.innerHTML="Generating…";try{const token=await currentUser.getIdToken();const response=await fetch("/.netlify/functions/generate",{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+token},body:JSON.stringify({prompt,engine:$("engine").value})});const data=await response.json();if(!response.ok)throw new Error(data.error||"Generation failed");$("resultText").textContent=data.output;$("result").hidden=false;$("creditCount").textContent=data.creditsRemaining;credits=data.creditsRemaining;}catch(e){alert(e.message);}finally{btn.disabled=false;btn.innerHTML='Generate <span>→</span>'; }};
$("copyResult").onclick=async()=>{await navigator.clipboard.writeText($("resultText").textContent);$("copyResult").textContent="Copied";};
