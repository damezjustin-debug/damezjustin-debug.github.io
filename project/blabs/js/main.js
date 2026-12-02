import * as THREE from 'three';
import { World, WORLD_SX, WORLD_SZ, CHUNK_SIZE } from './environment/world.js';
import { Sky } from './environment/sky.js';
import { createLighting } from './environment/lighting.js';
import { createChunks } from './3d/chunk.js';
import { Controls } from './player/controls.js';
import { PlayerPhysics } from './player/physics.js';
import { Health } from './player/health.js';
import { BLOCKS, BLOCK, BLOCK_NAME_MAP } from './blocks/blocks.js';
import { ITEMS } from './blocks/items.js';
import { Inventory, HOTBAR } from './blocks/inventory.js';
import { findRecipe } from './blocks/crafting.js';
import { Launcher } from './launcher/launcher.js';
import { SFX } from './audio/sfx.js';
import { getBlockIcon, getItemIcon } from './environment/icons.js';
import { Particles } from './environment/particles.js';
import { Drops } from './mechanics/drops.js';
import { DayNight } from './mechanics/daynight.js';
import { Mobs } from './mechanics/mobs.js';
import { CommandHandler } from './commands/commands.js';
import { formatXYZ } from './utils/helpers.js';

const launcher = new Launcher();
let gameStarted=false;
let world, sky, lighting, chunks, controls, physics, health, inventory, sfx, particles, drops, dayNight, mobs, cmdHandler;
let renderer, scene, camera, highlight;
let gamemode='creative';
let spawn;
let breaking=null; // {x,y,z, progress, id}
let breakStartTime=0;
let chatOpen=false;
let invOpen=false;
let craftSlots=[null,null,null,null];

launcher.onLaunch=(cfg)=>{
  document.getElementById('launcher').style.display='none';
  document.getElementById('game-ui').classList.remove('hidden');
  document.getElementById('player-label').textContent=`${cfg.username} • ${cfg.gamemode} • 26.3`;
  if(!gameStarted) startGame(cfg);
};
document.getElementById('btn-launch').addEventListener('click', ()=> launcher.start());

function startGame(cfg){
  gameStarted=true;
  gamemode=cfg.gamemode;
  sfx=new SFX(cfg.sfx);
  const container=document.getElementById('game-container');
  renderer=new THREE.WebGLRenderer({antialias:true});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio,2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  container.appendChild(renderer.domElement);
  scene=new THREE.Scene();
  camera=new THREE.PerspectiveCamera(75, window.innerWidth/window.innerHeight, 0.1, 300);
  camera.rotation.order='YXZ';

  world=new World(2026, cfg.caves);
  sky=new Sky(scene, cfg.clouds);
  lighting=createLighting(scene);
  const material=new THREE.MeshLambertMaterial({vertexColors:true});
  chunks=createChunks(world, scene, material);
  particles=new Particles(scene);
  drops=new Drops(scene, world);
  dayNight=new DayNight();
  if(cfg.mobs) mobs=new Mobs(scene, world);
  health=new Health();

  function getChunkKey(x,z){ return Math.floor(x/CHUNK_SIZE)+','+Math.floor(z/CHUNK_SIZE); }
  function rebuildChunkAt(x,z){
    const ch=chunks.get(getChunkKey(x,z)); if(ch) ch.rebuild();
    const lx=((x%CHUNK_SIZE)+CHUNK_SIZE)%CHUNK_SIZE, lz=((z%CHUNK_SIZE)+CHUNK_SIZE)%CHUNK_SIZE;
    if(lx===0){ const c=chunks.get(getChunkKey(x-1,z)); if(c) c.rebuild(); }
    if(lx===CHUNK_SIZE-1){ const c=chunks.get(getChunkKey(x+1,z)); if(c) c.rebuild(); }
    if(lz===0){ const c=chunks.get(getChunkKey(x,z-1)); if(c) c.rebuild(); }
    if(lz===CHUNK_SIZE-1){ const c=chunks.get(getChunkKey(x,z+1)); if(c) c.rebuild(); }
  }

  spawn=new THREE.Vector3(WORLD_SX/2+0.5, 20, WORLD_SZ/2+0.5);
  for(let y=world.sy-1;y>=0;y--){ if(world.getBlock(Math.floor(spawn.x),y,Math.floor(spawn.z))!==0){ spawn.y=y+1.01; break; } }
  controls=new Controls(renderer.domElement);
  physics=new PlayerPhysics(world, spawn);
  if(gamemode==='creative') physics.fly=false;
  inventory=new Inventory();
  if(gamemode==='survival'){
    inventory.clear();
    inventory.addBlock(BLOCK.WOOD, 8); inventory.addBlock(BLOCK.DIRT, 16); inventory.addBlock(BLOCK.PLANKS, 8);
    inventory.addItem('stick', 4);
  }

  // UI refs
  const hotbarEl=document.getElementById('hotbar'), blockNameEl=document.getElementById('block-name');
  const chatLog=document.getElementById('chat-log'), chatWrap=document.getElementById('chat-input-wrap'), chatInput=document.getElementById('chat-input');
  const toastEl=document.getElementById('toast');
  let blockNameTimeout=null, toastTimeout=null;
  function showToast(msg){
    toastEl.textContent=msg; toastEl.style.opacity='1';
    clearTimeout(toastTimeout); toastTimeout=setTimeout(()=>toastEl.style.opacity='0',2000);
  }
  function logChat(msg, isCmd=false, isErr=false){
    const div=document.createElement('div');
    div.className='chat-msg'+(isCmd?' cmd':'')+(isErr?' err':'');
    div.innerHTML=msg;
    chatLog.appendChild(div);
    while(chatLog.children.length>6) chatLog.removeChild(chatLog.firstChild);
    setTimeout(()=>{ if(div.parentNode) div.remove(); }, 8000);
  }
  function showBlockName(){
    const def=BLOCKS[inventory.getSelectedBlock()];
    blockNameEl.innerHTML=`${def.name} • ${def.desc}`;
    blockNameEl.style.opacity='1';
    clearTimeout(blockNameTimeout); blockNameTimeout=setTimeout(()=>blockNameEl.style.opacity='0',1800);
  }
  function renderHotbar(){
    hotbarEl.innerHTML='';
    HOTBAR.forEach((id,i)=>{
      const def=BLOCKS[id];
      const div=document.createElement('div');
      div.className='hotbar-slot'+(i===inventory.selected?' active':'');
      const icon=getBlockIcon(id, 32);
      const count = gamemode==='survival' ? inventory.getCount(id) : '∞';
      div.innerHTML=`<div class="num">${i+1}</div><div class="icon" style="background-image:url(${icon})"></div><div>${def.name.split(' ')[0]}</div><div class="count">${count}</div>`;
      div.onclick=()=>{ inventory.select(i); renderHotbar(); showBlockName(); sfx.click(); };
      hotbarEl.appendChild(div);
    });
  }
  inventory.onChange=()=>{ renderHotbar(); };
  renderHotbar(); showBlockName();

  // Health UI
  function updateVitals(){
    document.getElementById('health-fill').style.width=(health.getHealthPercent()*100)+'%';
    document.getElementById('hunger-fill').style.width=(health.getHungerPercent()*100)+'%';
    document.getElementById('health-text').textContent=Math.ceil(health.health);
    document.getElementById('hunger-text').textContent=Math.ceil(health.hunger);
    document.getElementById('xp-text').textContent='LVL '+health.level;
  }
  health.onDamage=(amt,cause)=>{ sfx.hurt(); showToast(`💔 -${amt} HP ${cause? '('+cause+')':''}`); updateVitals(); };
  health.onDeath=()=>{ showToast('💀 Kamu mati! Respawn...'); sfx.explosion(); setTimeout(()=>{ physics.reset(spawn); health.reset(); updateVitals(); },800); };
  updateVitals();

  // Raycast
  function raycastVoxel(origin,dir,maxDist=6){
    let x=Math.floor(origin.x), y=Math.floor(origin.y), z=Math.floor(origin.z);
    const stepX=dir.x>0?1:-1, stepY=dir.y>0?1:-1, stepZ=dir.z>0?1:-1;
    const tDeltaX=dir.x!==0?Math.abs(1/dir.x):Infinity, tDeltaY=dir.y!==0?Math.abs(1/dir.y):Infinity, tDeltaZ=dir.z!==0?Math.abs(1/dir.z):Infinity;
    const fracX=origin.x-x, fracY=origin.y-y, fracZ=origin.z-z;
    let tMaxX=dir.x!==0?(dir.x>0?(1-fracX)*tDeltaX:fracX*tDeltaX):Infinity;
    let tMaxY=dir.y!==0?(dir.y>0?(1-fracY)*tDeltaY:fracY*tDeltaY):Infinity;
    let tMaxZ=dir.z!==0?(dir.z>0?(1-fracZ)*tDeltaZ:fracZ*tDeltaZ):Infinity;
    let t=0, face=[0,0,0];
    if(world.getBlock(x,y,z)!==0) return {x,y,z,face:[0,1,0],dist:0};
    while(t<=maxDist){
      if(tMaxX<tMaxY && tMaxX<tMaxZ){ x+=stepX; t=tMaxX; tMaxX+=tDeltaX; face=[-stepX,0,0]; }
      else if(tMaxY<tMaxZ){ y+=stepY; t=tMaxY; tMaxY+=tDeltaY; face=[0,-stepY,0]; }
      else { z+=stepZ; t=tMaxZ; tMaxZ+=tDeltaZ; face=[0,0,-stepZ]; }
      const id=world.getBlock(x,y,z);
      if(id!==0) return {x,y,z,face,dist:t,id};
    }
    return null;
  }
  function getTarget(){ const dir=new THREE.Vector3(); camera.getWorldDirection(dir); return raycastVoxel(camera.position.clone(), dir, 6); }

  // Highlight + Breaking progress
  const highlightGeo=new THREE.BoxGeometry(1.002,1.002,1.002);
  const highlightMat=new THREE.MeshBasicMaterial({color:0x000000, transparent:true, opacity:0.25});
  highlight=new THREE.Mesh(highlightGeo, highlightMat); highlight.visible=false; scene.add(highlight);

  function breakBlock(hit){
    const id=world.getBlock(hit.x,hit.y,hit.z);
    if(id===BLOCK.BEDROCK){ showToast('⛏ Bedrock tidak bisa dihancurkan!'); sfx.click(); return; }
    const def=BLOCKS[id];
    // TNT meledak
    if(id===BLOCK.TNT){
      world.setBlock(hit.x,hit.y,hit.z,0); rebuildChunkAt(hit.x,hit.z);
      particles.spawn(hit.x,hit.y,hit.z, 0xff2222, 30); sfx.explosion();
      // Hancurkan area 3x3x3
      for(let dx=-1;dx<=1;dx++) for(let dy=-1;dy<=1;dy++) for(let dz=-1;dz<=1;dz++){
        const nx=hit.x+dx, ny=hit.y+dy, nz=hit.z+dz;
        if(world.getBlock(nx,ny,nz)!==BLOCK.BEDROCK && world.getBlock(nx,ny,nz)!==0){
          world.setBlock(nx,ny,nz,0); rebuildChunkAt(nx,nz);
        }
      }
      health.damage(4,'TNT');
      showToast('💥 TNT Meledak!');
      return;
    }
    world.setBlock(hit.x,hit.y,hit.z,0); rebuildChunkAt(hit.x,hit.z);
    particles.spawn(hit.x,hit.y,hit.z, def.colors.side, 14);
    sfx.breakBlock();
    // Drop
    if(def.drop){
      // drop bisa blok atau item
      const dropKey = def.drop;
      // Tentukan warna drop
      const color = def.colors.side;
      drops.spawn(hit.x,hit.y,hit.z, dropKey, color);
      showToast(`+ ${def.drop} (dekati untuk ambil)`);
    }
    // Cek mob di sekitar
    if(mobs){
      const res=mobs.hitAt(hit.x,hit.y,hit.z);
      if(res==='pork'){ drops.spawn(hit.x,hit.y,hit.z,'pork',0xff9999); showToast('🐷 Pig mati! Drop Porkchop'); }
      else if(res==='hit'){ showToast('🐷 Pig kena! HP -5'); }
    }
    health.addXP(1);
    if(health.xp===0 && health.level>0) sfx.levelup();
    updateVitals();
  }

  function placeBlock(hit){
    const px=hit.x+hit.face[0], py=hit.y+hit.face[1], pz=hit.z+hit.face[2];
    if(world.getBlock(px,py,pz)!==0) return;
    const p=physics.pos; const hw=0.3;
    const overlap=(px+1>p.x-hw && px<p.x+hw && py+1>p.y && py<p.y+1.8 && pz+1>p.z-hw && pz<p.z+hw);
    if(overlap) return;
    const selected=inventory.getSelectedBlock();
    if(gamemode==='survival'){
      if(!inventory.consumeBlock(selected,1)){ showToast('❌ Blok habis! Break blok dulu / /give'); sfx.click(); return; }
    }
    world.setBlock(px,py,pz,selected); rebuildChunkAt(px,pz);
    particles.spawn(px,py,pz, BLOCKS[selected].colors.side, 6);
    sfx.place();
    renderHotbar();
  }

  // Mouse hold breaking
  let mouseDown=false, mouseButton=0;
  controls.onMouseDown=(e)=>{
    mouseDown=true; mouseButton=e.button;
    if(e.button===2){
      const hit=getTarget(); if(hit) placeBlock(hit);
    } else if(e.button===0){
      const hit=getTarget();
      if(hit){
        if(gamemode==='creative'){
          breakBlock(hit);
        } else {
          // Survival: mulai breaking dengan timer berdasarkan hardness
          breaking={x:hit.x,y:hit.y,z:hit.z,id:hit.id, start:performance.now()};
          const hardness=BLOCKS[hit.id].hardness;
          // Visual: ubah highlight jadi merah?
          highlightMat.color.setHex(0xff0000);
        }
      }
    }
  };
  controls.onMouseUp=()=>{
    mouseDown=false; breaking=null; highlightMat.color.setHex(0x000000);
  };

  // Drop pickup handler
  function onPickup(itemKey){
    sfx.pickup();
    // itemKey bisa 'dirt', 'coal', 'pork', dll atau block id string?
    // Di drops.spawn kita kirim drop string seperti 'dirt'
    // Mapping drop -> block/item
    const dropToBlock={ dirt:2, cobble:4, wood:5, sand:7, planks:8, brick:10, snow:11, coal:12, crafting:17, furnace:18, torch:19, tnt_item:20 };
    const dropToItem={ coal:'coal', pork:'pork', tnt_item:'tnt_item' };
    // Kalau drop adalah ore, dia sebenarnya item
    if(itemKey==='coal'){ inventory.addItem('coal',1); showToast('⛏ +1 Coal'); }
    else if(itemKey==='pork'){ inventory.addItem('pork',1); showToast('🍖 +1 Porkchop'); health.eat(4); }
    else if(itemKey==='tnt_item'){ inventory.addItem('tnt_item',1); showToast('+1 TNT'); }
    else if(itemKey==='iron_ingot'){ inventory.addItem('iron_ingot',1); showToast('+1 Iron'); }
    else if(itemKey==='gold_ingot'){ inventory.addItem('gold_ingot',1); showToast('+1 Gold'); }
    else if(itemKey==='diamond'){ inventory.addItem('diamond',1); showToast('💎 +1 Diamond!'); }
    else if(dropToBlock[itemKey]!==undefined){
      const bid=dropToBlock[itemKey];
      inventory.addBlock(bid,1);
      showToast(`+1 ${BLOCKS[bid].name}`);
    } else {
      // fallback: coba sebagai block name
      const bid=BLOCK_NAME_MAP[itemKey];
      if(bid!==undefined) inventory.addBlock(bid,1);
      else inventory.addItem(itemKey,1);
    }
    renderHotbar(); updateVitals();
    // Update inventory UI kalau terbuka
    if(invOpen) renderInventory();
  }

  // Commands
  cmdHandler=new CommandHandler({
    world, physics, inventory, health, dayNight, sfx, spawn,
    username:cfg.username,
    rebuildChunkAt,
    setGamemode:(m)=>{ gamemode=m; document.getElementById('player-label').textContent=`${cfg.username} • ${m} • 26.3`; renderHotbar(); showToast(`Gamemode -> ${m}`); },
    getGamemode:()=>gamemode,
    log:(msg,isCmd,isErr)=>logChat(msg,isCmd,isErr),
  });

  // Chat
  function openChat(){
    chatOpen=true; chatWrap.classList.remove('hidden'); chatInput.focus();
    controls.unlock();
  }
  function closeChat(){
    chatOpen=false; chatWrap.classList.add('hidden'); chatInput.value='';
    if(document.getElementById('game-ui').classList.contains('hidden')===false && !invOpen) controls.lock();
  }
  window.addEventListener('keydown', (e)=>{
    if(e.code==='KeyT' && !chatOpen && !invOpen && controls.isLocked){
      e.preventDefault(); openChat(); return;
    }
    if(e.code==='Slash' && !chatOpen && !invOpen && controls.isLocked){
      e.preventDefault(); openChat(); chatInput.value='/'; return;
    }
    if(e.code==='Enter' && chatOpen){
      const val=chatInput.value;
      closeChat();
      if(val.trim()){ logChat(val, true); cmdHandler.execute(val); sfx.command(); }
      return;
    }
    if(e.code==='Escape' && chatOpen){ closeChat(); return; }
    if(e.code==='KeyE' && !chatOpen){
      if(!invOpen){ openInventory(); } else { closeInventory(); }
      return;
    }
    if(e.code==='KeyM'){ sfx.setMuted(!sfx.muted); showToast(sfx.muted?'🔇 SFX Muted':'🔊 SFX ON'); return; }
    if(e.code==='KeyQ' && !chatOpen){
      // Drop selected block
      const sel=inventory.getSelectedBlock();
      if(gamemode==='survival'){
        if(inventory.consumeBlock(sel,1)){
          drops.spawn(Math.floor(physics.pos.x), Math.floor(physics.pos.y), Math.floor(physics.pos.z), BLOCKS[sel].drop||'dirt', BLOCKS[sel].colors.side);
          showToast(`Dropped ${BLOCKS[sel].name}`);
        }
      } else {
        drops.spawn(Math.floor(physics.pos.x), Math.floor(physics.pos.y), Math.floor(physics.pos.z), BLOCKS[sel].drop||'dirt', BLOCKS[sel].colors.side);
      }
      renderHotbar();
      return;
    }
    if(e.code.startsWith('Digit') && !chatOpen){
      const n=parseInt(e.code.replace('Digit','')); if(n>=1&&n<=9) inventory.select(n-1);
    }
    if(e.code==='KeyF' && !chatOpen){
      if(gamemode==='creative' || true){ physics.fly=!physics.fly; physics.vel.y=0; showToast(physics.fly?'✈ Fly ON':'Fly OFF'); }
      return;
    }
    if(e.code==='KeyR' && !chatOpen){ physics.reset(spawn); health.reset(); updateVitals(); return; }
  });

  // Inventory / Crafting UI
  const invModal=document.getElementById('inventory-modal');
  function openInventory(){
    invOpen=true; invModal.classList.remove('hidden'); controls.unlock(); renderInventory(); renderCraft();
  }
  function closeInventory(){
    invOpen=false; invModal.classList.add('hidden'); controls.lock();
  }
  document.getElementById('btn-close-inv').onclick=()=>closeInventory();
  function renderInventory(){
    const grid=document.getElementById('inv-grid'); grid.innerHTML='';
    const entries=inventory.getAllEntries();
    // Tambah juga semua blok untuk creative (bisa klik untuk ambil)
    const allBlocks=[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,17,18,19,20];
    if(gamemode==='creative'){
      allBlocks.forEach(id=>{
        const div=document.createElement('div'); div.className='inv-slot';
        div.innerHTML=`<div class="icon" style="background-image:url(${getBlockIcon(id,32)})"></div><div class="name">${BLOCKS[id].name}</div><div class="count">∞</div>`;
        div.onclick=()=>{
          // Set hotbar selected ke blok ini (ganti slot terpilih)
          HOTBAR[inventory.selected]=id; inventory.counts.set(id,64); renderHotbar(); showToast(`Hotbar -> ${BLOCKS[id].name}`); sfx.click();
        };
        grid.appendChild(div);
      });
    }
    entries.forEach(en=>{
      const div=document.createElement('div'); div.className='inv-slot';
      if(en.type==='block'){
        div.innerHTML=`<div class="icon" style="background-image:url(${getBlockIcon(en.id,32)})"></div><div class="name">${BLOCKS[en.id].name}</div><div class="count">x${en.count}</div>`;
        div.onclick=()=>{ HOTBAR[inventory.selected]=en.id; renderHotbar(); showToast(`Hotbar -> ${BLOCKS[en.id].name}`); };
      } else {
        const item=ITEMS[en.id]||{name:en.id};
        div.innerHTML=`<div class="icon" style="background-image:url(${getItemIcon(en.id,32)})"></div><div class="name">${item.name}</div><div class="count">x${en.count}</div>`;
        div.onclick=()=>{
          if(en.id==='pork'){ health.eat(4); inventory.items.set(en.id, Math.max(0,en.count-1)); sfx.eat(); showToast('🍖 Makan Porkchop +4 HP'); updateVitals(); renderInventory(); }
          else showToast(`${item.name}: ${item.desc||''}`);
        };
      }
      grid.appendChild(div);
    });
    if(entries.length===0 && gamemode!=='creative'){
      grid.innerHTML='<p style="grid-column:1/-1;opacity:.7;font-size:12px">Inventory kosong. Break blok untuk dapet item, atau /give diamond 64</p>';
    }
  }
  function renderCraft(){
    const cg=document.getElementById('craft-grid'); cg.innerHTML='';
    craftSlots.forEach((slot,i)=>{
      const div=document.createElement('div'); div.className='craft-slot'+(slot?' filled':'');
      div.textContent=slot?slot:'+';
      div.onclick=()=>{
        // Cycle: klik untuk isi dari inventory pertama yang ada, klik lagi untuk kosongkan
        if(craftSlots[i]){ craftSlots[i]=null; }
        else {
          // Ambil item pertama dari inventory
          const entries=inventory.getAllEntries();
          if(entries.length===0){ showToast('Inventory kosong untuk crafting'); return; }
          // Pilih wood/planks/coal dll yang relevan
          const candidates=entries.filter(e=>['wood','planks','cobble','coal','sand'].includes(e.id) || (e.type==='block' && [5,8,4,12,7].includes(e.id)));
          const pick=candidates[0]||entries[0];
          if(pick.type==='block'){
            const map={5:'wood',8:'planks',4:'cobble',7:'sand',2:'dirt',12:'coal'};
            craftSlots[i]=map[pick.id]||('block_'+pick.id);
          } else craftSlots[i]=pick.id;
        }
        renderCraft();
      };
      cg.appendChild(div);
    });
    const recipe=findRecipe(craftSlots);
    const resEl=document.getElementById('craft-result');
    if(recipe){ resEl.textContent=`${recipe.output.name} x${recipe.output.count} - ${recipe.desc}`; }
    else resEl.textContent='- (coba isi Wood / Planks / Coal+Stick)';
  }
  document.getElementById('btn-craft').onclick=()=>{
    const recipe=findRecipe(craftSlots);
    if(!recipe){ showToast('❌ Resep tidak cocok'); return; }
    // Konsumsi: kurangi dari inventory (simplifikasi: kurangi counts)
    // Untuk demo, tidak kurangi ketat, langsung beri hasil
    if(recipe.output.type==='block') inventory.addBlock(recipe.output.id, recipe.output.count);
    else inventory.addItem(recipe.output.id, recipe.output.count);
    craftSlots=[null,null,null,null];
    sfx.craft(); showToast(`✅ Crafted ${recipe.output.name} x${recipe.output.count}`);
    renderCraft(); renderInventory(); renderHotbar();
  };

  // Overlay / Buttons
  const overlay=document.getElementById('overlay');
  document.getElementById('btn-help').onclick=()=>document.getElementById('help-modal').classList.remove('hidden');
  document.getElementById('btn-close-help').onclick=()=>document.getElementById('help-modal').classList.add('hidden');
  document.getElementById('btn-respawn').onclick=()=>{ physics.reset(spawn); health.reset(); updateVitals(); };
  document.getElementById('btn-exit').onclick=()=>{ controls.unlock(); document.getElementById('game-ui').classList.add('hidden'); document.getElementById('launcher').style.display='flex'; const btn=document.getElementById('btn-launch'); btn.disabled=false; btn.textContent='▶ PLAY OFFLINE - FULL SYSTEM'; document.getElementById('launch-progress').classList.add('hidden'); document.getElementById('progress-fill').style.width='0%'; };
  document.getElementById('btn-play').onclick=()=>controls.lock();
  controls.onLockChange=(locked)=>{ overlay.style.display=locked?'none':'flex'; if(!locked) highlight.visible=false; };

  window.addEventListener('contextmenu', e=>e.preventDefault());

  // Loop
  const statsEl=document.getElementById('stats'), timeLabel=document.getElementById('time-label');
  let last=performance.now(), fpsAcc=0, fpsCount=0, fps=0, hungerTimer=0, stepTimer=0;
  const clock=new THREE.Clock();
  function animate(){
    requestAnimationFrame(animate);
    const dt=Math.min(clock.getDelta(),0.05);
    const now=performance.now(); fpsAcc+=now-last; fpsCount++; last=now;
    if(fpsAcc>=500){ fps=Math.round(fpsCount*1000/fpsAcc); fpsAcc=0; fpsCount=0; }

    dayNight.update(dt);
    sky.setTimeColor(dayNight.time);
    sky.update(dt);
    // Sun intensity
    const sunI=dayNight.getSunIntensity();
    lighting.sun.intensity=sunI*1.35; lighting.hemi.intensity=0.4+sunI*0.55;

    if(controls.isLocked && !chatOpen && !invOpen){
      const move=controls.getMove();
      const prevY=physics.pos.y;
      physics.update(dt, move, controls.yaw);
      camera.position.set(physics.pos.x, physics.pos.y+physics.eye, physics.pos.z);
      camera.rotation.set(controls.pitch, controls.yaw, 0);

      // Fall damage
      if(physics.onGround && physics.fellDistance>4 && !physics.fly){
        const dmg=Math.floor((physics.fellDistance-3)*1.5);
        if(dmg>0 && gamemode==='survival'){ health.damage(dmg,'jatuh'); }
        physics.fellDistance=0;
      }
      if(physics.onGround) physics.fellDistance=0;

      // Step SFX + Hunger drain
      if((move.forward!==0||move.right!==0) && physics.onGround){
        stepTimer+=dt;
        if(stepTimer>0.35){ sfx.step(); stepTimer=0; hungerTimer+=dt; if(hungerTimer>8){ health.drainHunger(1); hungerTimer=0; updateVitals(); } }
      }

      // Breaking hold (Survival)
      if(mouseDown && mouseButton===0 && breaking){
        const elapsed=(performance.now()-breaking.start)/1000;
        const hardness=BLOCKS[breaking.id].hardness;
        const progress=elapsed/hardness;
        // Update highlight scale sebagai progress
        highlight.scale.setScalar(1+Math.sin(progress*20)*0.02);
        if(progress>=1){
          const hit={x:breaking.x,y:breaking.y,z:breaking.z};
          breaking=null; highlightMat.color.setHex(0x000000);
          breakBlock(hit);
        }
      } else if(mouseDown && mouseButton===0 && gamemode==='creative'){
        // Creative: hold to break terus
        const hit=getTarget();
        if(hit && Math.random()<0.2) breakBlock(hit);
      }

      // Highlight
      const hit=getTarget();
      if(hit){ highlight.visible=true; highlight.position.set(hit.x+0.5,hit.y+0.5,hit.z+0.5); }
      else highlight.visible=false;

      statsEl.textContent=`FPS: ${fps} • XYZ: ${formatXYZ(physics.pos)} • Blocks: ${world.countSolid()} • Fly: ${physics.fly?'ON':'OFF'} • Mode: ${gamemode}`;
      timeLabel.textContent=dayNight.getLabel();
    }

    particles.update(dt);
    drops.update(dt, physics.pos, onPickup);
    if(mobs) mobs.update(dt, physics.pos);

    renderer.render(scene,camera);
  }
  animate();
  window.addEventListener('resize', ()=>{
    camera.aspect=window.innerWidth/window.innerHeight; camera.updateProjectionMatrix(); renderer.setSize(window.innerWidth, window.innerHeight);
  });
  logChat('Selamat datang di Horizon Web V3! Ketik <b>/help</b> untuk commands. Tekan <b>E</b> untuk inventory, <b>T</b> untuk chat.', true);
  console.log('%c HORIZON WEB V3 - Full System ','background:#7CFC00;color:#000;font-weight:bold;padding:4px 8px');
}
