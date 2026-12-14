import OBR from "https://esm.sh/@owlbear-rodeo/sdk";

const NS = "com.dynamaxraidboss/state";
const CONFIG = window.POKE5E_CONFIG || {};
const MOVE_TO_MAX = {
  Normal:"Max Strike", Fighting:"Max Knuckle", Flying:"Max Airstream",
  Poison:"Max Ooze", Ground:"Max Quake", Rock:"Max Rockfall",
  Bug:"Max Flutterby", Ghost:"Max Phantasm", Steel:"Max Steelspike",
  Fire:"Max Flare", Water:"Max Geyser", Grass:"Max Overgrowth",
  Electric:"Max Lightning", Psychic:"Max Mindstorm", Ice:"Max Hailstorm",
  Dragon:"Max Wyrmwind", Dark:"Max Darkness", Fairy:"Max Starfall"
};

const $ = (id) => document.getElementById(id);
const clone = (v) => JSON.parse(JSON.stringify(v));
let state = defaultState();
let isGM = false;
let playerId = "local";
let playerName = "Local Player";
let roomReady = false;
let writing = false;
let suppressRemote = false;

function defaultState() {
  return {
    version:1, raidStarted:false, status:"Belum dimulai",
    boss:{name:"Belum ada Boss",hp:1000,maxHp:1000,stars:4,defStage:0,spDefStage:0,
      shield:{active:false,bars:0,maxBars:0,threshold:50,reduction:50}},
    turn:0, faintCount:0, turnLimit:10, faintLimit:4,
    trainers:[], dynamax:{used:false,activeTrainerId:null,turnsLeft:0,rotation:0},
    log:[], undo:[], captureDone:false
  };
}

function log(message) {
  state.log.unshift({message, at:new Date().toLocaleTimeString("id-ID",{hour:"2-digit",minute:"2-digit"})});
  state.log = state.log.slice(0,40);
}
function snapshot() {
  const old = clone(state);
  old.undo = [];
  state.undo.push(old);
  state.undo = state.undo.slice(-15);
}
function notify(message, type="success") {
  const el=$("notice"); el.textContent=message; el.className=`notice ${type}`;
  window.clearTimeout(notify.timer); notify.timer=window.setTimeout(()=>el.classList.add("hidden"),6500);
}
function importMessage(message, error=false) {
  $("importStatus").textContent=message;
  $("importStatus").style.color=error?"var(--red)":"var(--green)";
}
function currentTrainer() {
  return state.trainers.find(t=>t.ownerId===playerId) || null;
}
function canManage() { return isGM || !OBR.isAvailable; }
function applyRole() {
  const gm=canManage();
  document.body.classList.toggle("player",!gm);
  if(OBR.isAvailable){ OBR.action.setHeight(gm?780:240); OBR.action.setWidth(gm?460:360); }
}

function shared() { return {...state, undo:[]}; }
async function saveState() {
  render();
  if (!OBR.isAvailable || !roomReady || writing) return;
  writing=true;
  try { await OBR.room.setMetadata({[NS]:shared()}); }
  catch(e) { console.error(e); notify("Gagal menyimpan state raid ke Owlbear: "+e.message,"error"); }
  finally { writing=false; }
}
function readMetadata(metadata) {
  const incoming=metadata?.[NS];
  if (!incoming || suppressRemote || writing) return;
  state={...defaultState(),...incoming,undo:state.undo};
  render();
}
async function initOwlbear() {
  if (!OBR.isAvailable) {
    $("connection").textContent="Mode lokal";
    $("roleLabel").textContent="Mode lokal";
    applyRole(); render(); return;
  }
  OBR.onReady(async()=>{
    try {
      playerId=await OBR.player.getId();
      playerName=await OBR.player.getName();
      isGM=(await OBR.player.getRole())==="GM";
      $("connection").textContent="Terhubung";
      $("connection").className="pill good";
      $("roleLabel").textContent=isGM?"GM":"Player";
      $("roleLabel").className="pill "+(isGM?"good":"");
      const metadata=await OBR.room.getMetadata();
      if(metadata?.[NS]) state={...defaultState(),...metadata[NS]};
      else if(isGM) await OBR.room.setMetadata({[NS]:shared()});
      roomReady=true;
      applyRole();
      OBR.player.onChange(p=>{isGM=p.role==="GM";applyRole();render();});
      OBR.room.onMetadataChange((m)=>readMetadata(m));
      render();
    } catch(e) {
      $("connection").textContent="Koneksi gagal";
      notify("Tidak dapat membaca data room Owlbear: "+e.message,"error");
    }
  });
}

function requireGM() {
  if(!canManage()){notify("Hanya GM yang dapat mengubah pengaturan raid atau Boss.","error");return false;}
  return true;
}
function addTrainer(data) {
  if(state.trainers.length>=4){notify("Maksimal 4 trainer dalam satu raid.","error");return;}
  const duplicate=state.trainers.some(t=>t.pokemonId && t.pokemonId===data.pokemonId);
  if(duplicate){notify("Pokémon ini sudah terdaftar.","error");return;}
  snapshot();
  const trainer={
    id:crypto.randomUUID(),ownerId:data.ownerId||playerId,
    trainerName:data.trainerName||playerName,
    species:data.species||"Pokémon",nickname:data.nickname||"",
    level:Number(data.level)||1,hp:Math.max(0,Number(data.hp)||1),
    maxHp:Math.max(1,Number(data.maxHp)||1),moves:data.moves||[],
    originalMoves:clone(data.moves||[]),pokemonId:data.pokemonId||null,
    fainted:false,boosts:{},abilityActive:true
  };
  trainer.hp=Math.min(trainer.hp,trainer.maxHp);
  state.trainers.push(trainer);
  log(`${trainer.trainerName} mendaftarkan ${trainer.nickname||trainer.species}.`);
  saveState();
  notify("Pokémon berhasil ditambahkan.");
}
function setFainted(t) {
  if(t.hp<=0 && !t.fainted){t.fainted=true;state.faintCount++;log(`${t.nickname||t.species} faint! Total faint: ${state.faintCount}.`);}
  if(t.hp>0)t.fainted=false;
  checkFailure();
}
function checkFailure(){
  if(state.faintCount>=state.faintLimit || state.turn>=state.turnLimit){
    state.status="Raid Gagal";state.raidStarted=false;log("Raid gagal: batas faint atau turn tercapai.");
  }
}
function applyBossDamage(amount, maxMove=false, label="Serangan", fromPlayer=false) {
  if((!fromPlayer && !requireGM()) || state.status==="Raid Gagal" || state.status==="Boss dikalahkan")return;
  snapshot();
  amount=Math.max(0,Number(amount)||0);
  if(state.boss.shield.active){
    const reduced=Math.round(amount*(1-state.boss.shield.reduction/100));
    state.boss.hp=Math.max(0,state.boss.hp-reduced);
    const barsLost=maxMove?2:1;
    state.boss.shield.bars=Math.max(0,state.boss.shield.bars-barsLost);
    log(`${label}: ${amount} damage menjadi ${reduced} karena shield. Shield -${barsLost} bar.`);
    if(state.boss.shield.bars===0)breakShield(false);
  } else {
    state.boss.hp=Math.max(0,state.boss.hp-amount);
    log(`${label}: Boss menerima ${amount} damage.`);
  }
  if(!state.boss.shield.active && state.boss.hp>0 && state.boss.hp/state.boss.maxHp*100<=state.boss.shield.threshold && state.boss.shield.maxBars>0){
    state.boss.shield.active=true;
    state.boss.shield.bars=state.boss.shield.maxBars;
    log("Raid Shield aktif!");
  }
  if(state.boss.hp<=0){
    state.status="Boss dikalahkan";state.raidStarted=false;state.boss.shield.active=false;
    state.captureDone=false;log("Boss dikalahkan! Fase capture terbuka.");
  }
  saveState();
}
function breakShield(makeSnapshot=true){
  if(makeSnapshot)snapshot();
  state.boss.shield.active=false;state.boss.shield.bars=0;
  state.boss.defStage-=2;state.boss.spDefStage-=2;
  log("Raid Shield hancur! Defense dan Sp. Defense Boss turun 2 stage.");
  if(makeSnapshot)saveState();
}
function addPlayerDamage(t,amount){
  if(!requireGM())return;
  snapshot();t.hp=Math.max(0,t.hp-Math.max(0,Number(amount)||0));setFainted(t);
  log(`${t.nickname||t.species} menerima ${amount} damage.`);saveState();
}
function bossAttack(){
  if(!requireGM())return;
  const hits=Math.max(1,Math.min(10,Number($("bossHits").value)||1));
  const dmg=Math.max(0,Number($("bossDamage").value)||0);
  const living=state.trainers.filter(t=>!t.fainted);
  if(!living.length){notify("Tidak ada Pokémon yang masih bertarung.","error");return;}
  snapshot();
  for(let i=0;i<hits;i++){
    const targets=state.trainers.filter(t=>!t.fainted);
    if(!targets.length)break;
    const target=targets[i%targets.length];
    target.hp=Math.max(0,target.hp-dmg);setFainted(target);
    log(`Boss menyerang ${target.nickname||target.species}: ${dmg} damage.`);
  }
  saveState();
}
function bossWave(){
  if(!requireGM())return;
  snapshot();
  state.trainers.forEach(t=>{t.boosts={};t.abilityActive=false;});
  log("Boss menggunakan Wave! Semua boost stat dan efek Ability pemain dihapus sementara.");
  saveState();
}
function nextTurn(){
  if(!requireGM())return;
  if(state.status==="Raid Gagal"||state.status==="Boss dikalahkan")return;
  snapshot();state.turn++;
  if(state.dynamax.turnsLeft>0){
    state.dynamax.turnsLeft--;
    if(state.dynamax.turnsLeft===0){
      const t=state.trainers.find(x=>x.id===state.dynamax.activeTrainerId);
      if(t){
        if(t.dynamaxBaseMaxHp){t.maxHp=t.dynamaxBaseMaxHp;t.hp=Math.min(t.hp,t.maxHp);t.dynamaxBaseMaxHp=null;}
        t.dynamaxed=false;
      }
      state.dynamax.activeTrainerId=null;
      log("Durasi Dynamax berakhir. Move kembali ke bentuk asli.");
    }
  }
  if(state.trainers.length)state.dynamax.rotation=(state.dynamax.rotation+1)%state.trainers.length;
  checkFailure();
  if(state.status!=="Raid Gagal")log(`Turn ${state.turn} dimulai.`);
  saveState();
}
function activateDynamax(){
  if(!requireGM())return;
  const t=state.trainers[state.dynamax.rotation];
  if(!t){notify("Belum ada Pokémon milikmu yang terdaftar. Impor atau tambahkan Pokémon terlebih dahulu.","error");return;}
  if(state.dynamax.used){notify("Kesempatan Dynamax sudah digunakan dalam raid ini.","error");return;}
  const eligible=state.trainers[state.dynamax.rotation];
  if(t.fainted){notify("Pokémon faint tidak dapat Dynamax.","error");return;}
  snapshot();state.dynamax.used=true;state.dynamax.activeTrainerId=t.id;state.dynamax.turnsLeft=3;
  t.dynamaxBaseMaxHp=t.maxHp;
  t.dynamaxed=true;t.hp=Math.ceil(t.hp*1.5);t.maxHp=Math.ceil(t.maxHp*1.5);
  log(`${t.nickname||t.species} Dynamax! Durasi 3 turn.`);
  saveState();
}
function cheer(t){
  if(!t.fainted){notify("Cheer hanya dapat digunakan oleh Pokémon yang faint.","error");return;}
  snapshot();
  const living=state.trainers.filter(x=>!x.fainted);
  living.forEach(x=>{x.hp=Math.min(x.maxHp,x.hp+Math.ceil(x.maxHp*.1));});
  log(`${t.nickname||t.species} menggunakan Cheer. Tim mendapat pemulihan kecil.`);
  saveState();
}


function playerUseMove(t, move) {
  if(!t || !canManage()) {
    notify("Hanya DM yang dapat menggunakan move.","error");
    return;
  }
  if(t.fainted || !state.raidStarted) {
    notify("Pokémon faint atau raid belum berjalan.","error");
    return;
  }
  const dynamaxed=!!t.dynamaxed;
  const moveName=dynamaxed?move.maxMove:move.originalName;
  if(dynamaxed && move.isStatus) {
    snapshot();
    log(`${t.nickname||t.species} menggunakan Max Guard.`);
    saveState();
    return;
  }
  const raw=Number(move.damage);
  if(!Number.isFinite(raw) || raw<=0) {
    notify("Damage move tidak tersedia pada data Poke5e. Gunakan kontrol damage manual bersama GM.","error");
    return;
  }
  // Nilai damage Poke5e dipakai sebagai nilai dasar sementara; GM dapat mengoreksi
  // hasil melalui kontrol damage jika meja menggunakan kalkulasi damage sendiri.
  const amount=dynamaxed?Math.ceil(raw*1.5):raw;
  applyBossDamage(amount,dynamaxed,`${moveName} oleh ${t.nickname||t.species}`,true);
  if(dynamaxed && move.maxMove==="Max Flare") log("Efek Max Flare: cuaca Sunny Day aktif.");
  if(dynamaxed && move.maxMove==="Max Airstream") {
    state.trainers.forEach(member=>{member.boosts={...(member.boosts||{}),speed:(member.boosts?.speed||0)+1};});
    log("Efek Max Airstream: Speed seluruh tim naik 1 stage.");
  }
  saveState();
}

function render(){
  const b=state.boss;
  $("playerShield").innerHTML=Array.from({length:b.shield.maxBars},(_,i)=>`<span class="hex${b.shield.active&&i<b.shield.bars?"":" off"}"></span>`).join("");
  $("playerShieldText").textContent=b.shield.active?`${b.shield.bars} / ${b.shield.maxBars}`:"Shield tidak aktif";
  $("bossName").textContent=b.name;
  $("bossLevel").textContent=`${b.stars} Star Raid`;
  $("bossHpText").textContent=`${b.hp} / ${b.maxHp}`;
  $("bossHpBar").dataset.level=b.hp/b.maxHp>0.5?"high":b.hp/b.maxHp>0.2?"mid":"low";
  $("bossHpBar").style.width=`${Math.max(0,Math.min(100,b.hp/b.maxHp*100))}%`;
  $("shieldText").textContent=`${b.shield.bars} / ${b.shield.maxBars}`;
  $("shieldBars").innerHTML="";
  for(let i=0;i<b.shield.maxBars;i++){
    const el=document.createElement("span");el.className="shield-segment"+(i>=b.shield.bars?" off":"");$("shieldBars").append(el);
  }
  $("turnValue").textContent=`${state.turn} / ${state.turnLimit}`;
  $("faintValue").textContent=`${state.faintCount} / ${state.faintLimit}`;
  $("defValue").textContent=`${b.defStage} / ${b.spDefStage}`;
  $("raidStatus").textContent=state.status;
  $("raidStatus").className="pill "+(state.status==="Raid Gagal"?"bad":state.status==="Boss dikalahkan"?"good":state.raidStarted?"warn":"muted");
  $("shieldBtn").textContent=b.shield.active?"Shield Aktif":"Aktifkan Shield";
  $("shieldBtn").disabled=!canManage()||b.shield.active;
  $("breakShieldBtn").disabled=!canManage()||!b.shield.active;
  $("nextTurnBtn").disabled=!canManage()||!state.raidStarted;
  $("undoBtn").disabled=!state.undo.length||!canManage();
  $("resetBtn").disabled=!canManage();
  $("bossAttackBtn").disabled=!canManage()||!state.raidStarted;
  $("waveBtn").disabled=!canManage()||!state.raidStarted;
  $("damageBtn").disabled=!canManage()||!state.raidStarted;
  $("dynamaxStatus").textContent=state.dynamax.used?(state.dynamax.turnsLeft?`${state.dynamax.turnsLeft} turn tersisa`:"Sudah digunakan"):"Belum digunakan";
  const eligible=state.trainers[state.dynamax.rotation];
  $("dynamaxTurnHint").textContent=state.dynamax.used?"Kesempatan Dynamax telah digunakan.":eligible?`Kesempatan saat ini: ${eligible.trainerName}`:"Tambahkan Pokémon untuk memulai.";
  const mine=eligible;
  $("dynamaxBtn").disabled=!mine||state.dynamax.used||mine.fainted||!state.raidStarted;
  $("dynamaxBtn").textContent=mine?.dynamaxed?`Dynamax aktif (${state.dynamax.turnsLeft})`:"Gunakan Dynamax (3 Turn)";
  $("trainerList").innerHTML="";
  if(!state.trainers.length)$("trainerList").innerHTML='<div class="empty">Belum ada Pokémon yang didaftarkan.</div>';
  state.trainers.forEach(t=>{
    const pct=Math.max(0,t.hp/t.maxHp*100);
    const row=document.createElement("div");row.className="trainer-row";
    row.innerHTML=`<div class="mon-icon">${escapeHtml((t.species||"P").slice(0,1).toUpperCase())}</div>
      <div class="mon-main"><strong>${escapeHtml(t.nickname||t.species)} ${t.dynamaxed?"<span class='pill warn'>DYNAMAX</span>":""}</strong>
      <small>${escapeHtml(t.trainerName)} • Lv.${t.level} • ${t.fainted?"FAINTED":`${t.hp}/${t.maxHp} HP`}</small>
      <div class="mini-hp"><span style="width:${pct}%"></span></div></div>
      <div class="row-actions">${t.fainted?`<button class="small-btn" data-cheer="${t.id}">Cheer</button>`:`<button class="small-btn" data-dmg="${t.id}">Damage</button><button class="small-btn" data-heal="${t.id}">Heal</button>`}</div>`;
    $("trainerList").append(row);
  });
  $("pokemonRoster").innerHTML="";
  $("pokemonCount").textContent=`${state.trainers.length} / 4`;
  state.trainers.forEach(t=>{
    const row=document.createElement("div");row.className="roster-row";
    row.innerHTML=`<div class="mon-icon">${escapeHtml(t.species.slice(0,1).toUpperCase())}</div><div class="mon-main"><strong>${escapeHtml(t.nickname||t.species)} ${t.dynamaxed?"<span class='pill warn'>DYNAMAX</span>":""}</strong><small>${escapeHtml(t.trainerName)} • Lv.${t.level} • ${t.hp}/${t.maxHp} HP</small><small>${(t.moves||[]).map(m=>escapeHtml(t.dynamaxed?m.maxMove:m.originalName)).join(" • ")||"Tidak ada move"}</small><div class="move-actions">${(canManage()&&!t.fainted?(t.moves||[]).map((m,i)=>`<button class="small-btn" data-move="${t.id}" data-move-index="${i}">${escapeHtml(t.dynamaxed?m.maxMove:m.originalName)}</button>`).join(""):"")}</div></div>`;
    $("pokemonRoster").append(row);
  });
  $("battleLog").innerHTML=state.log.length?state.log.map(x=>`<li><time>${escapeHtml(x.at)}</time> — ${escapeHtml(x.message)}</li>`).join(""):'<li class="empty">Belum ada aktivitas.</li>';
  $("captureCard").classList.toggle("hidden",state.status!=="Boss dikalahkan"||state.captureDone);
  document.querySelectorAll(".gm-only").forEach(el=>el.classList.toggle("hidden",!canManage()));
  document.querySelectorAll("[data-dmg]").forEach(btn=>btn.onclick=()=>{const t=state.trainers.find(x=>x.id===btn.dataset.dmg);const n=Number(prompt("Damage untuk "+t.species,20));if(Number.isFinite(n))addPlayerDamage(t,n);});
  document.querySelectorAll("[data-heal]").forEach(btn=>btn.onclick=()=>{const t=state.trainers.find(x=>x.id===btn.dataset.heal);const n=Number(prompt("Jumlah heal",20));if(Number.isFinite(n)){snapshot();t.hp=Math.min(t.maxHp,t.hp+n);setFainted(t);log(`${t.species} pulih ${n} HP.`);saveState();}});
  document.querySelectorAll("[data-cheer]").forEach(btn=>btn.onclick=()=>{const t=state.trainers.find(x=>x.id===btn.dataset.cheer);cheer(t);});
  document.querySelectorAll("[data-move]").forEach(btn=>btn.onclick=()=>{
    const t=state.trainers.find(x=>x.id===btn.dataset.move);
    const move=t?.moves?.[Number(btn.dataset.moveIndex)];
    if(move)playerUseMove(t,move);
  });
}
function escapeHtml(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}

// Poke5e import: RPC is called directly; the web page itself is never scraped.
function unwrap(value){
  if(Array.isArray(value))return value[0]??null;
  return value;
}
async function rpc(name,body){
  const url=(CONFIG.SUPABASE_URL||"").replace(/\/+$/,"");
  const key=CONFIG.SUPABASE_ANON_KEY||"";
  if(!url||!key)throw new Error("Konfigurasi Supabase belum diisi. Isi SUPABASE_URL dan SUPABASE_ANON_KEY di config.js.");
  const response=await fetch(`${url}/rest/v1/rpc/${name}`,{
    method:"POST",headers:{"apikey":key,"Authorization":`Bearer ${key}`,"Content-Type":"application/json","Accept":"application/json"},
    body:JSON.stringify(body)
  });
  const raw=await response.text();
  if(!response.ok)throw new Error(`Supabase ${response.status}: ${raw.slice(0,260)||response.statusText}`);
  try{return JSON.parse(raw);}catch{return raw;}
}
async function loadJson(url,label){
  const res=await fetch(url);
  if(!res.ok)throw new Error(`Gagal memuat ${label} (${res.status}).`);
  return res.json();
}
function listFrom(data,key){
  if(Array.isArray(data))return data;
  if(data&&Array.isArray(data[key]))return data[key];
  if(data&&typeof data==="object")return Object.values(data);
  return [];
}
function findById(data,id,key){
  const list=listFrom(data,key);
  return list.find(x=>String(x.id)===String(id))||data?.[id]||null;
}
function normalizeMove(moveRow,movesData){
  const moveId=moveRow.move_id??moveRow.id;
  const ref=findById(movesData,moveId,"moves");
  const type=moveRow.custom_type||ref?.type||"Normal";
  const damage=ref?.damage;
  const name=ref?.name||moveRow.name||`Move ${moveId}`;
  const isStatus=damage===null||damage===undefined||damage===""||Number(damage)===0;
  return {
    id:String(moveId),name,type,damage:damage??null,pp:Number(moveRow.pp_cur??0),
    ppMax:Number(moveRow.pp_max??0),originalName:name,
    maxMove:isStatus?"Max Guard":(MOVE_TO_MAX[type]||"Max Strike"),
    isStatus
  };
}
async function importPoke5e(){
  const raw=$("poke5eUrl").value.trim();
  if(!raw){importMessage("Masukkan link Poke5e terlebih dahulu.",true);return;}
  let parsed;
  try{parsed=new URL(raw);}catch{importMessage("Format URL tidak valid. Salin link trainer Poke5e secara lengkap.",true);return;}
  if(parsed.hostname!=="poke5e.app"||!parsed.pathname.includes("/trainers")){
    importMessage("Link harus berasal dari https://poke5e.app/trainers.",true);return;
  }
  const readKey=parsed.searchParams.get("id"),pokemonId=parsed.searchParams.get("pokemon");
  if(!readKey||!pokemonId){importMessage("Link tidak memiliki parameter id atau pokemon. Pastikan link memuat keduanya.",true);return;}
  $("importBtn").disabled=true;importMessage("Menghubungkan ke Poke5e dan mengambil data...");
  try{
    const trainerRaw=unwrap(await rpc(CONFIG.RPC?.trainer||"get_trainer",{_read_key:readKey}));
    const trainerId=trainerRaw?.id;
    if(!trainerId)throw new Error("Trainer tidak ditemukan. Periksa read key pada link.");
    const pokemonRaw=await rpc(CONFIG.RPC?.pokemon||"get_pokemon",{_trainer_id:trainerId});
    const pokemonRows=listFrom(pokemonRaw,"pokemon");
    const pokemonRow=pokemonRows.find(x=>String(x.id)===String(pokemonId));
    if(!pokemonRow)throw new Error("Pokémon ID tidak ditemukan pada trainer tersebut. Periksa parameter pokemon pada link.");
    const movesRaw=await rpc(CONFIG.RPC?.moveset||"get_moveset",{_pokemon_id:pokemonId});
    const moveRows=listFrom(movesRaw,"moveset");
    const [movesData,pokemonData]=await Promise.all([
      loadJson(CONFIG.DATA_URLS?.moves,"data moves"),
      loadJson(CONFIG.DATA_URLS?.pokemon,"data Pokémon")
    ]);
    const speciesRef=findById(pokemonData,pokemonRow.species,"pokemon");
    const speciesName=speciesRef?.name||speciesRef?.species||String(pokemonRow.species);
    const moves=moveRows.map(m=>normalizeMove(m,movesData));
    const trainerLabel=trainerRaw.name||trainerRaw.trainer_name||playerName;
    addTrainer({
      ownerId:playerId,trainerName:trainerLabel,species:speciesName,
      nickname:pokemonRow.nickname||"",level:pokemonRow.level,
      hp:pokemonRow.hp_cur,maxHp:pokemonRow.hp_max,moves,pokemonId:String(pokemonId)
    });
    importMessage(`Berhasil mengimpor ${pokemonRow.nickname||speciesName}. ${moves.length} move ditemukan.`);
  }catch(e){
    console.error("Poke5e import error:",e);
    importMessage(`Impor gagal: ${e.message} Input manual tetap bisa digunakan.`,true);
  }finally{$("importBtn").disabled=false;}
}

function bindUI(){
  document.querySelectorAll(".tab").forEach(btn=>btn.addEventListener("click",()=>{
    document.querySelectorAll(".tab").forEach(x=>x.classList.toggle("active",x===btn));
    document.querySelectorAll(".tab-panel").forEach(x=>x.classList.toggle("hidden",x.id!==`tab-${btn.dataset.tab}`));
  }));
  $("themeBtn").onclick=()=>document.body.classList.toggle("light");
  $("importBtn").onclick=importPoke5e;
  $("manualAddBtn").onclick=()=>{
    const max=Number($("manualHpMax").value),hp=Number($("manualHp").value);
    if(!Number.isFinite(max)||max<1||hp<0){notify("Nilai HP manual tidak valid.","error");return;}
    const moves=$("manualMoves").value.split(",").map(x=>x.trim()).filter(Boolean).map((name,i)=>({id:`manual-${i}`,name,type:"Normal",damage:null,pp:0,ppMax:0,originalName:name,maxMove:"Max Guard",isStatus:true}));
    addTrainer({trainerName:$("manualTrainer").value.trim()||playerName,species:$("manualSpecies").value.trim()||"Pokémon",nickname:$("manualNickname").value.trim(),level:$("manualLevel").value,hp,maxHp:max,moves});
  };
  $("applySettingsBtn").onclick=()=>{
    if(!requireGM())return;
    const name=$("setupBossName").value.trim()||"Raid Boss";
    const maxHp=Math.max(1,Number($("setupBossHp").value)||1000);
    const stars=Number($("setupStars").value);
    const bars=Math.max(0,Number($(`bars${stars}`).value)||0);
    snapshot();
    state.boss={...state.boss,name,hp:maxHp,maxHp,stars,defStage:0,spDefStage:0,
      shield:{active:false,bars:0,maxBars:bars,threshold:Math.max(1,Math.min(99,Number($("setupShieldThreshold").value)||50)),reduction:Math.max(0,Math.min(100,Number($("setupShieldReduction").value)||0))}};
    state.turn=0;state.faintCount=0;state.raidStarted=true;state.status="Berlangsung";
    state.dynamax={used:false,activeTrainerId:null,turnsLeft:0,rotation:0};
    state.trainers.forEach(t=>{t.hp=t.maxHp;t.fainted=false;t.dynamaxed=false;t.boosts={};t.abilityActive=true;});
    state.captureDone=false;log(`Raid ${name} dimulai (${stars} Star).`);
    saveState();notify("Pengaturan diterapkan. Raid dimulai.");
  };
  $("damageBtn").onclick=()=>applyBossDamage($("damageInput").value,false,"Serangan normal");
  $("bossAttackBtn").onclick=bossAttack;
  $("waveBtn").onclick=bossWave;
  $("nextTurnBtn").onclick=nextTurn;
  $("dynamaxBtn").onclick=activateDynamax;
  $("shieldBtn").onclick=()=>{
    if(!requireGM())return;
    if(!state.boss.shield.maxBars){notify("Atur jumlah bar shield di Pengaturan terlebih dahulu.","error");return;}
    snapshot();state.boss.shield.active=true;state.boss.shield.bars=state.boss.shield.maxBars;log("GM mengaktifkan Raid Shield.");saveState();
  };
  $("breakShieldBtn").onclick=()=>{if(requireGM()&&state.boss.shield.active){breakShield();saveState();}};
  $("undoBtn").onclick=()=>{
    if(!requireGM()||!state.undo.length)return;
    const history=state.undo;const previous=history.pop();previous.undo=history;state=previous;log("Aksi terakhir dibatalkan.");saveState();
  };
  $("resetBtn").onclick=()=>{
    if(!requireGM()||!confirm("Reset seluruh raid dan daftar Pokémon?"))return;
    state=defaultState();log("Raid di-reset oleh GM.");saveState();
  };
  $("clearLogBtn").onclick=()=>{if(requireGM()){snapshot();state.log=[];saveState();}};
  $("captureDoneBtn").onclick=()=>{if(requireGM()){snapshot();state.captureDone=true;log("Fase capture ditandai selesai.");saveState();}};
}
bindUI();
initOwlbear();
render();
