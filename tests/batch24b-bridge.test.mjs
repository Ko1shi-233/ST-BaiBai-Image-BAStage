import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

// Run the shipped JS, including the upstream parser, store, generation state, native
// message editor, and Vue render functions. Stub only the host, backend and file I/O.
const source = readFileSync(new URL('../dist/index.js',import.meta.url),'utf8');
const manifest = JSON.parse(readFileSync(new URL('../manifest.json',import.meta.url)));
const script = new vm.Script(source.replaceAll('import.meta.url',JSON.stringify('https://localhost/dist/index.js')));
const at = {chatId:'chat',messageId:0,swipeId:0};
const stale = {code:'stale_ref'};
const fields = {tag:'river',nl:'a river',negative:'fog',characters:[{name:'A',tag:'hat',nl:'a hat'}],size:'landscape'};
const clone = x => JSON.parse(JSON.stringify(x));
function fixture(message,real = false) {
  const text = 'First.\r\n\r\nSecond.';
  const msg = message ?? {mes:text,swipes:[text,'Other'],swipe_id:0,swipe_info:[{extra:{other:true}},{extra:{x:2}}],extra:{keep:1}};
  const saved = [], events = [], removed = [], calls = [], warnings = [], hostEvents = [], progress = [];
  const ctx = {chat:[msg],chatMetadata:{},getCurrentChatId:()=>'chat',
    saveChat:async()=>{saved.push(clone(msg));},eventTypes:{MESSAGE_EDITED:'edit',MESSAGE_UPDATED:'update'},
    eventSource:{emit:async (type,id)=>hostEvents.push([type,id])}};
  let revoked=0, uploads=0;
  const output = () => ({result:{revoke(){revoked++;}},meta:{model:'test'}});
  const world = vm.createContext({console:{log(){},debug(){},warn(...args){warnings.push(args);},error:console.error},
    $:()=>{},queueMicrotask,CustomEvent:globalThis.CustomEvent ?? class {},window:{dispatchEvent:()=>true,SillyTavern:{getContext:()=>ctx}},navigator:{userAgent:'test'},setTimeout,clearTimeout,
    URL,URLSearchParams,AbortController,DOMException,structuredClone,TextEncoder,btoa,clearInterval,setInterval,
    toastr:{success(){},warning(){},error(...args){warnings.push(args);}}});
  script.runInContext(world);
  world.document = {querySelector:()=>null,getElementById:()=>null};
  world.backend = async (args,signal,hooks) => {
    calls.push(clone(args)); hooks.onStart(); hooks.onQueue(2); hooks.onRetry(null); return output();
  };
  world.upload = async () => {
    const genId='g'+(++uploads);
    return {path:'/user/images/'+genId+'.png',genId,createdAt:uploads};
  };
  world.erase = async path=>removed.push(path);
  if (!real) vm.runInContext('lv=(...args)=>backend(...args)',world);
  vm.runInContext('Ig=(...args)=>upload(...args);Ir=erase;RV();',world);
  const native = vm.runInContext('({bridge:baFloor,editor:kD,card:tV,cancel:dd,key:Zg})',world);
  const api=world.BAStageBaiBai, off=api.subscribeFloor(e=>events.push(e));
  const ensure=(paragraph=1,provided=fields)=>api.ensurePlaceholder({...at,paragraph,fields:provided});
  const floor=()=>api.getFloor(at);
  const generate=ref=>api.generateSlot(ref,{redraw:true,onProgress:p=>progress.push(p)});
  const props=(seq=0)=>{
    const slot=floor().slots[seq];
    return {...at,...slot.fields,kind:'illustration',layout:null,prompt:slot.fields.tag,seq,
      tag:msg.mes.match(/<bbi_image>[\s\S]*?<\/bbi_image>/gi)[seq],history:slot.history,
      selectedGenerationId:slot.selectedGenerationId,staleEntry:null};
  };
  return {api,world,native,msg,ctx,saved,events,hostEvents,progress,warnings,removed,calls,output,off,
    ensure,floor,generate,props,revoked:()=>revoked,uploads:()=>uploads};
}

test('version and both public APIs load from the release bundle',async()=>{
  const {api,world,ctx}=fixture(), upstream=world.STBaiBaiImage;
  assert.equal(manifest.version,'0.3.10-bastage.3');
  assert.equal(manifest.js,'dist/index.js?ver='+manifest.version);
  assert.equal(upstream.pluginVersion,manifest.version);
  assert.equal(upstream.apiVersion,1);
  for(const name of ['getBackendStatus','getCharacters','generate','subscribe']) assert.equal(typeof upstream[name],'function');
  assert.equal(api.version,manifest.version);
  assert.equal(api.floorApiVersion,1);
  const changes=[];
  const unsubscribe=upstream.subscribe(e=>changes.push(e));
  assert.equal(api.upsertChatCharacter({name:'A',tag:'first'}),true);
  api.archiveMissing([{name:'A',tag:'changed'},{name:'B',tag:'next'}]);
  await new Promise(resolve=>setImmediate(resolve));
  unsubscribe();
  assert.ok(changes.length);
  assert.equal(upstream.getCharacters().characters.length,2);
  assert.match(JSON.stringify(ctx.chatMetadata),/first/);
  assert.doesNotMatch(JSON.stringify(ctx.chatMetadata),/changed/);
  assert.equal(api.openPromptEditor({}, {signal:AbortSignal.abort()}),null);
});

test('paragraph insertion is idempotent, preserves swipe, persists and invalidates external edits',async()=>{
  const f=fixture(), a=await f.ensure();
  assert.equal(a.slot.status,'pending');
  assert.deepEqual(clone(a.slot.fields),fields);
  assert.ok(f.msg.mes.startsWith('First.\r\n\r\nSecond.\r\n<bbi_image>'));
  assert.equal(f.msg.swipes[0],f.msg.mes);
  assert.equal(f.msg.swipes[1],'Other');
  assert.deepEqual(f.hostEvents,[['edit',0],['update',0]]);
  assert.equal((await f.ensure('Second.',{tag:'ignored'})).slot.promptHash,a.slot.promptHash);
  assert.equal(f.saved.length,1);
  assert.equal(f.events[0].type,'prompt-update');
  await assert.rejects(f.ensure(0,{tag:'<bbi_image>bad</bbi_image>'}),{code:'invalid_args'});
  f.msg.mes='edit '+f.msg.mes;
  await assert.rejects(f.generate(a.ref),stale);
  await assert.rejects(f.api.updateSlotPrompt(a.ref,{tag:'x'}),stale);
  const b=f.floor().slots[0].ref;
  f.ctx.chat[0]=clone(f.msg);
  await assert.rejects(f.api.selectSlotVersion(b,'any'),stale);
  await assert.rejects(f.api.deleteSlotImage(b,'any'),stale);
  assert.equal(f.saved.length,1);
});

test('redraw, progress, persistent selection, native paging and last-image deletion',async()=>{
  const f=fixture();
  const a=await f.ensure(), b=await f.generate(a.ref);
  assert.equal(b.slot.selectedGenerationId,'g1');
  assert.equal(b.slot.status,'ready');
  assert.deepEqual(Object.keys(b.slot.history[0]).sort(),['createdAt','generationId','path','prompt','status']);
  assert.equal(f.calls[0].prompt,'river');
  assert.equal(f.events.find(e=>e.type==='start').snapshot.slots[0].status,'generating');
  assert.ok(f.progress.some(p=>p.ahead===2));
  await f.api.generateSlot(b.ref,{});
  assert.equal(f.calls.length,1);
  const c=await f.generate(b.ref);
  await assert.rejects(f.api.deleteSlotImage(b.ref,'g1'),stale);
  const d=await f.api.selectSlotVersion(c.ref,'g1');
  assert.equal(d.slot.selectedGenerationId,'g1');
  assert.equal(f.msg.swipe_info[0].extra.other,true);
  assert.equal(f.msg.swipe_info[0].extra.bbiFloor[0][0][a.slot.promptHash].selectedGenerationId,'g1');
  assert.equal(f.msg.extra.keep,1);
  assert.equal(f.msg.swipe_info[1].extra.x,2);
  const reload=fixture(clone(f.saved.at(-1)));
  assert.equal(reload.floor().slots[0].selectedGenerationId,'g1');
  const props=reload.props();
  const render=reload.native.card.setup(props), tree=render(props,[]);
  const find=node=>{
    if (node?.props?.class==='bbi-figure__pager-btn' && !node.props.disabled) return node;
    if (Array.isArray(node?.children)) return node.children.map(find).find(Boolean);
  };
  const next=find(tree);
  assert.ok(next,'native pager rendered');
  await next.props.onClick();
  assert.equal(reload.floor().slots[0].selectedGenerationId,'g2');
  assert.equal(reload.events.at(-1).type,'version-select');
  const e=await f.api.deleteSlotImage(d.ref,'g2');
  assert.equal(e.slot.selectedGenerationId,'g1');
  const last=await f.api.deleteSlotImage(e.ref,'g1');
  assert.equal(last.slot.status,'pending');
  assert.equal(last.slot.selectedGenerationId,null);
  assert.equal(last.slot.history.length,0);
  assert.equal(f.msg.mes,f.saved[0].mes);
  assert.deepEqual(f.removed,['/user/images/g2.png','/user/images/g1.png']);
  assert.equal(f.revoked(),2);
  assert.deepEqual(f.events.filter(e=>e.type!=='progress').map(e=>e.type),['prompt-update','start','complete','start','complete','version-select','image-delete','image-delete']);
});

test('same-hash sibling slots and unrelated swipe histories survive insert, concurrent draw and delete',async()=>{
  const f=fixture(), a=await f.ensure(), b=await f.generate(a.ref), c=await f.generate(b.ref);
  await f.api.selectSlotVersion(c.ref,'g1');
  f.msg.extra.bbiImage[1]={old:[{generationId:'keep',path:'/elsewhere'}]};
  const inserted=await f.ensure(0);
  assert.equal(inserted.slotSeq,0);
  assert.equal(inserted.slot.history.length,0);
  assert.equal(inserted.slots[1].selectedGenerationId,'g1');
  assert.equal(inserted.slots[1].promptHash,inserted.slot.promptHash);
  await Promise.all(inserted.slots.map(s=>f.generate(s.ref)));
  const floor=f.floor();
  assert.deepEqual(Array.from(floor.slots,s=>s.history.length),[1,3]);
  await assert.rejects(f.api.deleteSlotImage(floor.slots[0].ref,'g1'),{code:'invalid_args'});
  await f.api.deleteSlotImage(floor.slots[1].ref,'g1');
  assert.deepEqual(Array.from(f.floor().slots,s=>s.history.length),[1,2]);
  assert.equal(f.msg.extra.bbiImage[1].old[0].generationId,'keep');
});

test('prompt edits retain old buckets, regenerate against the new tag and restore old history',async()=>{
  const f=fixture({mes:'One',extra:{}}), a=await f.ensure(0), b=await f.generate(a.ref);
  const c=await f.api.updateSlotPrompt(b.ref,{prompt:'beach'},{regenerate:true});
  assert.equal(f.calls[1].prompt,'beach');
  assert.equal(c.slot.fields.nl,fields.nl);
  assert.equal(c.slot.selectedGenerationId,'g2');
  assert.equal(f.msg.extra.bbiImage[0][b.slot.promptHash][0].generationId,'g1');
  const d=await f.api.updateSlotPrompt(c.ref,fields,{});
  assert.equal(d.slot.selectedGenerationId,'g1');
  const p=f.props();
  assert.ok(await f.native.editor({...at,seq:0,rawTag:p.tag},{...fields,tag:'native'},false));
  assert.equal(f.events.at(-1).type,'prompt-update');
  assert.equal(f.floor().slots[0].fields.tag,'native');
  await f.native.bridge.drawCard(f.props());
  assert.equal(f.events.at(-1).type,'complete');
  const slot=f.floor().slots[0];
  await f.native.bridge.removeCard(slot.ref,slot.history[0]);
  assert.equal(f.events.at(-1).type,'image-delete');
  assert.equal(f.floor().slots[0].status,'pending');
  assert.equal(f.msg.extra.bbiImage[0][b.slot.promptHash].length,1);
});

test('swipe change during generation discards result before uploading',async()=>{
  const f=fixture(), a=await f.ensure();
  f.world.backend=async()=>{f.msg.swipe_id=1;return f.output();};
  await assert.rejects(f.generate(a.ref),stale);
  assert.equal(f.uploads(),0);
  assert.equal(f.revoked(),1);
  assert.equal(f.saved.length,1);
  assert.equal(f.events.at(-1).type,'cancel');
});

test('late upload cannot write to a different chat or a changed floor',async()=>{
  for(const change of [f=>{f.ctx.getCurrentChatId=()=>'new';},f=>{f.msg.mes+=' edit';},f=>{f.ctx.chat[0]=clone(f.msg);}]) {
    const f=fixture(), a=await f.ensure(), upload=f.world.upload;
    f.world.upload=async()=>{change(f);return upload();};
    await assert.rejects(f.generate(a.ref),stale);
    assert.equal(f.saved.length,1);
    assert.equal(f.msg.extra.bbiImage,undefined);
    assert.deepEqual(f.removed,['/user/images/g1.png']);
    assert.equal(f.revoked(),1);
  }
});

test('failed saves roll back metadata, text and swipe backups before retry',async()=>{
  const f=fixture(), a=await f.ensure(), b=await f.generate(a.ref), before=clone(f.msg);
  f.ctx.saveChat=async()=>{throw Error('disk full');};
  await assert.rejects(f.api.deleteSlotImage(b.ref,'g1'),/disk full/);
  assert.deepEqual(clone(f.msg),before);
  assert.deepEqual(f.removed,[]);
  await assert.rejects(f.api.updateSlotPrompt(b.ref,{tag:'new'}),/disk full/);
  assert.deepEqual(clone(f.msg),before);
  await assert.rejects(f.generate(b.ref),/disk full/);
  assert.deepEqual(clone(f.msg),before);
  assert.equal(f.events.at(-1).type,'fail');
  assert.equal(f.floor().slots[0].error,'disk full');
});

test('failure, retry, abort, unsubscribe and native cancel leave no hanging jobs',async()=>{
  const f=fixture(), a=await f.ensure();
  f.world.backend=async()=>{throw Error('backend error');};
  await assert.rejects(f.generate(a.ref),/backend error/);
  assert.equal(f.floor().slots[0].status,'error');
  assert.equal(f.events.at(-1).type,'fail');
  f.world.backend=async(_,signal)=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason)));
  const controller=new AbortController();
  const task=f.api.generateSlot(a.ref,{signal:controller.signal});
  await assert.rejects(f.generate(a.ref),{code:'invalid_args'});
  controller.abort();
  await assert.rejects(task,{name:'AbortError'});
  assert.equal(f.floor().slots[0].status,'pending');
  assert.equal(f.events.at(-1).type,'cancel');
  const native=f.native.bridge.drawCard(f.props());
  f.native.cancel(f.native.key(at.chatId,0,0,0));
  await native;
  assert.equal(f.events.filter(e=>e.type==='cancel').length,2);
  f.off();
  const length=f.events.length;
  await f.api.updateSlotPrompt(a.ref,{tag:'after'});
  assert.equal(f.events.length,length);
});


test('a concurrent native rewrite cancels the old request even if the backend ignores abort',async()=>{
  const f=fixture(), a=await f.ensure(), p=f.props();
  const gate=Promise.withResolvers();
  f.world.backend=()=>gate.promise;
  const task=f.generate(a.ref);
  assert.equal(f.floor().slots[0].status,'generating');
  assert.ok(await f.native.editor({...at,seq:0,rawTag:p.tag},{...fields,tag:'revised'},false));
  gate.resolve(f.output());
  await assert.rejects(task,stale);
  assert.equal(f.uploads(),0);
  assert.equal(f.floor().slots[0].fields.tag,'revised');
  assert.equal(f.floor().slots[0].status,'pending');
  assert.equal(f.events.at(-1).type,'cancel');
});

test('stale requests queued behind another save are checked again before mutation',async()=>{
  const f=fixture(), a=await f.ensure(), b=await f.generate(a.ref), c=await f.generate(b.ref);
  const chosen=f.api.selectSlotVersion(c.ref,'g1');
  const outdated=f.api.deleteSlotImage(c.ref,'g2');
  const [first,second]=await Promise.allSettled([chosen,outdated]);
  assert.equal(first.status,'fulfilled');
  assert.equal(second.reason.code,'stale_ref');
  assert.equal(f.floor().slots[0].history.length,2);
  assert.equal(f.floor().slots[0].selectedGenerationId,'g1');
  assert.deepEqual(f.removed,[]);
});

test('an upload aborted before metadata commit is discarded, leaving the previous version selected',async()=>{
  const f=fixture(), a=await f.ensure(), b=await f.generate(a.ref), upload=f.world.upload;
  const aborter=new AbortController();
  f.world.upload=async()=>{aborter.abort();return upload();};
  await assert.rejects(f.api.generateSlot(b.ref,{redraw:true,signal:aborter.signal}),{name:'AbortError'});
  assert.equal(f.floor().slots[0].selectedGenerationId,'g1');
  assert.equal(f.floor().slots[0].history.length,1);
  assert.deepEqual(f.removed,['/user/images/g2.png']);
  assert.equal(f.events.at(-1).type,'cancel');
});

// Keep the actual admission gate, payload builder, dispatch, retry loop and
// history functions in these tests. Only the network and zip decoder are fake.
function liveFixture() {
  const f=fixture(undefined,true);
  f.world.console.info=()=>{};
  f.ctx.eventSource.on=()=>{};
  f.ctx.eventSource.off=()=>{};
  f.run=code=>vm.runInContext(code,f.world);
  f.run('y.defaultBackend="nai";y.nai.endpoints=[Sa("fixture")];kc=()=>0;h_=()=>({base64:"AA==",filename:"a.png"})');
  f.active=()=>clone(f.api.getActiveRequests());
  f.response=()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(0)});
  f.world.fetch=async()=>f.response();
  f.publicImage=(options={})=>f.world.STBaiBaiImage.generate({prompt:'river',save:false,seed:1},options);
  return f;
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));

test('native and public images begin after admission, finish before upload, and survive history clear',async()=>{
  const f=liveFixture(), events=[], gates=[Promise.withResolvers(),Promise.withResolvers()];
  const off=f.api.subscribeActiveRequests(rows=>events.push(clone(rows)));
  const upload=Promise.withResolvers(), save=f.world.upload;
  f.world.upload=async(...args)=>{await upload.promise;return save(...args);};
  let sent=0;
  f.world.fetch=()=>gates[sent++].promise;
  const slot=await f.ensure();assert.deepEqual(events,[]);
  const task=f.native.bridge.drawCard(f.props());
  const next=f.publicImage({scope:{...at,slotSeq:1,promptHash:'second'}});
  await flush();assert.equal(sent,1);
  const [first]=f.active();assert.ok(Number.isFinite(first.startedAt));
  assert.deepEqual(f.active(),[{requestId:first.requestId,kind:'image',startedAt:first.startedAt,...at,
    slotSeq:0,promptHash:slot.slot.promptHash}]);
  f.api.getActiveRequests()[0].messageId=123;
  f.run('Bf()');assert.deepEqual(f.active(),[first]);
  gates[0].resolve(f.response());await flush();
  assert.equal(sent,2);const [second]=f.active();assert.equal(second.promptHash,'second');
  assert.notEqual(second.requestId,first.requestId);assert.equal(second.slotSeq,1);
  gates[1].resolve(f.response());await next;
  assert.deepEqual(f.active(),[]);assert.equal(f.uploads(),0);
  upload.resolve();await task;assert.equal(f.uploads(),1);
  assert.deepEqual(events,[[first],[],[second],[]]);off();off();
  f.world.fetch=async()=>f.response();
  await f.publicImage();assert.equal(events.length,4);
});

test('queued cancellation has no event, in-flight abort is immediate even when fetch ignores it',async()=>{
  const f=liveFixture(), gate=Promise.withResolvers(), events=[];
  const slot=await f.ensure(),ctrl=new AbortController(),queued=new AbortController();
  f.api.subscribeActiveRequests(rows=>events.push(rows.length));
  f.world.fetch=()=>gate.promise;
  const task=f.api.generateSlot(slot.ref,{signal:ctrl.signal});await flush();
  const waiting=f.publicImage({signal:queued.signal});queued.abort();await assert.rejects(waiting);
  assert.deepEqual(events,[1]);ctrl.abort();assert.deepEqual(events,[1,0]);
  gate.resolve(f.response());await assert.rejects(task,{name:'AbortError'});
  assert.deepEqual(events,[1,0]);assert.equal(f.uploads(),0);
});

test('invalid configuration and a rejected request create no phantom jobs; retry backoff is idle',async()=>{
  const f=liveFixture(), events=[], delay=Promise.withResolvers();
  f.api.subscribeActiveRequests(rows=>events.push(clone(rows)));
  await assert.rejects(f.world.STBaiBaiImage.generate({prompt:''}));assert.deepEqual(events,[]);
  f.world.pause=()=>delay.promise;f.run('db=pause');
  let count=0;
  f.world.fetch=async()=>{if (!count++) throw f.run('new TypeError("offline")');throw Error('backend failed');};
  const task=f.publicImage();await flush();assert.equal(count,1);assert.deepEqual(f.active(),[]);
  delay.resolve();await assert.rejects(task,/backend failed/);assert.deepEqual(f.active(),[]);
  assert.deepEqual(events.map(a=>a.length),[1,0,1,0]);
  assert.equal(events[0][0].messageId,null);assert.notEqual(events[0][0].requestId,events[2][0].requestId);
});

test('native selection, automatic TAG and slot rewrites are scoped at LLM dispatch and cancelled immediately',async()=>{
  const f=liveFixture(), slot=await f.ensure();
  f.run('y.enabled=true;y.autoTag.enabled=true;y.autoTag.retryCount=0;ju=()=>null;Lg=()=>({mode:"independent"});mR=async()=>[{role:"user",content:"request"}]');
  const events=[];f.api.subscribeActiveRequests(rows=>events.push(clone(rows)));
  for (const [code,kind] of [['Sl(0,{replace:true})','tag'],['ZR(0,{lines:[xl(Oe().chat[0].mes,[]).segments[0].sourceLine]})','tag'],['eL(0,0)','llm']]) {
    const gate=Promise.withResolvers();f.ctx.generateRaw=()=>gate.promise;
    const task=f.run(code);await flush();const [row]=f.active();
    assert.equal(row?.kind,kind,code+' '+JSON.stringify(f.warnings));
    assert.deepEqual(f.active(),[{...at,kind,requestId:row.requestId,startedAt:row.startedAt,
      slotSeq:kind==='llm'?0:null,promptHash:kind==='llm'?slot.slot.promptHash:null}]);
    f.run('nv(0)');assert.deepEqual(f.active(),[]);gate.resolve('ignored');await task;
  }
  assert.deepEqual(events.map(rows=>rows.length),[1,0,1,0,1,0]);
});

test('main, secondary and preset LLMs release on reject, completion, abort or cleanup',async()=>{
  const f=liveFixture(), result=Promise.withResolvers(), events=[];
  f.api.subscribeActiveRequests(rows=>{if(rows.length) rows[0].kind='modified';throw Error('listener');});
  f.api.subscribeActiveRequests(rows=>events.push(clone(rows)));
  f.ctx.generateRaw=()=>result.promise;
  f.ctx.getRequestHeaders=()=>({});
  f.world.fetch=async()=>({ok:true,json:async()=>({choices:[{message:{content:'ok'}}]})});
  const main=f.run('Zu([{role:"user",content:"main"}])');
  const channel=f.run('Qu({url:"https://test.invalid",model:"test"},[{role:"user",content:"secondary"}])');
  assert.deepEqual(f.active().map(row=>row.kind),['llm','llm']);
  f.run('Bf()');assert.equal(await channel,'ok');assert.equal(f.active().length,1);
  result.reject(Error('no response'));await assert.rejects(main,/no response/);assert.deepEqual(f.active(),[]);
  const preset=Promise.withResolvers();f.world.TavernHelper={generate:()=>preset.promise};
  const task=f.run('$x("preset")');assert.equal(f.active().length,1);
  f.run('DR()');assert.deepEqual(f.active(),[]);preset.resolve('answer');await task;
  assert.deepEqual(events.map(rows=>rows.length),[1,2,1,0,1,0]);
  assert.ok(f.warnings.some(args=>String(args[0]).includes('listener')));
});

test('ComfyUI confirmed remote queue suspends the clock until the workflow starts',async()=>{
  const f=liveFixture(), rows=[], pending=Promise.withResolvers(), running=Promise.withResolvers();
  f.api.subscribeActiveRequests(value=>rows.push(clone(value)));
  f.run('y.defaultBackend="comfyui";pd=()=>({configured:true,backend:"comfyui",model:"test"});Ic=()=>({url:"https://test.invalid",mode:"custom"});N0=()=>({});L0=()=>waitForPoll()');
  let polls=0;
  f.world.waitForPoll=()=>++polls===1?pending.promise:running.promise;
  f.world.fetch=async url=>{
    if(url.endsWith('/prompt'))return {ok:true,json:async()=>({prompt_id:'p'})};
    if(url.endsWith('/queue'))return {ok:true,json:async()=>({queue_running:polls?[[1,'p']]:[],queue_pending:polls?[]:[[1,'p']]})};
    if(url.endsWith('/history/p'))return {ok:true,json:async()=>polls<2?{}:{p:{outputs:{1:{images:[{filename:'done.png'}]}}}}};
    if(url.includes('/view?'))return {ok:true,blob:async()=>new Blob(['image'],{type:'image/png'})};
    if(url.startsWith('blob:'))return {ok:true,blob:async()=>new Blob(['image'])};
    throw Error(url);
  };
  const task=f.publicImage({scope:at});await flush();assert.equal(polls,1);assert.deepEqual(f.active(),[]);
  pending.resolve();await flush();assert.equal(f.active().length,1);running.resolve();await task;
  assert.deepEqual(rows.map(r=>r.length),[1,0,1,0]);assert.equal(rows[0][0].requestId,rows[2][0].requestId);
});
