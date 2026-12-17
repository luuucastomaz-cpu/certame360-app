/* ECOMONIT v1 — monitoramento de obras de saneamento por trecho, com prova de campo.
   Módulo-produto sobre a base Certame360. Multiempresa: tudo é gravado com empresa_id e as regras
   vêm da parametrização da empresa (evento "config"), nada de regra cravada para uma companhia.
   Dados: registro de eventos somente-inserção (tabela ecomonit_eventos), cada evento com hash SHA-256
   encadeado ao anterior. O estado (obras, trechos, provas, medições) é reconstruído a partir dos eventos.
   Sem a tabela no servidor, o módulo roda em modo demonstração local (no navegador), avisado na tela. */
(function(){
'use strict';
const TABELA='ecomonit_eventos';
const VERSAO='ECOMONIT v1 · 17/12/2026';
const E=s=>String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
const $e=id=>document.getElementById(id);
const fmtN=(n,d=0)=>(+n||0).toLocaleString('pt-BR',{minimumFractionDigits:d,maximumFractionDigits:d});
const fmtR=n=>'R$ '+fmtN(n,2);
const fmtD=s=>{ if(!s) return '–'; const d=new Date(s); return isNaN(d)?String(s):d.toLocaleDateString('pt-BR'); };
const fmtDH=s=>{ if(!s) return '–'; const d=new Date(s); return isNaN(d)?String(s):d.toLocaleDateString('pt-BR')+' '+d.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}); };
const uid=()=>(crypto.randomUUID?crypto.randomUUID():'x'+Date.now().toString(36)+Math.random().toString(36).slice(2));
const hojeISO=()=>new Date().toISOString();

/* ---------- Parametrização por empresa (padrão do setor de saneamento) ---------- */
const CFG_PADRAO={
 etapas:[
  {k:'planejado',t:'Planejado',cor:'#94A3B8'},
  {k:'escavado',t:'Vala aberta',cor:'#F59E0B',prova:'vala_aberta'},
  {k:'assentado',t:'Tubo assentado',cor:'#3B82F6',prova:'assentamento'},
  {k:'reaterrado',t:'Reaterrado',cor:'#8B5CF6',prova:'reaterro',gate:true},
  {k:'recomposto',t:'Pavimento recomposto',cor:'#16A34A',prova:'recomposicao'}
 ],
 tipos_obs:{vala_aberta:'Vala aberta (antes do reaterro)',assentamento:'Assentamento de tubo',reaterro:'Reaterro',recomposicao:'Recomposição de pavimento',ensaio:'Ensaio (compactação, estanqueidade)',nao_conformidade:'Não conformidade',nota:'Observação'},
 raio_m:30,           // distância máxima da prova ao trecho
 exigir_gps:true,     // coordenada digitada à mão não vale como prova
 tolerancia_desvio:10,// % de atraso físico que gera alerta
 preco_m_padrao:420,  // R$/m usado quando o trecho não tem preço
 vocab:{obra:'Obra',trecho:'Trecho',executor:'Executor',fiscal:'Fiscal'}
};

const ECO={emp:null,empNome:'',modo:null,ev:[],st:null,mapa:null,camada:null,aba:'painel',trechoSel:null,obraSel:null,desenho:null,simular:false};
window.ECO=ECO;

/* ---------- Utilidades: hash, JSON canônico, distância ---------- */
function canon(v){ if(v===null||typeof v!=='object') return JSON.stringify(v); if(Array.isArray(v)) return '['+v.map(canon).join(',')+']'; return '{'+Object.keys(v).sort().filter(k=>v[k]!==undefined).map(k=>JSON.stringify(k)+':'+canon(v[k])).join(',')+'}'; }
async function sha256(dados){ const buf=typeof dados==='string'?new TextEncoder().encode(dados):dados; const h=await crypto.subtle.digest('SHA-256',buf); return Array.from(new Uint8Array(h)).map(b=>b.toString(16).padStart(2,'0')).join(''); }
function distM(a,b){ const R=6371000,rad=Math.PI/180; const x=(b[1]-a[1])*rad*Math.cos((a[0]+b[0])/2*rad), y=(b[0]-a[0])*rad; return Math.sqrt(x*x+y*y)*R; }
function compr(g){ let s=0; for(let i=1;i<(g||[]).length;i++) s+=distM(g[i-1],g[i]); return s; }
function distPontoLinha(p,g){ if(!g||!g.length) return Infinity; if(g.length===1) return distM(p,g[0]); let m=Infinity; const lat0=p[0]*Math.PI/180, kx=111320*Math.cos(lat0), ky=110540;
 const P=[p[1]*kx,p[0]*ky]; for(let i=1;i<g.length;i++){ const A=[g[i-1][1]*kx,g[i-1][0]*ky], B=[g[i][1]*kx,g[i][0]*ky]; const dx=B[0]-A[0], dy=B[1]-A[1]; const L=dx*dx+dy*dy; let t=L?((P[0]-A[0])*dx+(P[1]-A[1])*dy)/L:0; t=Math.max(0,Math.min(1,t)); const X=A[0]+t*dx, Y=A[1]+t*dy; m=Math.min(m,Math.hypot(P[0]-X,P[1]-Y)); } return m; }

/* ---------- EXIF: data e GPS gravados pela câmera na foto ---------- */
function lerExif(buf){ try{ const v=new DataView(buf); if(v.getUint16(0)!==0xFFD8) return null; let o=2; while(o<v.byteLength-4){ const mk=v.getUint16(o); const len=v.getUint16(o+2); if(mk===0xFFE1&&v.getUint32(o+4)===0x45786966){ return tiff(v,o+10); } if((mk&0xFF00)!==0xFF00) break; o+=2+len; } }catch(e){} return null;
 function tiff(v,b){ const le=v.getUint16(b)===0x4949; const u16=p=>v.getUint16(p,le), u32=p=>v.getUint32(p,le); const ifd=(p)=>{ const n=u16(p), r={}; for(let i=0;i<n;i++){ const e=p+2+i*12; r[u16(e)]={t:u16(e+2),c:u32(e+4),o:e+8}; } return r; };
  const val=(en)=>{ if(!en) return null; const sz={1:1,2:1,3:2,4:4,5:8,7:1,9:4,10:8}[en.t]||1; const off=(sz*en.c>4)?b+u32(en.o):en.o; if(en.t===2){ let s=''; for(let i=0;i<en.c-1;i++) s+=String.fromCharCode(v.getUint8(off+i)); return s; } if(en.t===5){ const a=[]; for(let i=0;i<en.c;i++) a.push(u32(off+i*8)/u32(off+i*8+4)); return a; } if(en.t===3) return u16(off); if(en.t===4) return u32(off); return v.getUint8(off); };
  const i0=ifd(b+u32(b+4)); const out={}; if(i0[0x8769]){ const ex=ifd(b+val(i0[0x8769])); const d=val(ex[0x9003]); if(d){ const m=d.match(/(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/); if(m) out.data=`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`; } }
  if(i0[0x8825]){ const g=ifd(b+val(i0[0x8825])); const la=val(g[2]), lo=val(g[4]); if(la&&lo){ let lat=la[0]+la[1]/60+la[2]/3600, lng=lo[0]+lo[1]/60+lo[2]/3600; if(/S/.test(val(g[1])||'')) lat=-lat; if(/W/.test(val(g[3])||'')) lng=-lng; out.lat=lat; out.lng=lng; } }
  return (out.data||out.lat!=null)?out:null; } }

/* ---------- Armazenamento: servidor (tabela) ou demonstração local ---------- */
function tokenOk(){ return typeof sbToken!=='undefined'&&!!sbToken; }
async function api(path,opts={}){ const r=await fetch(SUPABASE_URL+path,{...opts,headers:{apikey:SUPABASE_KEY,'Content-Type':'application/json',...(tokenOk()?{Authorization:'Bearer '+sbToken}:{}),...(opts.headers||{})}}); let d=null; try{ d=await r.json(); }catch(e){} return {status:r.status,data:d}; }
async function detectarModo(){ if(!tokenOk()) return 'local'; try{ const r=await api('/rest/v1/'+TABELA+'?select=id&limit=1'); if(r.status===200) return 'servidor'; }catch(e){} return 'local'; }
const chaveLocal=()=>'ecomonit_eventos_'+ECO.emp;
async function carregarEventos(){
 if(ECO.modo==='servidor'){ const r=await api('/rest/v1/'+TABELA+'?select=*&empresa_id=eq.'+ECO.emp+'&order=seq.asc&limit=20000'); ECO.ev=Array.isArray(r.data)?r.data:[]; }
 else { try{ ECO.ev=JSON.parse(localStorage.getItem(chaveLocal())||'[]'); }catch(e){ ECO.ev=[]; } }
 ECO.st=derivar(ECO.ev);
}
function salvarLocal(){ try{ localStorage.setItem(chaveLocal(),JSON.stringify(ECO.ev)); return true; }catch(e){ aviso('O navegador ficou sem espaço para a demonstração local. Remova a obra de demonstração ou use fotos menores.'); return false; } }
function autor(){ return (typeof PERFIL!=='undefined'&&PERFIL&&(PERFIL.nome||PERFIL.email))||(typeof sessao!=='undefined'&&sessao&&(sessao.nome||sessao.email))||'Usuário'; }
async function registrar(tipo,dados,extra={}){
 const ant=ECO.ev.length?ECO.ev[ECO.ev.length-1].hash:'GENESIS';
 const corpo={empresa_id:ECO.emp,tipo,obra_id:extra.obra_id||dados.obra_id||null,trecho_id:extra.trecho_id||dados.trecho_id||null,dados,hash_anterior:ant,autor_nome:extra.autor||autor(),carimbo:extra.criado_em||hojeISO()};
 corpo.hash=await sha256(canon(corpo));
 if(ECO.modo==='servidor'){ const r=await api('/rest/v1/'+TABELA,{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify(corpo)}); if(!(r.status>=200&&r.status<300)){ aviso('Não gravou no servidor: '+((r.data&&(r.data.message||r.data.hint||r.data.details))||('erro '+r.status))+'. Nada foi alterado.','erro'); return null; } const row=Array.isArray(r.data)?r.data[0]:corpo; ECO.ev.push(row); }
 else { ECO.ev.push({...corpo,criado_em:corpo.carimbo,seq:ECO.ev.length+1,id:uid()}); if(!salvarLocal()){ ECO.ev.pop(); return null; } }
 ECO.st=derivar(ECO.ev); return corpo;
}
async function verificarCadeia(){ let ant='GENESIS', ok=0; const falhas=[]; for(const e of ECO.ev){ const corpo={empresa_id:e.empresa_id,tipo:e.tipo,obra_id:e.obra_id||null,trecho_id:e.trecho_id||null,dados:e.dados,hash_anterior:e.hash_anterior,autor_nome:e.autor_nome,carimbo:e.carimbo}; const h=await sha256(canon(corpo)); if(h!==e.hash) falhas.push({seq:e.seq,motivo:'conteúdo alterado depois de gravado'}); else if(e.hash_anterior!==ant) falhas.push({seq:e.seq,motivo:'elo quebrado com o registro anterior'}); else ok++; ant=e.hash; } return {ok,falhas,total:ECO.ev.length}; }

/* ---------- Reconstrução do estado a partir dos eventos ---------- */
function derivar(ev){
 const st={cfg:JSON.parse(JSON.stringify(CFG_PADRAO)),obras:{},trechos:{},obs:[],med:[],bloq:[],alertas:[]};
 for(const e of ev){ const d=e.dados||{};
  switch(e.tipo){
   case 'config': Object.assign(st.cfg,d); break;
   case 'obra_criada': st.obras[d.id]={...d,criado_em:(e.carimbo||e.criado_em),arquivada:false}; break;
   case 'obra_arquivada': if(st.obras[d.id]) st.obras[d.id].arquivada=true; break;
   case 'trecho_criado': st.trechos[d.id]={...d,etapa:'planejado',hist:[],criado_em:(e.carimbo||e.criado_em)}; break;
   case 'trecho_geometria': if(st.trechos[d.id]){ st.trechos[d.id].geom=d.geom; st.trechos[d.id].comprimento_m=d.comprimento_m; } break;
   case 'observacao': st.obs.push({...d,ev_hash:e.hash,autor:e.autor_nome,registrado_em:(e.carimbo||e.criado_em)}); break;
   case 'etapa': { const t=st.trechos[d.trecho_id]; if(t){ t.etapa=d.para; t.hist.push({para:d.para,em:d.data||(e.carimbo||e.criado_em),gate:d.gate||null,autor:e.autor_nome}); if(d.gate&&!d.gate.ok) t.gate_violado=true; } break; }
   case 'etapa_bloqueada': st.bloq.push({...d,em:(e.carimbo||e.criado_em),autor:e.autor_nome,tipo:'etapa'}); break;
   case 'medicao': st.med.push({...d,em:d.data||(e.carimbo||e.criado_em),autor:e.autor_nome,ev_hash:e.hash}); break;
   case 'medicao_bloqueada': st.bloq.push({...d,em:(e.carimbo||e.criado_em),autor:e.autor_nome,tipo:'medicao'}); break;
  }
 }
 return st;
}
const obrasAtivas=()=>Object.values(ECO.st.obras).filter(o=>!o.arquivada);
const trechosDa=oid=>Object.values(ECO.st.trechos).filter(t=>t.obra_id===oid&&ECO.st.obras[oid]&&!ECO.st.obras[oid].arquivada).sort((a,b)=>String(a.codigo).localeCompare(String(b.codigo)));
const obsDo=tid=>ECO.st.obs.filter(o=>o.trecho_id===tid).sort((a,b)=>String(a.capturado_em).localeCompare(String(b.capturado_em)));
const medDo=tid=>ECO.st.med.filter(m=>m.trecho_id===tid);
const etapaInfo=k=>ECO.st.cfg.etapas.find(x=>x.k===k)||{k,t:k,cor:'#64748B'};
const idxEtapa=k=>ECO.st.cfg.etapas.findIndex(x=>x.k===k);

/* Prova válida: foto com hash, coordenada de origem (GPS do aparelho ou EXIF), dentro do raio do trecho.
   Posição simulada só vale em obra sintética (demonstração). */
function avaliarProva(o,t){ const cfg=ECO.st.cfg; const m=[]; const obra=ECO.st.obras[t.obra_id]||{};
 if(!o.foto||!o.foto.hash) m.push('sem foto com hash');
 if(o.lat==null||o.lng==null) m.push('sem coordenada');
 if(o.origem_coord==='manual'&&cfg.exigir_gps) m.push('coordenada digitada à mão');
 if(o.origem_coord==='simulada'&&!obra.sintetica) m.push('posição simulada fora de obra de demonstração');
 if(o.lat!=null&&t.geom&&t.geom.length){ const d=distPontoLinha([o.lat,o.lng],t.geom); if(d>cfg.raio_m) m.push('a '+fmtN(d)+' m do trecho (máximo '+cfg.raio_m+' m)'); }
 if(o.capturado_em&&new Date(o.capturado_em)>new Date(Date.now()+5*60000)) m.push('data de captura no futuro');
 return {ok:!m.length,motivos:m};
}
function provasValidas(t,tipo){ return obsDo(t.id).filter(o=>o.tipo===tipo&&avaliarProva(o,t).ok); }
function provadoM(t){ const s=provasValidas(t,'assentamento').reduce((a,o)=>a+(+o.avanco_m||0),0); return Math.min(s,t.comprimento_m||0); }
function medidoM(t){ return medDo(t.id).reduce((a,m)=>a+(+m.metros||0),0); }
function liberadoM(t){ if(t.gate_violado) return 0; return Math.max(0,provadoM(t)-medidoM(t)); }

/* Gate de etapa: só avança com prova válida da etapa. O gate pré-reaterro exige prova da vala aberta
   (tubo visível) capturada ANTES do reaterro. */
function checarEtapa(t,para){ const et=etapaInfo(para); const m=[]; const i=idxEtapa(para), atual=idxEtapa(t.etapa);
 if(i!==atual+1) m.push('a próxima etapa é '+(etapaInfo((ECO.st.cfg.etapas[atual+1]||{}).k).t||'nenhuma'));
 if(et.prova&&!provasValidas(t,et.prova).length) m.push('falta prova válida de "'+(ECO.st.cfg.tipos_obs[et.prova]||et.prova)+'"');
 if(et.gate){ const va=provasValidas(t,'vala_aberta'), as=provasValidas(t,'assentamento'), re=provasValidas(t,'reaterro'); const pa=as.length?String(as[0].capturado_em):null, pr=re.length?String(re[0].capturado_em):null;
  const vaOk=va.filter(v=>(!pa||String(v.capturado_em)>=pa)&&(!pr||String(v.capturado_em)<pr));
  if(!vaOk.length) m.push('GATE PRÉ-REATERRO: falta a prova da vala aberta com o tubo assentado (foto depois do assentamento e antes do reaterro)');
  if(provadoM(t)<(t.comprimento_m||0)*0.999) m.push('assentamento com prova cobre '+fmtN(provadoM(t))+' de '+fmtN(t.comprimento_m)+' m'); }
 return {ok:!m.length,motivos:m};
}

/* Cronograma: metros previstos por data (linear entre início e fim previstos de cada trecho) */
function previstoAte(t,d){ if(!t.prev_inicio||!t.prev_fim) return 0; const a=new Date(t.prev_inicio), b=new Date(t.prev_fim), x=new Date(d); if(x<=a) return 0; if(x>=b) return t.comprimento_m||0; return (t.comprimento_m||0)*(x-a)/(b-a); }
function provadoAte(t,d){ const s=provasValidas(t,'assentamento').filter(o=>new Date(o.capturado_em)<=new Date(d)).reduce((a,o)=>a+(+o.avanco_m||0),0); return Math.min(s,t.comprimento_m||0); }
function medidoAte(t,d){ return medDo(t.id).filter(m=>new Date(m.em)<=new Date(d)).reduce((a,m)=>a+(+m.metros||0),0); }
function resumoObra(oid){ const ts=trechosDa(oid); const hoje=new Date(); const tot=ts.reduce((a,t)=>a+(t.comprimento_m||0),0);
 const prev=ts.reduce((a,t)=>a+previstoAte(t,hoje),0), prov=ts.reduce((a,t)=>a+provadoM(t),0), med=ts.reduce((a,t)=>a+medidoM(t),0);
 const desvio=prev>0?(prov-prev)/prev*100:0; const alertas=[];
 ts.forEach(t=>{ if(t.gate_violado) alertas.push({g:'red',t:t.codigo+': reaterrado sem prova válida da vala aberta. Medição travada.',tid:t.id});
  if(t.prev_fim&&new Date(t.prev_fim)<hoje&&provadoM(t)<(t.comprimento_m||0)) alertas.push({g:'amber',t:t.codigo+': previsto para '+fmtD(t.prev_fim)+', com '+fmtN(provadoM(t))+' de '+fmtN(t.comprimento_m)+' m provados.',tid:t.id});
  obsDo(t.id).forEach(o=>{ const a=avaliarProva(o,t); if(!a.ok&&o.tipo!=='nota'&&o.tipo!=='nao_conformidade') alertas.push({g:'amber',t:t.codigo+': prova de '+fmtD(o.capturado_em)+' não vale ('+a.motivos.join('; ')+').',tid:t.id}); });
  obsDo(t.id).filter(o=>o.tipo==='nao_conformidade'&&!o.resolvida).forEach(o=>alertas.push({g:'red',t:t.codigo+': não conformidade aberta — '+(o.texto||''),tid:t.id})); });
 ECO.st.bloq.filter(b=>ts.some(t=>t.id===b.trecho_id)).slice(-5).forEach(b=>alertas.push({g:'red',t:'Bloqueado em '+fmtD(b.em)+': '+(b.tipo==='medicao'?'medição de '+fmtN(b.metros)+' m em ':'avanço de etapa em ')+(ECO.st.trechos[b.trecho_id]||{}).codigo+' — '+(b.motivos||[]).join('; '),tid:b.trecho_id}));
 if(prev>0&&desvio<-ECO.st.cfg.tolerancia_desvio) alertas.unshift({g:'red',t:'Avanço físico com prova '+fmtN(Math.abs(desvio),1)+'% abaixo do cronograma (tolerância '+ECO.st.cfg.tolerancia_desvio+'%).'});
 return {ts,tot,prev,prov,med,desvio,alertas,valMed:ts.reduce((a,t)=>a+medidoM(t)*(t.preco_m||ECO.st.cfg.preco_m_padrao),0)};
}

/* ---------- Estilo ---------- */
function css(){ if($e('eco-css')) return; const s=document.createElement('style'); s.id='eco-css'; s.textContent=`
#view-eco{position:fixed;inset:0;z-index:4000;background:#0A1428!important;color:#0F172A;overflow:auto;font-family:inherit}
#view-eco *{box-sizing:border-box}
.dz-top{display:flex;align-items:center;gap:14px;padding:12px 20px;background:#fff;border-bottom:1px solid #E2E8F0;position:sticky;top:0;z-index:6}
.dz-voltar{display:inline-flex;align-items:center;gap:6px;height:38px;padding:0 16px;border:1.5px solid #0A1428;border-radius:10px;background:#fff;color:#0A1428;font:inherit;font-weight:700;font-size:14px;cursor:pointer}
.dz-logo{height:42px;border-radius:10px;display:block}
.dz-top .pr-modo{margin-left:auto}
.dz-wrap{display:grid;grid-template-columns:236px 1fr;margin:20px;border:1px solid #1E2A44;border-radius:16px;overflow:hidden;min-height:calc(100vh - 120px)}
.dz-side{background:#E5E8EE;padding:14px 12px;display:flex;flex-direction:column;gap:8px}
.dz-side button{display:flex;align-items:center;justify-content:flex-start;gap:8px;width:100%;text-align:left;background:#fff;border:1px solid #E2E8F0;border-radius:12px;padding:12px 14px;font:inherit;font-size:13.5px;font-weight:800;color:#0A1428;cursor:pointer;box-shadow:0 1px 2px rgba(10,20,40,.06)}
.dz-side button:after{content:'›';color:#94A3B8;font-weight:700;margin-left:auto}
.dz-side button.on{background:#FCD9A0;border-color:#F8C77A}.dz-side button.on:after{content:''}
.dz-side button.on:before{content:'';width:7px;height:7px;border-radius:50%;background:#22C55E;margin-right:-2px}
.dz-side button.dz-back{font-weight:600;color:#334155}.dz-side button.dz-back:after{content:''}
.dz-side .dz-g{font-size:10.5px;letter-spacing:.12em;text-transform:uppercase;color:#64748B;font-weight:800;margin:8px 4px 0}
.dz-main{background:#0A1428;padding:16px 22px 60px;min-width:0}
.dz-rail{display:flex;align-items:center;gap:8px;flex-wrap:wrap;background:#fff;border-radius:14px;padding:8px;margin-bottom:16px}
.dz-busca{flex:1;min-width:240px;display:flex;align-items:center;gap:8px;background:#F1F5F9;border:1px solid #E2E8F0;border-radius:999px;padding:0 14px;height:40px}
.dz-busca input{flex:1;border:0;background:transparent;font:inherit;font-size:14px;outline:none;color:#0A1428}
.dz-acao{height:40px;padding:0 16px;border-radius:999px;border:1.5px solid #0A1428;background:#fff;color:#0A1428;font:inherit;font-weight:700;font-size:13.5px;cursor:pointer;white-space:nowrap}
.dz-acao.pri{background:#F59E0B;border-color:#F59E0B}
.dz-acao:disabled{opacity:.45;cursor:not-allowed}
.dz-bc{color:#94A3B8;font-size:12.5px;font-weight:700;margin:0 0 6px}.dz-bc a{color:#94A3B8;cursor:pointer;text-decoration:none}.dz-bc a:hover{color:#fff}.dz-bc span{margin:0 6px}
.dz-tt{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;margin-bottom:14px}
.dz-tt h2{color:#fff;font-size:30px;margin:0 0 4px;font-weight:800;letter-spacing:-.01em}.dz-tt p{color:#CBD5E1;margin:0;font-size:13.5px}
.dz-pill{height:40px;padding:0 20px;border-radius:999px;border:0;background:#F59E0B;color:#0A1428;font:inherit;font-weight:800;font-size:14.5px;cursor:pointer;white-space:nowrap}
.dz-tags{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
.dz-tag{display:inline-block;padding:3px 9px;border-radius:999px;font-size:11.5px;font-weight:800;background:#F1F5F9;color:#334155;border:1px solid #E2E8F0;white-space:nowrap}
.dz-tag.green{background:#DCFCE7;color:#166534;border-color:#BBF7D0}.dz-tag.gold{background:#FEF3C7;color:#92400E;border-color:#FDE68A}.dz-tag.red{background:#FEE2E2;color:#991B1B;border-color:#FECACA}.dz-tag.roxo{background:#F3E8FF;color:#6D28D9;border-color:#DDD6FE}.dz-tag.demo{background:#EEF2FF;color:#4338CA;border:1px dashed #A5B4FC}
.dz-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:14px}
.dz-k{background:#fff;border:1px solid #E2E8F0;border-top:3px solid #F59E0B;border-radius:14px;padding:14px;display:flex;flex-direction:column;gap:2px}
.dz-k b{font-size:30px;line-height:1.05;font-weight:800}.dz-k span{font-size:12.5px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:#0A1428;margin-top:6px}
.dz-k em{font-style:normal;align-self:flex-start;margin-top:8px;font-size:12px;font-weight:700;background:#F1F5F9;color:#0A1428;border-radius:999px;padding:3px 9px}
.dz-k em.gold{background:#FEF3C7;color:#92400E}.dz-k em.roxo{background:#F3E8FF;color:#6D28D9}.dz-k em.red{background:#FEE2E2;color:#991B1B}
.dz-leg{display:flex;gap:18px;margin:6px 2px 10px;color:#CBD5E1;font-size:12.5px;font-weight:600;flex-wrap:wrap}.dz-leg i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px;vertical-align:-1px}
.dz-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(330px,1fr));gap:14px}
.dz-card{background:#fff;border:1px solid #E3E9F2;border-left:5px solid #F59E0B;border-radius:18px;padding:18px;display:flex;flex-direction:column;gap:8px;cursor:pointer;box-shadow:0 6px 18px rgba(10,20,40,.06);transition:.15s}
.dz-card:hover{transform:translateY(-3px);box-shadow:0 16px 34px rgba(10,20,40,.25)}
.dz-card .t1{display:flex;justify-content:space-between;align-items:flex-start;gap:8px}.dz-card .cod{font-size:12px;font-weight:800;letter-spacing:.06em;color:#334155;text-transform:uppercase}
.dz-card .nm{font-size:17px;font-weight:800;color:#0A1428}.dz-card .mt{font-size:13px;color:#33475F;line-height:1.5}
.dz-nums{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.dz-nums div{background:#F8FAFC;border:1px solid #EEF2F7;border-radius:10px;padding:8px 10px}.dz-nums b{display:block;font-size:16px;color:#0A1428}.dz-nums span{font-size:11.5px;color:#4A5A73}
.dz-tr{display:grid;grid-template-columns:repeat(7,1fr);gap:4px;margin-top:4px}.dz-tr i{height:7px;border-radius:4px;background:#E2E8F0}
.dz-trl{display:flex;justify-content:space-between;font-size:11px;color:#64748B;font-weight:700}
.dz-foot{margin-top:auto;display:flex;justify-content:space-between;gap:8px;font-size:12.5px;font-weight:700;color:#B97A00}
.dz-novo{border:2px dashed #64748B;background:#0F1D38;box-shadow:none;align-items:center;justify-content:center;text-align:center;color:#E2E8F0;min-height:200px}
.dz-novo b{display:block;font-size:40px;line-height:1;color:#F59E0B}.dz-novo span{font-weight:800;font-size:16px}.dz-novo small{display:block;color:#94A3B8}
.dz-grid{display:grid;grid-template-columns:1.25fr 1fr;gap:14px;margin-top:14px;align-items:start}.dz-col{display:flex;flex-direction:column;gap:14px;min-width:0}
.dz-box{background:#fff;border:1px solid #E2E8F0;border-radius:16px;padding:16px}
.dz-box h3{margin:0;font-size:16px;color:#0A1428}.dz-h{display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:8px}.dz-h a{font-size:13px;font-weight:700;color:#0A1428;text-decoration:underline;cursor:pointer}
.dz-row{border:1px solid #E2E8F0;border-left:5px solid #CBD5E1;border-radius:12px;padding:10px 14px;margin-bottom:8px}.dz-row .t{font-weight:800;color:#0A1428;font-size:14px}.dz-row .d{font-size:12.5px;color:#33475F;margin:2px 0 6px}
.dz-row.green{border-left-color:#22C55E}.dz-row.gold{border-left-color:#F59E0B}.dz-row.red{border-left-color:#DC2626}
.dz-bar>div{display:grid;grid-template-columns:150px 1fr 34px;gap:10px;align-items:center;font-size:13px;color:#0A1428;margin:7px 0}.dz-bar i{height:8px;background:#F1F5F9;border-radius:5px;position:relative;overflow:hidden}.dz-bar u{position:absolute;left:0;top:0;bottom:0;border-radius:5px}.dz-bar b{text-align:right}
.dz-linha{display:grid;position:relative;margin:10px 0 4px}
.dz-linha:before{content:'';position:absolute;left:7%;right:7%;top:17px;height:4px;background:var(--lg);border-radius:4px}
.dz-no{text-align:center;position:relative}.dz-no i{display:inline-flex;width:36px;height:36px;border-radius:50%;align-items:center;justify-content:center;font-style:normal;font-weight:800;font-size:12px;background:#F1F5F9;color:#64748B;border:2px solid #E2E8F0;position:relative}
.dz-no.feito i{background:var(--c);color:#fff;border-color:var(--c)}.dz-no.atual i{background:#fff;color:var(--c);border:3px solid var(--c);box-shadow:0 0 0 5px #F1F5F9}
.dz-no span{display:block;font-size:12px;font-weight:700;color:#334155;margin-top:6px}
.dz-prox{display:grid;grid-template-columns:2fr 1fr;gap:10px;margin-top:12px}.dz-prox>div{background:#F8FAFC;border:1px solid #EEF2F7;border-radius:12px;padding:10px 12px}.dz-prox small{display:block;font-size:10.5px;letter-spacing:.08em;color:#64748B;font-weight:800}.dz-prox b{color:#0A1428;font-size:14px}
.dz-of{padding:10px 0;border-bottom:1px solid #EEF2F7}.dz-of:last-of-type{border-bottom:0}.dz-of .h{display:flex;justify-content:space-between;align-items:flex-start;gap:8px}.dz-of .h .dz-tag{flex:none}.dz-of .h b{color:#0A1428;font-size:14px}.dz-of small{color:#64748B;font-size:12px}
.dz-ofb{height:12px;background:#F1F5F9;border-radius:6px;margin:8px 0 4px;position:relative;overflow:hidden}.dz-ofb u{position:absolute;left:0;top:0;bottom:0;background:linear-gradient(90deg,#A78BFA,#7C3AED);border-radius:6px}
.dz-mx{width:100%;table-layout:fixed;border-collapse:separate;border-spacing:4px;font-size:12px}.dz-mx th{color:#64748B;font-weight:800;font-size:11px;text-align:center;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.dz-mx th:first-child{width:34%;text-align:left}.dz-mx td:first-child{text-align:left;color:#0A1428;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dz-mx td{text-align:center}.dz-mx td span{display:inline-flex;width:100%;height:28px;align-items:center;justify-content:center;border-radius:7px;font-weight:800}.dz-mx td span.v{background:#F8FAFC;color:#CBD5E1}
.dz-mxl{display:flex;flex-wrap:wrap;gap:6px 12px;margin-top:8px;font-size:11.5px;color:#334155;font-weight:600}.dz-mxl i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:5px;vertical-align:-1px}
.dz-m{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}.dz-m button{font:inherit;font-size:12px;font-weight:700;padding:8px 10px;border-radius:10px;background:#F8FAFC;border:1px solid #EEF2F7;color:#64748B;text-align:left;cursor:pointer}
.dz-m button.ok{background:#F3E8FF;border-color:#DDD6FE;color:#6D28D9}.dz-m button.ok:before{content:'✓ '}.dz-m button.at{background:#fff;border:2px solid #8B5CF6;color:#6D28D9}
.dz-sub{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px}.dz-sub button{height:34px;padding:0 12px;border-radius:999px;border:1px solid #334155;background:transparent;color:#CBD5E1;font:inherit;font-size:12.5px;font-weight:700;cursor:pointer}.dz-sub button.on{background:#fff;color:#0A1428;border-color:#fff}
#pr-body.dz-folha{background:#F8FAFC;border-radius:16px;padding:16px}
.dz-vazio{color:#64748B;font-size:13px;margin:4px 0}
@media(max-width:900px){.dz-wrap{grid-template-columns:1fr;margin:8px}.dz-side{flex-direction:row;overflow-x:auto}.dz-side button{white-space:nowrap;width:auto}.dz-kpis{grid-template-columns:repeat(2,1fr)}.dz-grid{grid-template-columns:1fr}.dz-tt{flex-direction:column}}
.dz-tag.teal{background:#CCFBF1;color:#115E59;border-color:#99F6E4}
.dz-cards.tres{grid-template-columns:repeat(auto-fill,minmax(320px,1fr))}
.ec-pb>div{display:grid;grid-template-columns:92px 1fr 52px;gap:8px;align-items:center;font-size:12px;color:#334155;font-weight:700;margin:4px 0}.ec-pb i{height:8px;background:#F1F5F9;border-radius:5px;position:relative;overflow:hidden}.ec-pb u{position:absolute;left:0;top:0;bottom:0;border-radius:5px}.ec-pb b{text-align:right}
.ec-tr{display:grid;grid-template-columns:repeat(auto-fill,minmax(44px,1fr));gap:4px;margin-top:6px}.ec-tr div{text-align:center;font-size:10.5px;font-weight:800;color:#334155;cursor:pointer}.ec-tr i{display:block;height:64px;border-radius:7px;background:#F1F5F9;position:relative;overflow:hidden;margin-bottom:4px}.ec-tr u{position:absolute;left:0;right:0;bottom:0}
.ec-l{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:11.5px;color:#334155;font-weight:600;margin-top:8px}.ec-l i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:5px;vertical-align:-1px}
.ec-donut{display:flex;gap:16px;align-items:center;flex-wrap:wrap}.ec-donut ul{list-style:none;margin:0;padding:0;font-size:12.5px;color:#334155}.ec-donut li{margin:5px 0;font-weight:600}.ec-donut li i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px}
#eco-body.dz-folha{background:#F8FAFC;border-radius:16px;padding:16px}
.eco-top{display:flex;align-items:center;gap:12px;padding:12px 20px;background:#0A1428;color:#fff;position:sticky;top:0;z-index:5}
.eco-top b{font-size:17px;letter-spacing:.2px}.eco-top .sub{color:#F59E0B;font-size:12px;font-weight:700}
.eco-top button{background:#1E293B;color:#fff;border:1px solid #334155;border-radius:8px;padding:6px 12px;cursor:pointer;font:inherit;font-size:13px}
.eco-modo{margin-left:auto;font-size:12px;padding:4px 10px;border-radius:999px;font-weight:700}
.eco-modo.loc{background:#FEF3C7;color:#92400E}.eco-modo.srv{background:#DCFCE7;color:#166534}
.eco-tabs{display:flex;gap:4px;padding:10px 20px 0;background:#fff;border-bottom:1px solid #E2E8F0;position:sticky;top:50px;z-index:4;flex-wrap:wrap}
.eco-tabs button{border:0;background:none;padding:10px 14px;font:inherit;font-size:14px;font-weight:600;color:#475569;cursor:pointer;border-bottom:3px solid transparent}
.eco-tabs button.on{color:#0A1428;border-bottom-color:#F59E0B}
.eco-body{padding:18px 20px 60px;max-width:1500px;margin:0 auto}
.eco-card{background:#fff;border:1px solid #E2E8F0;border-radius:12px;padding:16px;margin-bottom:14px}
.eco-card h3{margin:0 0 10px;font-size:15px}
.eco-kpis{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px;margin-bottom:14px}
.eco-kpi{background:#fff;border:1px solid #E2E8F0;border-radius:12px;padding:12px}.eco-kpi b{display:block;font-size:22px}.eco-kpi span{font-size:12px;color:#475569}
.eco-btn{background:#0A1428;color:#fff;border:0;border-radius:8px;padding:8px 14px;font:inherit;font-size:13px;font-weight:600;cursor:pointer}
.eco-btn.sec{background:#fff;color:#0A1428;border:1px solid #CBD5E1}.eco-btn.amb{background:#F59E0B;color:#0A1428}.eco-btn.red{background:#DC2626}
.eco-btn:disabled{opacity:.5;cursor:not-allowed}
.eco-tab{width:100%;border-collapse:collapse;font-size:13px}.eco-tab th{text-align:left;color:#475569;font-weight:600;border-bottom:1px solid #E2E8F0;padding:7px 6px;white-space:nowrap}
.eco-tab td{border-bottom:1px solid #F1F5F9;padding:7px 6px;vertical-align:top}.eco-tab tr.cl{cursor:pointer}.eco-tab tr.cl:hover{background:#F8FAFC}
.eco-chip{display:inline-block;padding:2px 9px;border-radius:999px;font-size:12px;font-weight:700;color:#fff;white-space:nowrap}
.eco-al{padding:8px 10px;border-radius:8px;margin-bottom:6px;font-size:13px;cursor:pointer}.eco-al.red{background:#FEE2E2;color:#991B1B}.eco-al.amber{background:#FEF3C7;color:#92400E}.eco-al.green{background:#DCFCE7;color:#166534}
.eco-grid2{display:grid;grid-template-columns:1.35fr 1fr;gap:14px}@media(max-width:900px){.eco-grid2{grid-template-columns:1fr}}
#eco-mapa{height:520px;border-radius:12px;border:1px solid #E2E8F0}
.eco-ok{color:#166534;font-weight:700}.eco-no{color:#B91C1C;font-weight:700}
.eco-modal{position:fixed;inset:0;background:rgba(10,20,40,.55);z-index:5000;display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:30px 12px}
.eco-modal>div{background:#fff;border-radius:14px;max-width:640px;width:100%;padding:18px}
.eco-f{display:grid;gap:4px;margin-bottom:10px;font-size:13px}.eco-f input,.eco-f select,.eco-f textarea{font:inherit;font-size:14px;padding:8px;border:1px solid #CBD5E1;border-radius:8px;width:100%}
.eco-tl{border-left:3px solid #E2E8F0;margin-left:6px;padding-left:12px}.eco-tl>div{margin-bottom:10px;font-size:13px}
.eco-tl img{max-width:160px;border-radius:6px;display:block;margin-top:4px;border:1px solid #E2E8F0}
.eco-hash{font-family:ui-monospace,Menlo,monospace;font-size:11px;color:#475569;word-break:break-all}
.eco-note{font-size:12px;color:#475569}
.eco-bar{height:10px;background:#E2E8F0;border-radius:6px;overflow:hidden}.eco-bar>i{display:block;height:100%}
`; document.head.appendChild(s); }

/* ---------- Tela ---------- */
function montar(){ css(); let v=$e('view-eco'); if(!v){ v=document.createElement('div'); v.id='view-eco'; document.body.appendChild(v); }
 v.innerHTML=`<div class="dz-top"><button class="dz-voltar" onclick="ECOMONIT.fechar()">← Tela inicial</button><img class="dz-logo" src="ecomonit-logo.png" alt="ECOMONIT" onerror="this.outerHTML='<b style=&quot;font-size:20px;color:#0D9488&quot;>ECOMONIT</b>'"><span id="eco-empnome" style="color:#64748B;font-size:13px;font-weight:700"></span><span id="eco-modo" class="eco-modo" style="margin-left:auto"></span></div>
 <div class="dz-wrap"><aside class="dz-side" id="eco-tabs"></aside><main class="dz-main"><div class="dz-rail" id="eco-rail"></div><div id="eco-head"></div><div class="eco-body" id="eco-body" style="padding:0;max-width:none"></div></main></div>`; v.style.display='block'; }
const SANESUL=/sanesul/i;
const ABAS_OBRA=[['painel','Painel'],['trechos','Mapa e trechos'],['medicao','Medição'],['auditoria','Auditoria'],['teste','Teste e parâmetros']];
function selosEmpresa(e){ if(SANESUL.test(nomeEmp(e))) return [['green','Contribuição enviada em 16/12/2026'],['','Recebimento confirmado em 17/12/2026']]; return [['',String(e.status||e.situacao||e.fase||'em implantação')]]; }
function corDesvio(r){ if(!r||!r.prev) return '#0D9488'; const tol=ECO.st.cfg.tolerancia_desvio; return r.desvio<-2*tol?'#DC2626':r.desvio<-tol?'#F59E0B':'#16A34A'; }
function tagDesvio(r){ if(!r||!r.prev) return ['teal','sem cronograma até hoje']; const c=corDesvio(r); const t=(r.desvio>0?'+':'')+fmtN(r.desvio,1)+'%'; return c==='#16A34A'?['green','no prazo · '+t]:c==='#F59E0B'?['gold','desvio '+t]:['red','atraso '+t]; }
const pct=(a,b)=>b>0?a/b*100:0;
function pintarCasca(){ const nv=ECO.nivel||'obra'; const t=$e('eco-tabs'), r=$e('eco-rail'), h=$e('eco-head'), B=$e('eco-body'); const nm=$e('eco-empnome'); if(nm) nm.textContent=nv==='empresas'?'monitoramento de obras':ECO.empNome;
 if(t){ if(nv==='empresas') t.innerHTML=`<button class="on">Empresas</button>`;
  else if(nv==='obras') t.innerHTML=`<button class="dz-back" onclick="ECOMONIT.inicio()">← Empresas</button><button class="on">Obras</button><button onclick="ECOMONIT.aba('auditoria')">Auditoria</button><button onclick="ECOMONIT.aba('teste')">Teste e parâmetros</button>`;
  else t.innerHTML=`<button class="dz-back" onclick="ECOMONIT.obras()">← Obras</button>`+ABAS_OBRA.map(([k,x])=>`<button class="${ECO.aba===k?'on':''}" data-k="${k}" onclick="ECOMONIT.aba('${k}')">${x}</button>`).join(''); }
 if(r){ const busca=ph=>`<div class="dz-busca"><span style="color:#64748B">⌕</span><input placeholder="${ph}" value="${E(ECO.busca||'')}" oninput="ECOMONIT.buscar(this.value)"></div>`;
  r.innerHTML=nv==='empresas'?busca('Buscar empresa…'):nv==='obras'?busca('Buscar obra…')+`<button class="dz-acao pri" onclick="ECOMONIT.novaObra()">+ Nova obra</button><button class="dz-acao" onclick="ECOMONIT.carregarDemo()">Obra de demonstração</button>`:busca('Buscar trecho…')+`<button class="dz-acao pri" onclick="ECOMONIT.captura()">Registrar prova</button><button class="dz-acao" onclick="ECOMONIT.aba('medicao')">Medição</button><button class="dz-acao" onclick="ECOMONIT.aba('trechos')">Mapa e trechos</button>`; }
 if(h){ const o=nv==='obra'?ECO.st.obras[ECO.obraSel]:null; if(o){ const rs=resumoObra(o.id); const td=tagDesvio(rs); const nb=ECO.st.bloq.filter(b=>rs.ts.some(x=>x.id===b.trecho_id)).length;
   h.innerHTML=`<div class="dz-bc"><a onclick="ECOMONIT.inicio()">Empresas</a><span>›</span><a onclick="ECOMONIT.obras()">${E(ECO.empNome)}</a><span>›</span><a onclick="ECOMONIT.obras()">Obras</a><span>›</span>${E(o.codigo||'')}</div><div class="dz-tt"><div><h2>${E(o.nome)}${o.sintetica?' <span class="dz-tag demo" style="vertical-align:middle">demonstração</span>':''}</h2><p>${E(o.tipo_rede||'Rede de esgoto')} · ${rs.ts.length} trechos · ${fmtN(rs.tot/1000,2)} km${o.municipio?' · '+E(o.municipio)+(o.uf?'/'+E(o.uf):''):''}${o.contrato?' · contrato '+E(o.contrato):''} · ${fmtD(o.inicio)} a ${fmtD(o.fim)}</p>
   <div class="dz-tags"><span class="dz-tag ${td[0]}">${E(td[1])}</span><span class="dz-tag ${nb?'red':'green'}">${nb?nb+' bloqueio'+(nb>1?'s':'')+' de medição':'sem bloqueio'}</span><span class="dz-tag teal">Prova georreferenciada</span></div></div><button class="dz-pill" onclick="ECOMONIT.captura()">Registrar prova</button></div>`; } else h.innerHTML=''; }
 if(B) B.classList.toggle('dz-folha',nv==='obra'&&ECO.aba!=='painel'||(nv==='obras'&&ECO.aba!=='painel')); }
async function resumoEmpresa(id){ const sv={emp:ECO.emp,ev:ECO.ev,st:ECO.st}; try{ ECO.emp=id; await carregarEventos(); const os=obrasAtivas(); const rs=os.map(o=>resumoObra(o.id)); const tot=rs.reduce((a,r)=>a+r.tot,0);
  return {n:os.length,prov:pct(rs.reduce((a,r)=>a+r.prov,0),tot),valMed:rs.reduce((a,r)=>a+r.valMed,0),bloq:ECO.st.bloq.length,atras:rs.filter(r=>r.prev&&r.desvio<-ECO.st.cfg.tolerancia_desvio).length}; }
 catch(e){ return null; } finally{ ECO.emp=sv.emp; ECO.ev=sv.ev; ECO.st=sv.st; } }
async function rEmpresas(B){ const es=empresasEco(); const q=String(ECO.busca||'').toLowerCase(); if(!ECO.modo) ECO.modo=await detectarModo(); pintarModo();
 const R={}; for(const e of es){ R[e.id]=await resumoEmpresa(e.id); }
 const vis=es.filter(e=>!q||nomeEmp(e).toLowerCase().includes(q)); const nObras=es.reduce((a,e)=>a+((R[e.id]||{}).n||0),0); const nBloq=es.reduce((a,e)=>a+((R[e.id]||{}).bloq||0),0); const nCpsi=es.filter(e=>SANESUL.test(nomeEmp(e))).length;
 const card=e=>{ const r=R[e.id]||{n:0,prov:0,valMed:0,bloq:0}; const cor=SANESUL.test(nomeEmp(e))?'#2563EB':r.bloq?'#DC2626':r.atras?'#F59E0B':'#0D9488';
  return `<div class="dz-card" style="border-left-color:${cor}" onclick="ECOMONIT.empresa('${e.id}')"><div class="t1"><span class="cod">${E([e.uf,e.cnpj].filter(Boolean).join(' · ')||'empresa')}</span><span class="dz-tag ${SANESUL.test(nomeEmp(e))?'teal':'teal'}">${SANESUL.test(nomeEmp(e))?'CPSI · ECOMONIT':r.n+' obra'+(r.n===1?'':'s')}</span></div>
  <div class="nm">${E(nomeEmp(e))}</div><div class="mt">${E(e.razao_social&&e.razao_social!==nomeEmp(e)?e.razao_social:[e.cidade,e.uf].filter(Boolean).join('/')||'Cliente Certame360')}</div>
  <div class="dz-tags" style="margin:0">${selosEmpresa(e).map(x=>`<span class="dz-tag ${x[0]}">${E(x[1])}</span>`).join('')}${r.bloq?`<span class="dz-tag red">${r.bloq} bloqueio${r.bloq>1?'s':''} de medição</span>`:''}</div>
  <div class="dz-nums"><div><b>${r.n}</b><span>obras monitoradas</span></div><div><b>${r.n?fmtN(r.prov,1)+'%':'—'}</b><span>executado com prova</span></div><div><b>${r.valMed?fmtR(r.valMed).replace(',00',''):'—'}</b><span>medido</span></div></div>
  <div class="dz-foot"><span>${SANESUL.test(nomeEmp(e))?'Próxima ação: aguardar retorno da Sanesul':r.n?'Próxima ação: conferir alertas das obras':'Próxima ação: cadastrar a primeira obra'}</span><span>Abrir →</span></div></div>`; };
 B.innerHTML=`<div class="dz-tt"><div><h2>Empresas</h2><p>${es.length} empresa${es.length===1?'':'s'} no ECOMONIT · ${nObras} obra${nObras===1?'':'s'} monitorada${nObras===1?'':'s'} · ${ECO.modo==='servidor'?'gravando no servidor':'demonstração local'}</p></div></div>
 <div class="dz-kpis"><div class="dz-k" style="border-top-color:#0A1428"><b style="color:#0A1428">${es.length}</b><span>empresas</span><em>clientes Certame360</em></div><div class="dz-k" style="border-top-color:#0D9488"><b style="color:#0D9488">${nObras}</b><span>obras monitoradas</span><em>${es.reduce((a,e)=>a+((R[e.id]||{}).atras||0),0)} com desvio</em></div>
 <div class="dz-k" style="border-top-color:#DC2626"><b style="color:#DC2626">${nBloq}</b><span>bloqueios de medição</span><em class="${nBloq?'red':''}">trava campo × medido</em></div><div class="dz-k" style="border-top-color:#2563EB"><b style="color:#2563EB">${nCpsi}</b><span>frente CPSI</span><em>${nCpsi?'Sanesul':'—'}</em></div></div>
 <div class="dz-leg"><span><i style="background:#2563EB"></i>Frente comercial / CPSI</span><span><i style="background:#0D9488"></i>Obras em monitoramento</span><span><i style="background:#F59E0B"></i>Desvio</span><span><i style="background:#DC2626"></i>Bloqueio</span></div>
 <div class="dz-cards">${vis.map(card).join('')||'<p class="dz-vazio" style="color:#CBD5E1">Nenhuma empresa cliente cadastrada.</p>'}</div>
 ${es.some(e=>SANESUL.test(nomeEmp(e)))?`<div class="dz-grid"><div class="dz-col"><section class="dz-box"><div class="dz-h"><h3>Sanesul · linha do tempo</h3><span class="dz-tag green">em dia</span></div><div class="dz-row green"><div class="t">Contribuição CPSI enviada</div><div class="d">16/12/2026 às 22:43</div><span class="dz-tag green">enviada</span></div><div class="dz-row green"><div class="t">Sanesul agradeceu o recebimento</div><div class="d">17/12/2026 às 11:45</div><span class="dz-tag green">confirmado</span></div></section></div><div class="dz-col"></div></div>`:''}`; }
function rObras(B){ const q=String(ECO.busca||'').toLowerCase(); const os=obrasAtivas(); const RS={}; os.forEach(o=>RS[o.id]=resumoObra(o.id));
 const nOk=os.filter(o=>corDesvio(RS[o.id])==='#16A34A'||!RS[o.id].prev).length, nDes=os.filter(o=>corDesvio(RS[o.id])==='#F59E0B').length, nAt=os.filter(o=>corDesvio(RS[o.id])==='#DC2626').length; const ntr=os.reduce((a,o)=>a+RS[o.id].ts.length,0);
 const card=o=>{ const r=RS[o.id]; const td=tagDesvio(r); const nb=ECO.st.bloq.filter(b=>r.ts.some(x=>x.id===b.trecho_id)).length; const a=r.alertas[0];
  return `<div class="dz-card" style="border-left-color:${corDesvio(r)}" onclick="ECOMONIT.obra('${o.id}')"><div class="t1"><span class="cod">${E(o.codigo||'')}</span><span class="dz-tag ${td[0]}">${E(td[1])}</span></div><div class="nm">${E(o.nome)}${o.sintetica?' <span class="dz-tag demo">demonstração</span>':''}</div><div class="mt">${E(ECO.empNome)}${o.municipio?' · '+E(o.municipio):''}${o.contrato?' · contrato '+E(o.contrato):''}</div>
  <div class="dz-tags" style="margin:0">${nb?`<span class="dz-tag red">${nb} bloqueio${nb>1?'s':''}</span>`:'<span class="dz-tag green">sem bloqueio</span>'}<span class="dz-tag">${r.ts.length} trechos · ${fmtN(r.tot/1000,2)} km</span></div>
  <div class="ec-pb"><div><span>Previsto</span><i><u style="width:${pct(r.prev,r.tot)}%;background:#94A3B8"></u></i><b>${fmtN(pct(r.prev,r.tot),1)}%</b></div><div><span>Executado</span><i><u style="width:${pct(r.prov,r.tot)}%;background:#0D9488"></u></i><b>${fmtN(pct(r.prov,r.tot),1)}%</b></div><div><span>Medido</span><i><u style="width:${pct(r.med,r.tot)}%;background:#2563EB"></u></i><b>${fmtN(pct(r.med,r.tot),1)}%</b></div></div>
  <div class="dz-foot"><span>${a?E(a.t.slice(0,70))+(a.t.length>70?'…':''):'Sem alertas'}</span><span>Abrir →</span></div></div>`; };
 B.innerHTML=`<div class="dz-bc"><a onclick="ECOMONIT.inicio()">Empresas</a><span>›</span>${E(ECO.empNome)}</div><div class="dz-tt"><div><h2>Obras</h2><p>${E(ECO.empNome)} · ${os.length} obra${os.length===1?'':'s'} · previsto × executado com prova × medido</p></div><button class="dz-pill" onclick="ECOMONIT.novaObra()">+ Nova obra</button></div>
 <div class="dz-kpis"><div class="dz-k" style="border-top-color:#0A1428"><b style="color:#0A1428">${os.length}</b><span>obras</span><em>${ntr} trechos</em></div><div class="dz-k" style="border-top-color:#16A34A"><b style="color:#16A34A">${nOk}</b><span>no prazo</span><em>dentro da tolerância</em></div><div class="dz-k" style="border-top-color:#F59E0B"><b style="color:#B45309">${nDes}</b><span>com desvio</span><em class="gold">acima de ${ECO.st.cfg.tolerancia_desvio}%</em></div><div class="dz-k" style="border-top-color:#DC2626"><b style="color:#DC2626">${nAt}</b><span>em atraso</span><em class="${nAt?'red':''}">acima de ${2*ECO.st.cfg.tolerancia_desvio}%</em></div></div>
 <div class="dz-leg"><span><i style="background:#16A34A"></i>No prazo</span><span><i style="background:#F59E0B"></i>Desvio</span><span><i style="background:#DC2626"></i>Atraso</span></div>
 <div class="dz-cards">${os.filter(o=>!q||(o.nome+' '+(o.codigo||'')).toLowerCase().includes(q)).map(card).join('')}<div class="dz-card dz-novo" onclick="ECOMONIT.novaObra()"><div><b>+</b><span>Nova obra</span><small>código, contrato e trechos</small></div></div>${os.length?'':`<div class="dz-card dz-novo" onclick="ECOMONIT.carregarDemo()"><div><b>▶</b><span>Obra de demonstração</span><small>trechos e fotos fictícios</small></div></div>`}</div>`; }
function pintarModo(){ const m=$e('eco-modo'); if(!m) return; if(ECO.modo==='servidor'){ m.className='eco-modo srv'; m.textContent='Gravando no servidor · '+ECO.ev.length+' registros'; } else { m.className='eco-modo loc'; m.textContent='Demonstração local (neste navegador) · '+ECO.ev.length+' registros'; m.title='A tabela ecomonit_eventos ainda não existe no banco. Tudo funciona, mas fica só neste navegador.'; } }
function seletorObra(){ const os=obrasAtivas(); if(!os.length) return ''; if(!ECO.obraSel||!ECO.st.obras[ECO.obraSel]||ECO.st.obras[ECO.obraSel].arquivada) ECO.obraSel=os[0].id;
 return `<div style="display:flex;gap:8px;align-items:center;margin-bottom:12px;flex-wrap:wrap"><label class="eco-note">${E(ECO.st.cfg.vocab.obra)}</label><select id="eco-obra" onchange="ECOMONIT.obra(this.value)" style="font:inherit;padding:7px;border-radius:8px;border:1px solid #CBD5E1;min-width:320px">${os.map(o=>`<option value="${o.id}" ${o.id===ECO.obraSel?'selected':''}>${E(o.codigo)} · ${E(o.nome)}${o.sintetica?' (demonstração)':''}</option>`).join('')}</select><button class="eco-btn sec" onclick="ECOMONIT.novaObra()">+ Nova obra</button></div>`; }
function render(){ pintarModo(); const B=$e('eco-body'); if(!B) return; if(ECO.nivel==='obra'&&(!ECO.obraSel||!ECO.st.obras[ECO.obraSel]||ECO.st.obras[ECO.obraSel].arquivada)) ECO.nivel='obras'; pintarCasca();
 if(ECO.nivel==='empresas'){ rEmpresas(B); return; }
 if(ECO.nivel==='obras'&&ECO.aba==='painel'){ rObras(B); return; }
 if(!obrasAtivas().length&&ECO.aba!=='teste'&&ECO.aba!=='auditoria'){ B.classList.add('dz-folha'); B.innerHTML=`<div class="eco-card"><h3>Nenhuma obra cadastrada nesta empresa</h3><p class="eco-note">Cadastre a primeira obra ou carregue a obra sintética de demonstração para testar o fluxo inteiro.</p><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="eco-btn amb" onclick="ECOMONIT.carregarDemo()">Carregar obra de demonstração</button><button class="eco-btn sec" onclick="ECOMONIT.novaObra()">+ Nova obra</button></div></div>`; return; }
 ({painel:rPainel,trechos:rTrechos,medicao:rMedicao,auditoria:rAuditoria,teste:rTeste})[ECO.aba](B); }

function rPainel(B){ const o=ECO.st.obras[ECO.obraSel]||obrasAtivas()[0]; ECO.obraSel=o.id; const r=resumoObra(o.id);
 const pc=(a,b)=>b>0?fmtN(a/b*100,1)+'%':'–';
 if(ECO.nivel==='obra'){ const nb=ECO.st.bloq.filter(b=>r.ts.some(t=>t.id===b.trecho_id)).length; const tol=ECO.st.cfg.tolerancia_desvio; const cd=corDesvio(r);
  const trs=`<div class="ec-tr">${r.ts.map(t=>{ const L=t.comprimento_m||1; const c=t.gate_violado?'#DC2626':provadoM(t)>=L?'#16A34A':provadoM(t)>0?'#0D9488':'#CBD5E1'; return `<div onclick="ECOMONIT.abrirTrecho('${t.id}')" title="${E(t.codigo)} · ${fmtN(provadoM(t))} de ${fmtN(L)} m provados · ${fmtN(medidoM(t))} m medidos"><i><u style="height:${pct(provadoM(t),L)}%;background:${c};opacity:.35"></u><u style="height:${pct(medidoM(t),L)}%;background:${c}"></u></i>${E(t.codigo)}</div>`; }).join('')}</div><div class="ec-l"><span><i style="background:#16A34A"></i>concluído com prova</span><span><i style="background:#0D9488"></i>em execução</span><span><i style="background:#DC2626"></i>gate violado</span><span><i style="background:#CBD5E1"></i>não iniciado</span><span>barra clara = executado · escura = medido</span></div>`;
  const C=2*Math.PI*42, fm=pct(r.med,r.tot)/100, fx=Math.max(0,pct(r.prov,r.tot)/100-fm);
  const donut=`<div class="ec-donut"><svg width="130" height="130" viewBox="0 0 120 120"><circle cx="60" cy="60" r="42" fill="none" stroke="#E2E8F0" stroke-width="16"/><circle cx="60" cy="60" r="42" fill="none" stroke="#2563EB" stroke-width="16" stroke-dasharray="${C*fm} ${C}" transform="rotate(-90 60 60)"/><circle cx="60" cy="60" r="42" fill="none" stroke="#0D9488" stroke-width="16" stroke-dasharray="${C*fx} ${C}" stroke-dashoffset="${-C*fm}" transform="rotate(-90 60 60)"/><text x="60" y="58" text-anchor="middle" font-size="18" font-weight="800" fill="#0A1428">${fmtN(fm*100,1)}%</text><text x="60" y="75" text-anchor="middle" font-size="10" fill="#64748B">medido</text></svg><ul><li><i style="background:#2563EB"></i>Medido · ${fmtR(r.valMed)}</li><li><i style="background:#0D9488"></i>Executado a medir · ${fmtN(fx*100,1)}%</li><li><i style="background:#E2E8F0"></i>A executar · ${fmtN(Math.max(0,100-pct(r.prov,r.tot)),1)}%</li></ul></div>`;
  B.innerHTML=`<div class="dz-kpis"><div class="dz-k" style="border-top-color:#64748B"><b style="color:#475569">${pc(r.prev,r.tot)}</b><span>previsto</span><em>${fmtN(r.prev)} m até hoje</em></div><div class="dz-k" style="border-top-color:#0D9488"><b style="color:#0D9488">${pc(r.prov,r.tot)}</b><span>executado com prova</span><em>${fmtN(r.prov)} m · foto + GPS</em></div><div class="dz-k" style="border-top-color:#2563EB"><b style="color:#2563EB">${pc(r.med,r.tot)}</b><span>medido</span><em>${fmtN(r.med)} m · ${fmtR(r.valMed)}</em></div><div class="dz-k" style="border-top-color:${cd}"><b style="color:${cd==='#F59E0B'?'#B45309':cd}">${r.prev>0?(r.desvio>0?'+':'')+fmtN(r.desvio,1)+'%':'–'}</b><span>desvio</span><em class="${cd==='#DC2626'?'red':cd==='#F59E0B'?'gold':''}">tolerância ${tol}%</em></div></div>
  <section class="dz-box"><div class="dz-h"><h3>Curva S · previsto × executado com prova × medido</h3></div>${curva(r.ts,o)}<p class="dz-vazio">A linha do medido nunca passa a do executado com prova: é a trava campo × medido.</p></section>
  <div class="dz-grid"><div class="dz-col"><section class="dz-box"><div class="dz-h"><h3>Avanço por trecho</h3><a onclick="ECOMONIT.aba('trechos')">Mapa e trechos</a></div>${trs}</section>
  <section class="dz-box"><div class="dz-h"><h3>Alertas</h3><span class="dz-tag ${r.alertas.length?'gold':'green'}">${r.alertas.length} aberto${r.alertas.length===1?'':'s'}</span></div>${r.alertas.length?r.alertas.slice(0,6).map(a=>`<div class="dz-row ${a.g==='red'?'red':'gold'}" ${a.tid?`style="cursor:pointer" onclick="ECOMONIT.abrirTrecho('${a.tid}')"`:''}><div class="t">${E(a.t)}</div><span class="dz-tag ${a.g==='red'?'red':'gold'}">${a.g==='red'?'bloqueio':'atenção'}</span></div>`).join('')+(r.alertas.length>6?`<p class="dz-vazio">+${r.alertas.length-6} alertas.</p>`:''):'<p class="dz-vazio">Nenhum alerta.</p>'}</section></div>
  <div class="dz-col"><section class="dz-box"><div class="dz-h"><h3>Financeiro da obra</h3><a onclick="ECOMONIT.aba('medicao')">Medição</a></div>${donut}</section>
  <section class="dz-box"><div class="dz-h"><h3>Etapas por trecho</h3><span class="dz-tag ${nb?'red':'green'}">${nb} bloqueio${nb===1?'':'s'}</span></div><table class="eco-tab"><tr><th>Trecho</th><th>Etapa</th><th>Provado</th><th>Medido</th></tr>${r.ts.map(t=>`<tr class="cl" onclick="ECOMONIT.abrirTrecho('${t.id}')"><td><b>${E(t.codigo)}</b></td><td>${chip(t)}</td><td>${fmtN(provadoM(t))} m</td><td>${fmtN(medidoM(t))} m</td></tr>`).join('')}</table></section></div></div>`; return; }
 B.innerHTML=seletorObra()+`<div class="eco-card" style="display:flex;gap:16px;flex-wrap:wrap;align-items:center"><div style="flex:1;min-width:260px"><b style="font-size:16px">${E(o.nome)}</b><div class="eco-note">${E(o.municipio||'')}${o.uf?'/'+E(o.uf):''} · ${E(o.tipo_rede||'Rede de esgoto')} · ${E(o.executor||'')} · contrato ${E(o.contrato||'–')} · ${fmtD(o.inicio)} a ${fmtD(o.fim)}</div>${o.sintetica?'<div class="eco-note" style="color:#92400E;font-weight:700;margin-top:4px">Obra sintética para teste: municípios, trechos e fotos são fictícios.</div>':''}</div><button class="eco-btn amb" onclick="ECOMONIT.captura()">📷 Lançar prova de campo</button></div>
 <div class="eco-kpis">
  <div class="eco-kpi"><b>${r.ts.length}</b><span>trechos · ${fmtN(r.tot/1000,2)} km</span></div>
  <div class="eco-kpi"><b>${pc(r.prev,r.tot)}</b><span>previsto até hoje (${fmtN(r.prev)} m)</span></div>
  <div class="eco-kpi"><b style="color:${r.desvio<-ECO.st.cfg.tolerancia_desvio?'#B91C1C':'#166534'}">${pc(r.prov,r.tot)}</b><span>executado com prova (${fmtN(r.prov)} m)</span></div>
  <div class="eco-kpi"><b>${pc(r.med,r.tot)}</b><span>medido (${fmtN(r.med)} m · ${fmtR(r.valMed)})</span></div>
  <div class="eco-kpi"><b style="color:${r.desvio<0?'#B91C1C':'#166534'}">${r.prev>0?(r.desvio>0?'+':'')+fmtN(r.desvio,1)+'%':'–'}</b><span>desvio físico × cronograma</span></div>
  <div class="eco-kpi"><b style="color:${ECO.st.bloq.length?'#B91C1C':'#166534'}">${ECO.st.bloq.filter(b=>r.ts.some(t=>t.id===b.trecho_id)).length}</b><span>bloqueios da trava</span></div>
 </div>
 <div class="eco-grid2"><div class="eco-card"><h3>Curva: previsto × executado com prova × medido (m)</h3>${curva(r.ts,o)}<p class="eco-note">A linha do medido nunca passa a do executado com prova: é a trava campo × medido.</p></div>
 <div class="eco-card"><h3>Alertas (${r.alertas.length})</h3>${r.alertas.length?r.alertas.map(a=>`<div class="eco-al ${a.g}" ${a.tid?`onclick="ECOMONIT.abrirTrecho('${a.tid}')"`:''}>${E(a.t)}</div>`).join(''):'<div class="eco-al green">Nenhum alerta.</div>'}</div></div>
 <div class="eco-card"><h3>Etapas por trecho</h3><table class="eco-tab"><tr><th>Trecho</th><th>Executor</th><th>Etapa</th><th>Comprimento</th><th>Provado</th><th>Medido</th><th>Previsto até</th></tr>${r.ts.map(t=>`<tr class="cl" onclick="ECOMONIT.abrirTrecho('${t.id}')"><td><b>${E(t.codigo)}</b> <span class="eco-note">${E(t.logradouro||'')}</span></td><td>${E(t.executor||'')}</td><td>${chip(t)}</td><td>${fmtN(t.comprimento_m)} m</td><td>${fmtN(provadoM(t))} m</td><td>${fmtN(medidoM(t))} m</td><td>${fmtD(t.prev_fim)}</td></tr>`).join('')}</table></div>`; }
function chip(t){ const e=etapaInfo(t.etapa); return `<span class="eco-chip" style="background:${e.cor}">${E(e.t)}</span>${t.gate_violado?' <span class="eco-chip" style="background:#DC2626">gate violado</span>':''}`; }
function curva(ts,o){ const ini=new Date(o.inicio||Date.now()-90*864e5), fim=new Date(o.fim||Date.now()+90*864e5); const hoje=new Date(); const n=24; const pts=[]; for(let i=0;i<=n;i++){ const d=new Date(+ini+(fim-ini)*i/n); pts.push({d,p:ts.reduce((a,t)=>a+previstoAte(t,d),0),x:d<=hoje?ts.reduce((a,t)=>a+provadoAte(t,d),0):null,m:d<=hoje?ts.reduce((a,t)=>a+medidoAte(t,d),0):null}); }
 const tot=ts.reduce((a,t)=>a+(t.comprimento_m||0),0)||1; const W=ECO.nivel==='obra'?1100:560,H=ECO.nivel==='obra'?300:220,px=i=>40+i*(W-50)/n, py=v=>H-25-v/tot*(H-40);
 const ln=(k,c,dash)=>{ const p=pts.map((q,i)=>q[k]==null?null:px(i)+','+py(q[k])).filter(Boolean); return p.length?`<polyline fill="none" stroke="${c}" stroke-width="2.5" ${dash?'stroke-dasharray="5 4"':''} points="${p.join(' ')}"/>`:''; };
 const xh=40+(Math.min(Math.max(hoje,ini),fim)-ini)/(fim-ini)*(W-50);
 return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto"><line x1="40" y1="${H-25}" x2="${W-10}" y2="${H-25}" stroke="#CBD5E1"/><line x1="40" y1="10" x2="40" y2="${H-25}" stroke="#CBD5E1"/><text x="4" y="${py(tot)+4}" font-size="10" fill="#64748B">${fmtN(tot)}</text><text x="4" y="${H-22}" font-size="10" fill="#64748B">0</text><line x1="${xh}" y1="10" x2="${xh}" y2="${H-25}" stroke="#F59E0B" stroke-dasharray="3 3"/><text x="${xh+3}" y="20" font-size="10" fill="#B45309">hoje</text>${ln('p','#94A3B8',true)}${ln('x','#0D9488')}${ln('m','#2563EB')}<text x="40" y="${H-8}" font-size="10" fill="#64748B">${fmtD(ini)}</text><text x="${W-70}" y="${H-8}" font-size="10" fill="#64748B">${fmtD(fim)}</text></svg><div class="eco-note"><span style="color:#94A3B8">▬ previsto</span> · <span style="color:#0D9488">▬ executado com prova</span> · <span style="color:#2563EB">▬ medido</span></div>`; }

function rTrechos(B){ const o=ECO.st.obras[ECO.obraSel]||obrasAtivas()[0]; ECO.obraSel=o.id; const ts=trechosDa(o.id);
 B.innerHTML=seletorObra()+`<div style="display:flex;gap:8px;margin-bottom:10px;flex-wrap:wrap"><button class="eco-btn" onclick="ECOMONIT.desenhar()">+ Novo trecho (desenhar no mapa)</button><label class="eco-btn sec" style="display:inline-block">Importar trechos (GeoJSON ou CSV)<input type="file" accept=".geojson,.json,.csv" style="display:none" onchange="ECOMONIT.importar(this.files[0])"></label><button class="eco-btn amb" onclick="ECOMONIT.captura()">📷 Lançar prova de campo</button><span id="eco-desenho-msg" class="eco-note" style="align-self:center"></span></div>
 <div class="eco-grid2"><div><div id="eco-mapa"></div><div class="eco-note" style="margin-top:6px">${ECO.st.cfg.etapas.map(e=>`<span style="color:${e.cor}">▬</span> ${E(e.t)}`).join(' · ')} · ● prova válida · ○ prova recusada</div></div><div id="eco-ficha"><div class="eco-card"><h3>Trechos (${ts.length})</h3><table class="eco-tab"><tr><th>Código</th><th>Etapa</th><th>m</th></tr>${ts.map(t=>`<tr class="cl" onclick="ECOMONIT.abrirTrecho('${t.id}')"><td><b>${E(t.codigo)}</b><div class="eco-note">${E(t.logradouro||'')} · ${E(t.executor||'')}</div></td><td>${chip(t)}</td><td>${fmtN(t.comprimento_m)}</td></tr>`).join('')}</table></div></div></div>`;
 setTimeout(()=>{ mapa(ts); if(ECO.trechoSel&&ECO.st.trechos[ECO.trechoSel]&&ECO.st.trechos[ECO.trechoSel].obra_id===o.id) ficha(ECO.trechoSel); },30); }
function mapa(ts){ const el=$e('eco-mapa'); if(!el||typeof L==='undefined'){ if(el) el.innerHTML='<p class="eco-note" style="padding:20px">Mapa indisponível (biblioteca não carregou).</p>'; return; }
 if(ECO.mapa){ try{ ECO.mapa.remove(); }catch(e){} } ECO.mapa=L.map(el); const sat=L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:20,attribution:'Esri'}); const rua=L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:20,attribution:'© OpenStreetMap'}); rua.addTo(ECO.mapa); L.control.layers({'Ruas':rua,'Satélite':sat}).addTo(ECO.mapa);
 const g=L.featureGroup().addTo(ECO.mapa); ECO.camada=g;
 ts.forEach(t=>{ if(!t.geom||!t.geom.length) return; const e=etapaInfo(t.etapa); L.polyline(t.geom,{color:t.gate_violado?'#DC2626':e.cor,weight:t.id===ECO.trechoSel?9:6,opacity:.9,dashArray:t.gate_violado?'8 6':null}).addTo(g).bindTooltip(t.codigo+' · '+e.t).on('click',()=>ECOMONIT.abrirTrecho(t.id));
  obsDo(t.id).forEach(o=>{ if(o.lat==null) return; const ok=avaliarProva(o,t).ok; L.circleMarker([o.lat,o.lng],{radius:5,color:ok?'#0A1428':'#DC2626',fillColor:ok?'#F59E0B':'#fff',fillOpacity:1,weight:2}).addTo(g).bindTooltip(t.codigo+' · '+(ECO.st.cfg.tipos_obs[o.tipo]||o.tipo)+' · '+fmtDH(o.capturado_em)+(ok?'':' · recusada')); }); });
 if(g.getLayers().length) ECO.mapa.fitBounds(g.getBounds().pad(0.15)); else ECO.mapa.setView([-20.46,-54.62],14);
 ECO.mapa.on('click',ev=>{ if(!ECO.desenho) return; ECO.desenho.pts.push([ev.latlng.lat,ev.latlng.lng]); if(ECO.desenho.linha) ECO.desenho.linha.setLatLngs(ECO.desenho.pts); else ECO.desenho.linha=L.polyline(ECO.desenho.pts,{color:'#0A1428',weight:5,dashArray:'4 4'}).addTo(ECO.mapa); const m=$e('eco-desenho-msg'); if(m) m.innerHTML=ECO.desenho.pts.length+' ponto(s), '+fmtN(compr(ECO.desenho.pts))+' m · <a href="#" onclick="ECOMONIT.fimDesenho();return false">concluir trecho</a> · <a href="#" onclick="ECOMONIT.cancelarDesenho();return false">cancelar</a>'; }); }

function ficha(tid){ const t=ECO.st.trechos[tid]; if(!t) return; ECO.trechoSel=tid; const F=$e('eco-ficha'); if(!F) return; const obs=obsDo(tid); const meds=medDo(tid); const prox=ECO.st.cfg.etapas[idxEtapa(t.etapa)+1]; const chk=prox?checarEtapa(t,prox.k):null;
 F.innerHTML=`<div class="eco-card"><div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start"><div><h3 style="margin:0">${E(t.codigo)} ${chip(t)}</h3><div class="eco-note">${E(t.logradouro||'')} · PV ${E(t.pv_montante||'?')} → ${E(t.pv_jusante||'?')} · DN ${E(t.diametro_mm||'?')} ${E(t.material||'')} · prof. ${t.profundidade_m!=null?fmtN(t.profundidade_m,1):'?'} m · ${E(t.executor||'')}</div><div class="eco-hash">id ${E(t.id)}</div></div><button class="eco-btn sec" onclick="ECOMONIT.aba('trechos')">fechar</button></div>
 <div style="margin:10px 0"><div class="eco-note">Provado ${fmtN(provadoM(t))} de ${fmtN(t.comprimento_m)} m · medido ${fmtN(medidoM(t))} m · liberado para medir <b>${fmtN(liberadoM(t))} m</b></div><div class="eco-bar"><i style="width:${Math.min(100,provadoM(t)/(t.comprimento_m||1)*100)}%;background:#2563EB"></i></div></div>
 <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px"><button class="eco-btn amb" onclick="ECOMONIT.captura('${t.id}')">📷 Prova de campo</button>${prox?`<button class="eco-btn" onclick="ECOMONIT.avancar('${t.id}')">Avançar para "${E(prox.t)}"</button>`:''}<button class="eco-btn sec" onclick="ECOMONIT.medir('${t.id}')">Lançar medição</button></div>
 ${chk?`<div class="eco-al ${chk.ok?'green':'amber'}"><b>${prox.gate?'Gate pré-reaterro':'Próxima etapa'} — ${chk.ok?'liberado':'travado'}</b>${chk.ok?'':': '+E(chk.motivos.join('; '))}</div>`:''}
 <h3 style="margin-top:12px">Série temporal de provas e observações (${obs.length})</h3><div class="eco-tl">${obs.length?obs.slice().reverse().map(o=>{ const a=avaliarProva(o,t); return `<div><b>${fmtDH(o.capturado_em)}</b> · ${E(ECO.st.cfg.tipos_obs[o.tipo]||o.tipo)}${o.avanco_m?' · +'+fmtN(o.avanco_m)+' m':''} · <span class="${a.ok?'eco-ok':'eco-no'}">${a.ok?'prova válida':'não vale: '+E(a.motivos.join('; '))}</span><div class="eco-note">${E(o.texto||'')} · coord ${o.lat!=null?fmtN(o.lat,6)+', '+fmtN(o.lng,6):'–'} (${E({gps_dispositivo:'GPS do aparelho',exif:'EXIF da foto',manual:'digitada',simulada:'simulada (teste)'}[o.origem_coord]||'–')}${o.precisao_m?', ±'+fmtN(o.precisao_m)+' m':''}) · por ${E(o.autor||'')}</div>${o.foto&&(o.foto.url||o.foto.thumb)?`<img src="${E(o.foto.thumb||o.foto.url)}" alt="foto">`:''}${o.foto&&o.foto.hash?`<div class="eco-hash">SHA-256 ${E(o.foto.hash)}</div>`:''}</div>`; }).join(''):'<div class="eco-note">Sem provas ainda.</div>'}</div>
 <h3>Etapas</h3><div class="eco-note">${t.hist.length?t.hist.map(h=>`${fmtDH(h.em)} → ${E(etapaInfo(h.para).t)} (${E(h.autor||'')})${h.gate&&!h.gate.ok?' <b class="eco-no">sem prova da vala aberta</b>':''}`).join('<br>'):'Planejado desde o cadastro.'}</div>
 <h3 style="margin-top:10px">Medições</h3><div class="eco-note">${meds.length?meds.map(m=>`${fmtD(m.em)} · ${fmtN(m.metros)} m · boletim ${E(m.boletim||'')} (${E(m.autor||'')})`).join('<br>'):'Nenhuma.'}</div></div>`;
 if(ECO.camada&&ECO.mapa){ ECO.camada.eachLayer(l=>{ if(l.getLatLngs&&l.getTooltip&&l.getTooltip()&&String(l.getTooltip().getContent()).startsWith(t.codigo+' ')){ try{ ECO.mapa.fitBounds(l.getBounds().pad(0.6)); }catch(e){} } }); } }

function rMedicao(B){ const o=ECO.st.obras[ECO.obraSel]||obrasAtivas()[0]; ECO.obraSel=o.id; const ts=trechosDa(o.id); const bl=ECO.st.bloq.filter(b=>b.tipo==='medicao'&&ts.some(t=>t.id===b.trecho_id));
 B.innerHTML=seletorObra()+`<div class="eco-card"><h3>Boletim de medição com trava campo × medido</h3><p class="eco-note">Só é possível medir até o que tem prova de campo válida no trecho. Trecho reaterrado sem prova da vala aberta fica com medição travada.</p><table class="eco-tab"><tr><th>Trecho</th><th>Etapa</th><th>Compr.</th><th>Provado</th><th>Medido</th><th>Liberado</th><th>R$/m</th><th>Medir agora (m)</th><th></th></tr>${ts.map(t=>`<tr><td><b>${E(t.codigo)}</b><div class="eco-note">${E(t.executor||'')}</div></td><td>${chip(t)}</td><td>${fmtN(t.comprimento_m)}</td><td>${fmtN(provadoM(t))}</td><td>${fmtN(medidoM(t))}</td><td><b class="${liberadoM(t)>0?'eco-ok':'eco-no'}">${fmtN(liberadoM(t))}</b></td><td>${fmtN(t.preco_m||ECO.st.cfg.preco_m_padrao,2)}</td><td><input id="eco-m-${t.id}" type="number" min="0" step="0.5" style="width:90px;padding:6px;border:1px solid #CBD5E1;border-radius:6px"></td><td><button class="eco-btn sec" onclick="ECOMONIT.medirLinha('${t.id}')">Medir</button></td></tr>`).join('')}</table></div>
 <div class="eco-card"><h3>Tentativas bloqueadas pela trava (${bl.length})</h3>${bl.length?`<table class="eco-tab"><tr><th>Quando</th><th>Trecho</th><th>Pedido</th><th>Motivo</th><th>Quem</th></tr>${bl.slice().reverse().map(b=>`<tr><td>${fmtDH(b.em)}</td><td>${E((ECO.st.trechos[b.trecho_id]||{}).codigo)}</td><td>${fmtN(b.metros)} m</td><td>${E((b.motivos||[]).join('; '))}</td><td>${E(b.autor)}</td></tr>`).join('')}</table>`:'<p class="eco-note">Nenhuma.</p>'}</div>`; }

async function rAuditoria(B){ B.innerHTML=`<div class="eco-card"><h3>Trilha de auditoria</h3><p class="eco-note">Cada registro guarda quem, quando e o hash SHA-256 do conteúdo, encadeado ao registro anterior. Alterar qualquer registro já gravado quebra a cadeia daqui em diante.</p><div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px"><button class="eco-btn" onclick="ECOMONIT.verificar()">Verificar a cadeia agora</button><button class="eco-btn sec" onclick="ECOMONIT.exportar()">Exportar registros (JSON)</button><span id="eco-verif" class="eco-note" style="align-self:center"></span></div>
 <table class="eco-tab"><tr><th>#</th><th>Quando</th><th>Quem</th><th>Evento</th><th>Trecho</th><th>Hash</th></tr>${ECO.ev.slice().reverse().slice(0,400).map(e=>`<tr><td>${e.seq||''}</td><td>${fmtDH(e.carimbo||e.criado_em)}</td><td>${E(e.autor_nome)}</td><td>${E(e.tipo)}${e.dados&&e.dados.sintetico?' <span class="eco-note">(sintético)</span>':''}</td><td>${E((ECO.st.trechos[e.trecho_id]||{}).codigo||'')}</td><td class="eco-hash">${E(String(e.hash).slice(0,16))}… ← ${E(String(e.hash_anterior).slice(0,10))}…</td></tr>`).join('')}</table></div>`; }

function rTeste(B){ const os=obrasAtivas(); const demo=os.find(o=>o.sintetica); const T=testes();
 B.innerHTML=`<div class="eco-card"><h3>Roteiro de teste (verificação automática)</h3><p class="eco-note">Cada passo é conferido pelo próprio sistema a partir dos registros. Faça os passos na ordem; a coluna Situação muda sozinha.</p><table class="eco-tab"><tr><th>#</th><th>Passo</th><th>Como fazer</th><th>Situação</th></tr>${T.map(x=>`<tr><td><b>${x.id}</b></td><td>${E(x.t)}</td><td class="eco-note">${E(x.como)}</td><td class="${x.ok?'eco-ok':'eco-no'}">${x.ok?'✔ ok':'pendente'}</td></tr>`).join('')}</table>
 <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">${demo?`<button class="eco-btn sec" onclick="ECOMONIT.arquivarDemo()">Arquivar a obra de demonstração</button>`:`<button class="eco-btn amb" onclick="ECOMONIT.carregarDemo()">Carregar obra de demonstração</button>`}<label class="eco-note" style="align-self:center"><input type="checkbox" ${ECO.simular?'checked':''} onchange="ECOMONIT.simular(this.checked)"> Simular posição no trecho ao lançar prova (vale só em obra de demonstração)</label></div></div>
 <div class="eco-card"><h3>Parâmetros desta empresa</h3><p class="eco-note">Regras por empresa, sem nada cravado no código. Cada mudança vira registro na auditoria.</p>
 <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px"><div class="eco-f"><label>Raio máximo da prova ao trecho (m)</label><input id="eco-c-raio" type="number" value="${ECO.st.cfg.raio_m}"></div><div class="eco-f"><label>Tolerância de atraso físico (%)</label><input id="eco-c-tol" type="number" value="${ECO.st.cfg.tolerancia_desvio}"></div><div class="eco-f"><label>Preço padrão por metro (R$)</label><input id="eco-c-preco" type="number" value="${ECO.st.cfg.preco_m_padrao}"></div><div class="eco-f"><label>Coordenada digitada vale como prova?</label><select id="eco-c-gps"><option value="1" ${ECO.st.cfg.exigir_gps?'selected':''}>Não (exigir GPS ou EXIF)</option><option value="0" ${!ECO.st.cfg.exigir_gps?'selected':''}>Sim</option></select></div></div><button class="eco-btn" onclick="ECOMONIT.salvarCfg()">Salvar parâmetros</button></div>
 <div class="eco-card"><h3>Fora desta versão (backlog, na ordem do Mapa do Projeto)</h3><ol class="eco-note" style="margin:0;padding-left:18px"><li>Integração com sistemas das concessionárias (hoje a entrada é por planilha e arquivo geográfico).</li><li>Sombreamento entre executores (sobreposição de frentes no mesmo logradouro).</li><li>Voos de drone: ortomosaico por trecho como prova independente.</li><li>Inspeção in-pipe (CCTV) e acústica ligadas ao gate de aceite.</li><li>Leitura de código de barras do material antes do reaterro.</li><li>Módulo de levantamento para projeto (redes, ETA, ETE, EAB).</li><li>Painel de prestação de contas (Marco do Saneamento, ODS, financiadores).</li><li>IA (detecção em fotos e alertas preditivos).</li></ol></div>
 <div class="eco-card"><h3>Sobre o armazenamento</h3><p class="eco-note">${ECO.modo==='servidor'?'Gravando na tabela ecomonit_eventos do banco do Portal, só de inserção, separada das tabelas da ROTA.':'A tabela ecomonit_eventos ainda não existe no banco. O módulo roda em demonstração local: tudo funciona, mas os registros ficam só neste navegador. Depois que o SQL de criação for executado no Supabase, o módulo passa a gravar no servidor sozinho.'}</p><p class="eco-hash">${VERSAO}</p></div>`; }
function testes(){ const os=obrasAtivas(); const ts=Object.values(ECO.st.trechos).filter(t=>ECO.st.obras[t.obra_id]&&!ECO.st.obras[t.obra_id].arquivada); const meus=ECO.ev.filter(e=>!(e.dados&&e.dados.sintetico));
 const has=(tipo,f)=>meus.some(e=>e.tipo===tipo&&(!f||f(e)));
 return [
  {id:'T1',t:'Abrir o módulo na empresa e ver a obra',como:'Carregar a obra de demonstração ou cadastrar uma obra.',ok:os.length>0},
  {id:'T2',t:'Cadastrar um trecho com geometria',como:'Mapa e trechos → Novo trecho → clicar os pontos no mapa → concluir.',ok:has('trecho_criado',e=>e.dados.geom&&e.dados.geom.length>1)},
  {id:'T3',t:'Lançar prova de vala aberta com foto e coordenada',como:'Na ficha do trecho → Prova de campo → tipo "Vala aberta" → foto.',ok:has('observacao',e=>e.dados.tipo==='vala_aberta'&&e.dados.foto&&e.dados.foto.hash&&e.dados.lat!=null)},
  {id:'T4',t:'Ver a prova recusada quando está longe do trecho',como:'Lançar prova sem simular posição, longe do trecho (ou ver T08 na demonstração).',ok:ECO.st.obs.some(o=>{ const t=ECO.st.trechos[o.trecho_id]; return t&&!avaliarProva(o,t).ok; })},
  {id:'T5',t:'Gate pré-reaterro travando o avanço sem prova da vala',como:'Levar um trecho a "Tubo assentado" e tentar "Reaterrado" sem a foto da vala com o tubo assentado (ex.: T06 da demonstração).',ok:has('etapa_bloqueada',e=>/GATE/.test((e.dados.motivos||[]).join(' ')))},
  {id:'T6',t:'Lançar assentamento e ver o progresso físico subir',como:'Prova de campo do tipo "Assentamento" com os metros assentados.',ok:has('observacao',e=>e.dados.tipo==='assentamento'&&+e.dados.avanco_m>0)},
  {id:'T7',t:'Trava campo × medido bloqueando medição acima do provado',como:'Medição → pedir mais metros que o liberado.',ok:has('medicao_bloqueada')},
  {id:'T8',t:'Medir dentro do provado',como:'Medição → pedir até o liberado.',ok:has('medicao')},
  {id:'T9',t:'Verificar a cadeia de auditoria',como:'Auditoria → Verificar a cadeia agora.',ok:!!ECO._verificado}
 ]; }

/* ---------- Avisos e confirmações dentro da página (sem alert/confirm/prompt do navegador,
   que navegadores automatizados e alguns celulares bloqueiam em silêncio) ---------- */
function aviso(msg,tipo){ let b=$e('eco-msg'); const body=$e('eco-body'); if(!b&&body){ b=document.createElement('div'); b.id='eco-msg'; body.parentNode.insertBefore(b,body); }
 if(!b){ console.warn('ECOMONIT:',msg); return; } const cor=tipo==='erro'?'#FEE2E2;color:#991B1B':tipo==='ok'?'#DCFCE7;color:#166534':'#FEF3C7;color:#92400E';
 b.setAttribute('style','position:sticky;top:96px;z-index:6;margin:10px 20px 0;padding:10px 14px;border-radius:10px;font-size:14px;display:flex;gap:10px;align-items:flex-start;background:'+cor);
 b.innerHTML='<div style="flex:1;white-space:pre-line">'+E(msg)+'</div><button style="border:0;background:none;font-size:18px;cursor:pointer;line-height:1" aria-label="fechar">×</button>'; b.querySelector('button').onclick=()=>b.remove(); if(tipo!=='erro'&&tipo!=='fixo'){ clearTimeout(aviso._t); aviso._t=setTimeout(()=>{ if(b.isConnected) b.remove(); },12000); } if(tipo==='erro') console.error('ECOMONIT:',msg); }
function dialogo(msg,{input=false,ok='Confirmar',valor=''}={}){ return new Promise(res=>{ const old=$e('eco-dlg'); if(old) old.remove(); const m=document.createElement('div'); m.className='eco-modal'; m.id='eco-dlg'; m.style.zIndex='6000';
 m.innerHTML='<div style="max-width:460px"><p style="margin:0 0 12px;white-space:pre-line;font-size:14px">'+E(msg)+'</p>'+(input?'<input id="eco-dlg-in" type="number" step="0.5" min="0" value="'+E(valor)+'" style="font:inherit;padding:8px;border:1px solid #CBD5E1;border-radius:8px;width:100%;margin-bottom:12px">':'')+'<div style="display:flex;gap:8px;justify-content:flex-end"><button class="eco-btn sec" data-r="0">Cancelar</button><button class="eco-btn amb" data-r="1">'+E(ok)+'</button></div></div>';
 const fim=v=>{ m.remove(); res(v); }; m.querySelector('[data-r="0"]').onclick=()=>fim(input?null:false); m.querySelector('[data-r="1"]').onclick=()=>fim(input?(($e('eco-dlg-in')||{}).value||''):true); document.body.appendChild(m); const i=$e('eco-dlg-in'); if(i) i.focus(); }); }
const confirmar=(msg,ok)=>dialogo(msg,{ok:ok||'Confirmar'});

/* ---------- Ações ---------- */
function modal(html){ fecharModal(); const m=document.createElement('div'); m.className='eco-modal'; m.id='eco-modal'; m.innerHTML='<div>'+html+'</div>'; m.addEventListener('click',e=>{ if(e.target===m) fecharModal(); }); document.body.appendChild(m); return m; }
function fecharModal(){ const m=$e('eco-modal'); if(m) m.remove(); }

async function novaObra(){ modal(`<h3 style="margin-top:0">Nova obra</h3>${[['codigo','Código','OB-'+String(obrasAtivas().length+1).padStart(3,'0')],['nome','Nome',''],['municipio','Município',''],['uf','UF',''],['executor','Executor',''],['contrato','Contrato',''],['tipo_rede','Tipo','Rede de esgoto']].map(([k,t,v])=>`<div class="eco-f"><label>${t}</label><input id="eco-o-${k}" value="${E(v)}"></div>`).join('')}<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px"><div class="eco-f"><label>Início</label><input id="eco-o-inicio" type="date"></div><div class="eco-f"><label>Fim previsto</label><input id="eco-o-fim" type="date"></div></div><div style="display:flex;gap:8px"><button class="eco-btn" onclick="ECOMONIT._salvarObra()">Salvar</button><button class="eco-btn sec" onclick="ECOMONIT._fechar()">Cancelar</button></div>`); }
async function salvarObra(){ const g=k=>($e('eco-o-'+k)||{}).value||''; if(!g('nome').trim()){ aviso('Informe o nome da obra.'); return; } const d={id:uid(),codigo:g('codigo'),nome:g('nome').trim(),municipio:g('municipio'),uf:g('uf'),executor:g('executor'),contrato:g('contrato'),tipo_rede:g('tipo_rede'),inicio:g('inicio')||null,fim:g('fim')||null}; const r=await registrar('obra_criada',d,{obra_id:d.id}); if(r){ ECO.obraSel=d.id; fecharModal(); render(); } }

function desenhar(){ if(!ECO.mapa){ ECO.aba='trechos'; render(); setTimeout(desenhar,200); return; } ECO.desenho={pts:[],linha:null}; const m=$e('eco-desenho-msg'); if(m) m.textContent='Clique no mapa os pontos do trecho, do PV de montante ao de jusante.'; }
function cancelarDesenho(){ if(ECO.desenho&&ECO.desenho.linha) ECO.mapa.removeLayer(ECO.desenho.linha); ECO.desenho=null; const m=$e('eco-desenho-msg'); if(m) m.textContent=''; }
function fimDesenho(){ const p=ECO.desenho&&ECO.desenho.pts; if(!p||p.length<2){ aviso('Marque ao menos dois pontos.'); return; } const ts=trechosDa(ECO.obraSel); const cod='TR-'+String(ts.length+1).padStart(3,'0'); const c=compr(p);
 modal(`<h3 style="margin-top:0">Novo trecho · ${fmtN(c)} m</h3>${[['codigo','Código',cod],['logradouro','Logradouro',''],['pv_montante','PV montante',''],['pv_jusante','PV jusante',''],['diametro_mm','Diâmetro (mm)','150'],['material','Material','PVC'],['profundidade_m','Profundidade média (m)','1,5'],['executor','Executor',(ECO.st.obras[ECO.obraSel]||{}).executor||''],['preco_m','Preço por metro (R$)','']].map(([k,t,v])=>`<div class="eco-f"><label>${t}</label><input id="eco-t-${k}" value="${E(v)}"></div>`).join('')}<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px"><div class="eco-f"><label>Início previsto</label><input id="eco-t-prev_inicio" type="date"></div><div class="eco-f"><label>Fim previsto</label><input id="eco-t-prev_fim" type="date"></div></div><div style="display:flex;gap:8px"><button class="eco-btn" onclick="ECOMONIT._salvarTrecho()">Salvar trecho</button><button class="eco-btn sec" onclick="ECOMONIT._fechar()">Cancelar</button></div>`); }
async function salvarTrecho(){ const p=ECO.desenho.pts; const g=k=>($e('eco-t-'+k)||{}).value||''; const n=v=>{ const x=parseFloat(String(v).replace(',','.')); return isNaN(x)?null:x; };
 const d={id:uid(),obra_id:ECO.obraSel,codigo:g('codigo'),logradouro:g('logradouro'),pv_montante:g('pv_montante'),pv_jusante:g('pv_jusante'),diametro_mm:n(g('diametro_mm')),material:g('material'),profundidade_m:n(g('profundidade_m')),executor:g('executor'),preco_m:n(g('preco_m')),prev_inicio:g('prev_inicio')||null,prev_fim:g('prev_fim')||null,geom:p.map(x=>[+x[0].toFixed(7),+x[1].toFixed(7)]),comprimento_m:+compr(p).toFixed(2)};
 if(Object.values(ECO.st.trechos).some(t=>t.obra_id===d.obra_id&&t.codigo===d.codigo)){ aviso('Já existe um trecho com o código '+d.codigo+' nesta obra.'); return; }
 const r=await registrar('trecho_criado',d,{obra_id:d.obra_id,trecho_id:d.id}); if(r){ cancelarDesenho(); fecharModal(); ECO.trechoSel=d.id; render(); } }
async function importar(f){ if(!f) return; const txt=await f.text(); let itens=[];
 try{ if(/\.csv$/i.test(f.name)){ const ls=txt.split(/\r?\n/).filter(Boolean); const sep=ls[0].includes(';')?';':','; const h=ls[0].split(sep).map(s=>s.trim().toLowerCase()); const by={}; ls.slice(1).forEach(l=>{ const c=l.split(sep); const o={}; h.forEach((k,i)=>o[k]=(c[i]||'').trim()); const k=o.codigo||o.trecho; (by[k]=by[k]||{codigo:k,props:o,pts:[]}).pts.push([parseFloat(String(o.lat).replace(',','.')),parseFloat(String(o.lng||o.lon).replace(',','.'))]); }); itens=Object.values(by); }
  else { const j=JSON.parse(txt); (j.features||[]).forEach((ft,i)=>{ const g=ft.geometry||{}; let cs=g.type==='LineString'?g.coordinates:g.type==='MultiLineString'?g.coordinates.flat():null; if(!cs) return; itens.push({codigo:(ft.properties||{}).codigo||(ft.properties||{}).id||('TR-IMP-'+(i+1)),props:ft.properties||{},pts:cs.map(c=>[c[1],c[0]])}); }); } }
 catch(e){ aviso('Arquivo não reconhecido: '+e.message); return; }
 itens=itens.filter(x=>x.pts.length>1&&x.pts.every(p=>isFinite(p[0])&&isFinite(p[1]))); if(!itens.length){ aviso('Nenhum trecho com dois ou mais pontos válidos. CSV esperado: codigo;lat;lng (um ponto por linha, na ordem). GeoJSON: LineString.'); return; }
 if(!await confirmar('Importar '+itens.length+' trecho(s) para a obra selecionada?')) return; let n=0;
 for(const it of itens){ if(Object.values(ECO.st.trechos).some(t=>t.obra_id===ECO.obraSel&&t.codigo===it.codigo)) continue; const P=it.props; const num=v=>{ const x=parseFloat(String(v==null?'':v).replace(',','.')); return isNaN(x)?null:x; };
  const d={id:uid(),obra_id:ECO.obraSel,codigo:String(it.codigo),logradouro:P.logradouro||'',pv_montante:P.pv_montante||'',pv_jusante:P.pv_jusante||'',diametro_mm:num(P.diametro_mm||P.dn),material:P.material||'',profundidade_m:num(P.profundidade_m),executor:P.executor||(ECO.st.obras[ECO.obraSel]||{}).executor||'',preco_m:num(P.preco_m),prev_inicio:P.prev_inicio||null,prev_fim:P.prev_fim||null,geom:it.pts,comprimento_m:+compr(it.pts).toFixed(2),importado_de:f.name};
  if(await registrar('trecho_criado',d,{obra_id:d.obra_id,trecho_id:d.id})) n++; }
 aviso(n+' trecho(s) importado(s).'); render(); }

/* Captura de campo: a coordenada vem do GPS do aparelho no momento da captura (ou do EXIF da foto);
   o hash SHA-256 é calculado sobre os bytes originais da foto antes de qualquer envio. */
function captura(tid){ const ts=trechosDa(ECO.obraSel); if(!ts.length){ aviso('Cadastre um trecho primeiro.'); return; } tid=tid||ECO.trechoSel||ts[0].id; const obra=ECO.st.obras[ECO.obraSel]||{};
 modal(`<h3 style="margin-top:0">Prova de campo</h3><div class="eco-f"><label>Trecho</label><select id="eco-c-tr">${ts.map(t=>`<option value="${t.id}" ${t.id===tid?'selected':''}>${E(t.codigo)} · ${E(t.logradouro||'')}</option>`).join('')}</select></div>
 <div class="eco-f"><label>Tipo</label><select id="eco-c-tipo" onchange="document.getElementById('eco-c-av-w').style.display=this.value==='assentamento'?'grid':'none'">${Object.entries(ECO.st.cfg.tipos_obs).map(([k,v])=>`<option value="${k}">${E(v)}</option>`).join('')}</select></div>
 <div class="eco-f" id="eco-c-av-w" style="display:none"><label>Metros assentados nesta frente</label><input id="eco-c-av" type="number" min="0" step="0.5"></div>
 <div class="eco-f"><label>Foto (no celular abre a câmera)</label><input id="eco-c-foto" type="file" accept="image/*" capture="environment" onchange="ECOMONIT._foto(this.files[0])"></div>
 <div id="eco-c-info" class="eco-note" style="margin-bottom:8px">A posição é lida do GPS do aparelho no momento da captura.</div>
 <div class="eco-f"><label>Observação</label><textarea id="eco-c-txt" rows="2"></textarea></div>
 ${obra.sintetica?`<label class="eco-note" style="display:block;margin-bottom:8px"><input type="checkbox" id="eco-c-sim" ${ECO.simular?'checked':''}> Simular posição sobre o trecho (só obra de demonstração; fica marcado como simulada)</label>`:''}
 <div style="display:flex;gap:8px"><button class="eco-btn amb" id="eco-c-ok" onclick="ECOMONIT._salvarCaptura()">Registrar prova</button><button class="eco-btn sec" onclick="ECOMONIT._fechar()">Cancelar</button></div>`);
 ECO._cap={gps:null,foto:null}; if(navigator.geolocation){ navigator.geolocation.getCurrentPosition(p=>{ ECO._cap.gps={lat:p.coords.latitude,lng:p.coords.longitude,precisao:p.coords.accuracy,em:new Date(p.timestamp).toISOString()}; infoCap(); },()=>{ infoCap('GPS do aparelho indisponível ou negado.'); },{enableHighAccuracy:true,timeout:15000,maximumAge:0}); } }
function infoCap(aviso){ const i=$e('eco-c-info'); if(!i) return; const c=ECO._cap||{}; const t=ECO.st.trechos[($e('eco-c-tr')||{}).value]; const parts=[];
 if(c.gps){ parts.push('GPS: '+fmtN(c.gps.lat,6)+', '+fmtN(c.gps.lng,6)+' (±'+fmtN(c.gps.precisao)+' m)'+(t&&t.geom?' · a '+fmtN(distPontoLinha([c.gps.lat,c.gps.lng],t.geom))+' m do trecho':'')); }
 if(c.foto&&c.foto.exif) parts.push('EXIF: '+(c.foto.exif.data?fmtDH(c.foto.exif.data):'sem data')+(c.foto.exif.lat!=null?' · '+fmtN(c.foto.exif.lat,6)+', '+fmtN(c.foto.exif.lng,6):' · sem GPS'));
 if(c.foto) parts.push('SHA-256 '+c.foto.hash.slice(0,16)+'…'); if(aviso) parts.push(aviso); i.textContent=parts.join(' · ')||'Aguardando GPS e foto…'; }
async function lerFoto(f){ if(!f) return; const buf=await f.arrayBuffer(); const hash=await sha256(buf); const exif=lerExif(buf); const thumb=await miniatura(f,ECO.modo==='servidor'?320:640); ECO._cap.foto={file:f,hash,exif,thumb,nome:f.name,tamanho:f.size,mime:f.type}; infoCap(); }
function miniatura(f,max){ return new Promise(res=>{ const img=new Image(); const u=URL.createObjectURL(f); img.onload=()=>{ const k=Math.min(1,max/Math.max(img.width,img.height)); const c=document.createElement('canvas'); c.width=Math.round(img.width*k); c.height=Math.round(img.height*k); c.getContext('2d').drawImage(img,0,0,c.width,c.height); URL.revokeObjectURL(u); res(c.toDataURL('image/jpeg',0.72)); }; img.onerror=()=>{ URL.revokeObjectURL(u); res(null); }; img.src=u; }); }
async function salvarCaptura(){ const c=ECO._cap||{}; const tid=$e('eco-c-tr').value, tipo=$e('eco-c-tipo').value; const t=ECO.st.trechos[tid]; const sim=$e('eco-c-sim')&&$e('eco-c-sim').checked;
 if(!c.foto&&tipo!=='nota'){ aviso('Tire ou escolha a foto: sem foto não há prova.'); return; }
 let lat=null,lng=null,orig=null,prec=null,quando=hojeISO();
 if(sim&&t.geom){ const a=t.geom[0], b=t.geom[t.geom.length-1]; const k=0.3+Math.random()*0.4; lat=a[0]+(b[0]-a[0])*k; lng=a[1]+(b[1]-a[1])*k; orig='simulada'; prec=5; }
 else if(c.gps){ lat=c.gps.lat; lng=c.gps.lng; orig='gps_dispositivo'; prec=c.gps.precisao; quando=c.gps.em; }
 else if(c.foto&&c.foto.exif&&c.foto.exif.lat!=null){ lat=c.foto.exif.lat; lng=c.foto.exif.lng; orig='exif'; }
 if(c.foto&&c.foto.exif&&c.foto.exif.data&&orig==='exif') quando=new Date(c.foto.exif.data).toISOString();
 if(lat==null&&!await confirmar('Não há coordenada do GPS nem da foto. Registrar mesmo assim? Sem coordenada, a observação não vale como prova.')) return;
 const bt=$e('eco-c-ok'); if(bt){ bt.disabled=true; bt.textContent='Gravando…'; }
 let foto=null; if(c.foto){ foto={hash:c.foto.hash,nome:c.foto.nome,tamanho:c.foto.tamanho,mime:c.foto.mime,exif:c.foto.exif||null,thumb:c.foto.thumb};
  if(ECO.modo==='servidor'){ const path=ECO.emp+'/ecomonit/'+ECO.obraSel+'/'+tid+'/'+Date.now()+'-'+c.foto.hash.slice(0,12)+'-'+String(c.foto.nome).replace(/[^\w.\-]/g,'_'); try{ const up=await fetch(SUPABASE_URL+'/storage/v1/object/documentos/'+path.split('/').map(encodeURIComponent).join('/'),{method:'POST',headers:{apikey:SUPABASE_KEY,Authorization:'Bearer '+sbToken,'x-upsert':'false','Content-Type':c.foto.mime||'application/octet-stream'},body:c.foto.file}); if(up.ok) foto.storage_path=path; else foto.upload_erro=up.status; }catch(e){ foto.upload_erro=String(e.message||e); } } }
 const av=parseFloat(String(($e('eco-c-av')||{}).value||'').replace(',','.'));
 const d={id:uid(),obra_id:ECO.obraSel,trecho_id:tid,tipo,texto:$e('eco-c-txt').value.trim(),lat,lng,precisao_m:prec,origem_coord:orig,capturado_em:quando,avanco_m:tipo==='assentamento'&&av>0?av:null,foto,dispositivo:navigator.userAgent.slice(0,120)};
 if(lat!=null&&t.geom) d.dist_trecho_m=+distPontoLinha([lat,lng],t.geom).toFixed(1);
 const r=await registrar('observacao',d,{obra_id:ECO.obraSel,trecho_id:tid}); fecharModal(); if(r){ const a=avaliarProva(d,t); aviso(a.ok?'Prova registrada e válida.':'Registrada, mas NÃO vale como prova: '+a.motivos.join('; ')+'.',a.ok?'ok':'erro'); ECO.trechoSel=tid; if(ECO.aba!=='trechos') ECO.aba='trechos'; render(); } }

async function avancar(tid){ const t=ECO.st.trechos[tid]; const prox=ECO.st.cfg.etapas[idxEtapa(t.etapa)+1]; if(!prox) return; const chk=checarEtapa(t,prox.k);
 if(!chk.ok){ await registrar('etapa_bloqueada',{trecho_id:tid,obra_id:t.obra_id,para:prox.k,motivos:chk.motivos},{obra_id:t.obra_id,trecho_id:tid}); aviso('Travado: '+chk.motivos.join('; ')+'.\nA tentativa ficou registrada na auditoria.','erro'); render(); return; }
 if(!await confirmar('Avançar '+t.codigo+' para "'+prox.t+'"?')) return; await registrar('etapa',{trecho_id:tid,obra_id:t.obra_id,de:t.etapa,para:prox.k,gate:prox.gate?{ok:true,prova:provasValidas(t,'vala_aberta').map(o=>o.foto&&o.foto.hash)}:null},{obra_id:t.obra_id,trecho_id:tid}); render(); }
async function medir(tid,metros,boletim){ const t=ECO.st.trechos[tid]; if(metros==null){ const v=await dialogo('Metros a medir em '+t.codigo+' (liberado: '+fmtN(liberadoM(t))+' m):',{input:true,ok:'Medir'}); if(v==null) return; metros=parseFloat(String(v).replace(',','.')); }
 if(!(metros>0)){ aviso('Informe os metros.'); return; } const lib=liberadoM(t); boletim=boletim||('BM-'+new Date().toISOString().slice(0,7));
 if(metros>lib+1e-6){ const mot=[]; if(t.gate_violado) mot.push('trecho reaterrado sem prova da vala aberta'); mot.push('pedido de '+fmtN(metros,1)+' m acima do liberado com prova ('+fmtN(lib,1)+' m)'); await registrar('medicao_bloqueada',{trecho_id:tid,obra_id:t.obra_id,metros,boletim,liberado_m:lib,provado_m:provadoM(t),medido_m:medidoM(t),motivos:mot},{obra_id:t.obra_id,trecho_id:tid}); aviso('Medição bloqueada pela trava campo × medido: '+mot.join('; ')+'.','erro'); render(); return; }
 await registrar('medicao',{trecho_id:tid,obra_id:t.obra_id,metros,boletim,preco_m:t.preco_m||ECO.st.cfg.preco_m_padrao,provado_m:provadoM(t),medido_antes_m:medidoM(t),provas:provasValidas(t,'assentamento').map(o=>o.foto&&o.foto.hash)},{obra_id:t.obra_id,trecho_id:tid}); render(); }
function medirLinha(tid){ const v=parseFloat(String(($e('eco-m-'+tid)||{}).value||'').replace(',','.')); medir(tid,v); }
async function salvarCfg(){ const n=id=>parseFloat(String($e(id).value).replace(',','.')); const d={raio_m:n('eco-c-raio'),tolerancia_desvio:n('eco-c-tol'),preco_m_padrao:n('eco-c-preco'),exigir_gps:$e('eco-c-gps').value==='1'}; if(Object.values(d).some(x=>typeof x==='number'&&!(x>=0))){ aviso('Valores inválidos.'); return; } if(await registrar('config',d)) { aviso('Parâmetros salvos.'); render(); } }
async function verificar(){ const s=$e('eco-verif'); if(s) s.textContent='Verificando…'; const r=await verificarCadeia(); ECO._verificado=r.falhas.length===0; if(s) s.innerHTML=r.falhas.length?'<b class="eco-no">'+r.falhas.length+' falha(s): '+E(r.falhas.slice(0,3).map(f=>'#'+f.seq+' '+f.motivo).join('; '))+'</b>':'<b class="eco-ok">Cadeia íntegra: '+r.ok+' de '+r.total+' registros conferidos.</b>'; }
function exportar(){ const b=new Blob([JSON.stringify({empresa_id:ECO.emp,empresa:ECO.empNome,exportado_em:hojeISO(),versao:VERSAO,eventos:ECO.ev},null,1)],{type:'application/json'}); const a=document.createElement('a'); a.href=URL.createObjectURL(b); a.download='ecomonit-auditoria-'+new Date().toISOString().slice(0,10)+'.json'; a.click(); }

/* ---------- Obra sintética de demonstração (dados fictícios) ---------- */
function fotoSintetica(txt,cor){ const c=document.createElement('canvas'); c.width=360; c.height=240; const g=c.getContext('2d'); g.fillStyle='#8B6B4A'; g.fillRect(0,0,360,240); g.fillStyle='#5C4330'; g.fillRect(60,70,240,120); g.fillStyle=cor||'#E5E7EB'; g.fillRect(70,120,220,26); g.fillStyle='rgba(0,0,0,.55)'; g.fillRect(0,0,360,34); g.fillStyle='#FDE68A'; g.font='bold 14px sans-serif'; g.fillText('FOTO SINTÉTICA — TESTE',10,22); g.fillStyle='#fff'; g.font='13px sans-serif'; g.fillText(txt,10,225); return c.toDataURL('image/jpeg',0.6); }
async function carregarDemo(){ if(obrasAtivas().some(o=>o.sintetica)){ aviso('A obra de demonstração já está carregada.'); return; } if(!await confirmar('Carregar a obra sintética de demonstração nesta empresa?'+(ECO.modo==='servidor'?' Os registros vão para o servidor, marcados como sintéticos.':''))) return;
 aviso('Carregando a obra de demonstração… pode levar alguns segundos.','fixo'); const _reg=registrar; let _n=0, _falhou=false; const registrarD=async(...x)=>{ if(_falhou) return null; const r=await _reg(...x); if(!r){ _falhou=true; } else if(++_n%10===0) aviso('Carregando a obra de demonstração… '+_n+' registros gravados.','fixo'); return r; };
 const S='Sistema (dados sintéticos)'; const base=[-20.4705,-54.6085]; const dLat=0.0009, dLng=0.00095; const hoje=new Date(); const dia=n=>new Date(+hoje+n*864e5).toISOString(); const data=n=>dia(n).slice(0,10);
 const obra={id:uid(),codigo:'DEMO-SES-01',nome:'SES Bairro-Piloto Jardim das Acácias (fictício)',municipio:'Nova Aurora',uf:'MS',tipo_rede:'Rede coletora de esgoto',executor:'Executora Alfa (fictícia)',contrato:'CT-000/2026 (fictício)',inicio:data(-45),fim:data(75),sintetica:true,sintetico:true};
 await registrarD('obra_criada',obra,{obra_id:obra.id,autor:S});
 const ruas=['Rua das Acácias','Rua dos Ipês','Rua das Paineiras','Av. Central'], exec=['Executora Alfa (fictícia)','Executora Alfa (fictícia)','Concessionária Beta (fictícia)','Sanesul (obra própria, fictícia)'];
 const plano=[ // [etapa final, provas, observação]
  {e:'recomposto',full:true,med:'full'},{e:'recomposto',full:true,med:'full'},{e:'recomposto',full:true,med:'full'},{e:'reaterrado',full:true,med:'parcial'},
  {e:'reaterrado',semVala:true,med:'tentou'},{e:'assentado',parcial:0.6,med:'parcial',tentar:true},{e:'escavado',soVala:true},{e:'escavado',longe:true},
  {e:'escavado',manual:true},{e:'planejado',atrasado:true},{e:'planejado'},{e:'planejado'}];
 const tids=[];
 for(let i=0;i<12;i++){ const row=Math.floor(i/4), col=i%4; const a=[base[0]-row*dLat,base[1]+col*dLng], b=[base[0]-row*dLat,base[1]+(col+1)*dLng]; const geom=[a,[ (a[0]+b[0])/2+0.00002,(a[1]+b[1])/2],b].map(p=>[+p[0].toFixed(7),+p[1].toFixed(7)]); const P=plano[i];
  const ini=-40+i*6, fim=ini+(P.atrasado?-ini-3+0:18); const t={id:uid(),obra_id:obra.id,codigo:'T'+String(i+1).padStart(2,'0'),logradouro:ruas[row]+' · quadra '+(col+1),pv_montante:'PV-'+(i*1+1),pv_jusante:'PV-'+(i+2),diametro_mm:150,material:'PVC ocre',profundidade_m:+(1.4+((i%3)*0.2)).toFixed(1),executor:exec[(i+row)%4],preco_m:380+((i%4)*25),prev_inicio:data(P.atrasado?-30:ini),prev_fim:data(P.atrasado?-4:fim),geom,comprimento_m:+compr(geom).toFixed(2),sintetico:true};
  tids.push(t); await registrarD('trecho_criado',t,{obra_id:obra.id,trecho_id:t.id,autor:S}); }
 const ponto=(t,k,off)=>{ const a=t.geom[0], b=t.geom[t.geom.length-1]; return [a[0]+(b[0]-a[0])*k+(off||0),a[1]+(b[1]-a[1])*k]; };
 const obs=async(t,tipo,diaRel,extra={})=>{ const k=0.2+Math.random()*0.6; const p=extra.longe?ponto(t,k,0.0036):ponto(t,k,0.00004); const th=fotoSintetica(t.codigo+' · '+(ECO.st.cfg.tipos_obs[tipo]||tipo)+' · '+new Date(dia(diaRel)).toLocaleDateString('pt-BR'),tipo==='vala_aberta'?'#F3F4F6':'#D1D5DB'); const h=await sha256(th);
  const d={id:uid(),obra_id:obra.id,trecho_id:t.id,tipo,texto:extra.texto||'',lat:+p[0].toFixed(7),lng:+p[1].toFixed(7),precisao_m:extra.manual?null:4,origem_coord:extra.manual?'manual':'gps_dispositivo',capturado_em:dia(diaRel),avanco_m:extra.av||null,foto:{hash:h,nome:t.codigo+'-'+tipo+'.jpg',mime:'image/jpeg',thumb:th,sintetica:true},sintetico:true}; d.dist_trecho_m=+distPontoLinha([d.lat,d.lng],t.geom).toFixed(1); await registrarD('observacao',d,{obra_id:obra.id,trecho_id:t.id,autor:'Fiscal (sintético)',criado_em:dia(diaRel)}); return d; };
 const etapa=async(t,para,diaRel,gateOk)=>registrarD('etapa',{trecho_id:t.id,obra_id:obra.id,para,gate:para==='reaterrado'?{ok:gateOk!==false}:null,data:dia(diaRel),sintetico:true},{obra_id:obra.id,trecho_id:t.id,autor:'Fiscal (sintético)',criado_em:dia(diaRel)});
 for(let i=0;i<12;i++){ const t=tids[i], P=plano[i]; const d0=-38+i*5; const L=t.comprimento_m;
  if(P.full){ await obs(t,'vala_aberta',d0,{texto:'Vala aberta, início da frente.'}); await etapa(t,'escavado',d0); await obs(t,'assentamento',d0+1,{av:+(L/2).toFixed(1),texto:'Primeira metade assentada.'}); await obs(t,'assentamento',d0+2,{av:+(L-(+(L/2).toFixed(1))).toFixed(1),texto:'Trecho completo.'}); await etapa(t,'assentado',d0+2); await obs(t,'vala_aberta',d0+2.5,{texto:'Gate pré-reaterro: vala aberta com o tubo assentado visível.'}); await obs(t,'reaterro',d0+3,{texto:'Reaterro compactado em camadas.'}); await etapa(t,'reaterrado',d0+3,true);
   if(P.e==='recomposto'){ await obs(t,'recomposicao',d0+6,{texto:'Pavimento recomposto.'}); await etapa(t,'recomposto',d0+6); } }
  if(P.semVala){ await obs(t,'assentamento',d0+1,{av:L,texto:'Assentamento informado pelo executor.'}); await etapa(t,'escavado',d0); await etapa(t,'assentado',d0+1); await obs(t,'reaterro',d0+2,{texto:'Reaterro feito sem registro da vala aberta.'}); await etapa(t,'reaterrado',d0+2,false); }
  if(P.parcial){ await obs(t,'vala_aberta',d0,{texto:'Frente aberta.'}); await etapa(t,'escavado',d0); await obs(t,'assentamento',d0+2,{av:+(L*P.parcial).toFixed(1),texto:'Assentados 60% do trecho.'}); }
  if(P.soVala){ await obs(t,'vala_aberta',-2,{texto:'Vala aberta aguardando assentamento.'}); await etapa(t,'escavado',-2); }
  if(P.longe){ await obs(t,'vala_aberta',-3,{longe:true,texto:'Foto tirada longe do trecho (teste da recusa por distância).'}); }
  if(P.manual){ await obs(t,'vala_aberta',-1,{manual:true,texto:'Coordenada digitada à mão (teste da recusa).'}); }
 }
 // medições: completas nos recompostos, parcial no T04 e no T06, e tentativas bloqueadas no T05 e T06
 for(let i=0;i<12;i++){ const t=tids[i], P=plano[i]; const st=ECO.st.trechos[t.id]; if(P.med==='full') await registrarD('medicao',{trecho_id:t.id,obra_id:obra.id,metros:+st.comprimento_m.toFixed(1),boletim:'BM-01 (fictício)',preco_m:t.preco_m,sintetico:true,data:dia(-10)},{obra_id:obra.id,trecho_id:t.id,autor:'Fiscal (sintético)',criado_em:dia(-10)});
  if(P.med==='parcial') await registrarD('medicao',{trecho_id:t.id,obra_id:obra.id,metros:+(provadoM(st)*0.5).toFixed(1),boletim:'BM-01 (fictício)',preco_m:t.preco_m,sintetico:true,data:dia(-10)},{obra_id:obra.id,trecho_id:t.id,autor:'Fiscal (sintético)',criado_em:dia(-10)});
  if(P.med==='tentou') await registrarD('medicao_bloqueada',{trecho_id:t.id,obra_id:obra.id,metros:+st.comprimento_m.toFixed(1),boletim:'BM-01 (fictício)',liberado_m:0,motivos:['trecho reaterrado sem prova da vala aberta'],sintetico:true},{obra_id:obra.id,trecho_id:t.id,autor:'Fiscal (sintético)',criado_em:dia(-10)}); }
 if(_falhou){ render(); aviso('A obra de demonstração parou no meio ('+_n+' registros gravados). Veja a mensagem de erro do servidor acima e avise o Code.','erro'); return; }
 ECO.obraSel=obra.id; ECO.aba='painel'; render(); aviso('Obra de demonstração carregada: 12 trechos fictícios, com provas válidas, uma vala sem prova (T05), assentamento parcial (T06), prova longe do trecho (T08) e coordenada digitada (T09). Siga o roteiro na aba "Teste e parâmetros".','ok'); }
async function arquivarDemo(){ const o=obrasAtivas().find(x=>x.sintetica); if(!o) return; if(!await confirmar('Arquivar a obra de demonstração? Os registros continuam na auditoria, só saem das telas.')) return; await registrar('obra_arquivada',{id:o.id,sintetico:true},{obra_id:o.id}); if(ECO.modo==='local'&&confirm('Modo local: apagar também os registros de demonstração deste navegador para começar do zero?')){ ECO.ev=[]; salvarLocal(); ECO.st=derivar([]); } render(); }

/* ---------- Abrir e fechar ---------- */
async function inicio(){ ECO.nivel='empresas'; ECO.busca=''; montar(); $e('eco-body').innerHTML='<p class="dz-vazio" style="color:#CBD5E1">Carregando…</p>'; ECO.modo=await detectarModo(); if(!ECO.st) ECO.st=derivar([]); render(); try{ history.replaceState(null,'','#ecomonit'); }catch(e){} }
async function abrir(empId,empNome){ ECO.emp=empId; ECO.empNome=empNome||'Empresa'; ECO.nivel='obras'; ECO.aba='painel'; ECO.busca=''; if(!$e('view-eco')||$e('view-eco').style.display==='none') montar(); $e('eco-body').innerHTML='<p class="dz-vazio" style="color:#CBD5E1">Carregando…</p>'; ECO.modo=await detectarModo(); await carregarEventos(); render(); try{ history.replaceState(null,'','#ecomonit'); }catch(e){} }
function fechar(){ const v=$e('view-eco'); if(v) v.style.display='none'; if(ECO.mapa){ try{ ECO.mapa.remove(); }catch(e){} ECO.mapa=null; } try{ if(location.hash==='#ecomonit') history.replaceState(null,'',location.pathname+location.search); }catch(e){} }

/* Card na tela de empresas: uma por empresa cadastrada que não seja a ROTA (a ROTA segue intocada). */
const ROTA_ID='572a46b2-ba42-480d-9e01-980ef671fb49';
function empresasEco(){ const R=(typeof D!=='undefined'&&D&&D.raw)?D.raw:{}; return (R.empresas||[]).filter(e=>e&&e.id!==ROTA_ID&&!/^rota$/i.test(e.codigo||'')&&!/rota engenharia/i.test(e.nome||e.razao_social||'')&&(!e.tipo||String(e.tipo).toLowerCase()==='cliente')); }
function nomeEmp(e){ return e.nome_fantasia||e.nome||e.razao_social||'Empresa'; }
function pintarCards(){ const h=$e('sec-empresas'); if(!h) return; const grid=h.nextElementSibling; if(!grid) return; empresasEco().forEach(e=>{
  const deles=grid.querySelector('.emp[data-emp="'+e.id+'"]'); const meu=grid.querySelector('[data-eco="'+e.id+'"]');
  if(deles){ if(meu) meu.remove(); if(!deles.querySelector('.eco-abrir')){ const bt=document.createElement('button'); bt.className='btn btn-dark full eco-abrir'; bt.style.marginTop='8px'; bt.textContent='Abrir ECOMONIT'; bt.onclick=()=>abrir(e.id,nomeEmp(e)); deles.appendChild(bt); } return; }
  if(meu) return; const d=document.createElement('div'); d.className='emp'; d.dataset.eco=e.id; const selo=e.status||e.situacao||e.fase||'em implantação';
  d.innerHTML=`<span class="badge soon">${E(String(selo).toUpperCase())}</span><h3>${E(nomeEmp(e))}</h3><p class="d" style="color:var(--ink2);font-size:13px;margin:6px 0 14px">ECOMONIT: obras de saneamento por trecho, prova de campo georreferenciada, gate pré-reaterro e trava campo × medido.</p><button class="btn btn-dark full" style="margin-top:0">Abrir ECOMONIT</button>`; d.querySelector('button').onclick=()=>abrir(e.id,nomeEmp(e)); grid.insertBefore(d,grid.children[1]||null); }); }
setInterval(()=>{ try{ pintarCards(); }catch(e){} },1500);
// Atalho direto: app.certame360.com.br/#ecomonit abre o módulo na primeira empresa não-ROTA (SANESUL)
const tentarHash=setInterval(()=>{ if(location.hash!=='#ecomonit'){ return; } const es=empresasEco(); if(es.length){ clearInterval(tentarHash); if(!$e('view-eco')||$e('view-eco').style.display==='none'){ inicio(); } } },1000); setTimeout(()=>clearInterval(tentarHash),60000);

window.ECOMONIT={abrir,fechar,inicio,empresa:id=>{ const e=empresasEco().find(x=>x.id===id); abrir(id,e?nomeEmp(e):'Empresa'); },obras:()=>{ ECO.nivel='obras'; ECO.aba='painel'; ECO.busca=''; render(); },buscar:v=>{ ECO.busca=v; const B=$e('eco-body'); if(ECO.nivel==='empresas') rEmpresas(B); else if(ECO.nivel==='obras'&&ECO.aba==='painel') rObras(B); },
 aba:k=>{ if(ECO.nivel==='obras'&&!['auditoria','teste'].includes(k)) ECO.nivel='obra'; ECO.aba=k; render(); },obra:id=>{ ECO.obraSel=id; ECO.trechoSel=null; ECO.nivel='obra'; ECO.aba='painel'; render(); try{ $e('view-eco').scrollTop=0; }catch(e){} },abrirTrecho:id=>{ ECO.trechoSel=id; const t=ECO.st.trechos[id]; if(t) ECO.obraSel=t.obra_id; ECO.nivel='obra'; if(ECO.aba!=='trechos'){ ECO.aba='trechos'; render(); } else ficha(id); },
 novaObra,_salvarObra:salvarObra,_fechar:fecharModal,desenhar,fimDesenho,cancelarDesenho,_salvarTrecho:salvarTrecho,importar,captura,_foto:lerFoto,_salvarCaptura:salvarCaptura,avancar,medir,medirLinha,salvarCfg,verificar,exportar,carregarDemo,arquivarDemo,simular:v=>{ ECO.simular=!!v; },
 _interno:{derivar,avaliarProva,checarEtapa,provadoM,medidoM,liberadoM,verificarCadeia,canon,sha256,distPontoLinha,lerExif,testes}};
})();
