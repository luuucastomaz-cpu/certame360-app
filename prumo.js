/* PRUMO v1 — consultoria de PCA para municípios (Certame360).
   Frente PRUMO: entrada do município → base documental (obrigatória) → importação do PCA → triagem →
   mapa de ofertas e proposta → radar de lacunas e recursos. Atrás dela, a execução M0–M8 e a fábrica de
   documentos de DISPENSA e PREGÃO, com conferência de consistência que bloqueia peça incoerente.
   Padrão ECOMONIT: registro de eventos somente-inserção (tabela prumo_eventos), hash SHA-256 encadeado,
   isolamento por empresa (RLS). O estado é reconstruído dos eventos. Sem a tabela no servidor, roda em
   demonstração local (no navegador), avisado na tela. */
(function(){
'use strict';
const TABELA='prumo_eventos';
const VERSAO='PRUMO v1 · Ciclo 1 · 17/12/2026';
const E=s=>String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
const $e=id=>document.getElementById(id);
const fmtN=(n,d=0)=>(+n||0).toLocaleString('pt-BR',{minimumFractionDigits:d,maximumFractionDigits:d});
const fmtR=n=>'R$ '+fmtN(n,2);
const fmtD=s=>{ if(!s) return '–'; const d=new Date(String(s).length===10?s+'T12:00:00':s); return isNaN(d)?String(s):d.toLocaleDateString('pt-BR'); };
const fmtDH=s=>{ if(!s) return '–'; const d=new Date(s); return isNaN(d)?String(s):d.toLocaleDateString('pt-BR')+' '+d.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}); };
const uid=(p)=>(p||'')+(crypto.randomUUID?crypto.randomUUID().slice(0,8):Date.now().toString(36)+Math.random().toString(36).slice(2,6));
const hojeISO=()=>new Date().toISOString();
const hoje=()=>new Date().toISOString().slice(0,10);
const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const soma=(a,f)=>a.reduce((s,x)=>s+(+(f?f(x):x)||0),0);
const clone=o=>JSON.parse(JSON.stringify(o));

/* ---------- Datas: dias úteis (seg–sex; feriados não descontados nesta versão, avisado nos documentos) ---------- */
function addDias(iso,n){ const d=new Date((iso||hoje()).slice(0,10)+'T12:00:00'); d.setDate(d.getDate()+n); return d.toISOString().slice(0,10); }
function addDU(iso,n){ const d=new Date((iso||hoje()).slice(0,10)+'T12:00:00'); let k=0; while(k<n){ d.setDate(d.getDate()+1); const w=d.getDay(); if(w!==0&&w!==6) k++; } return d.toISOString().slice(0,10); }
function dia10MesSeguinte(iso){ const d=new Date((iso||hoje()).slice(0,10)+'T12:00:00'); d.setMonth(d.getMonth()+1,10); return d.toISOString().slice(0,10); }

/* ---------- Parametrização por empresa (a CERTAME360 opera; nada cravado para um município) ---------- */
const DEGRAUS=[
 {k:'intencao',t:'Intenção (LOA / demanda)',n:1},
 {k:'programa_aberto',t:'Programa aberto',n:2},
 {k:'proposta_habilitada',t:'Proposta habilitada',n:3},
 {k:'instrumento_celebrado',t:'Instrumento celebrado',n:4},
 {k:'empenho',t:'Empenhado',n:5},
 {k:'liberado',t:'Liberado',n:6},
 {k:'em_risco',t:'Em risco',n:0}
];
const degrau=k=>DEGRAUS.find(d=>d.k===k)||DEGRAUS[0];
const CFG_PADRAO={
 teto_dispensa:65492.11, teto_norma:'Decreto nº 12.807/2025 (art. 75, II, Lei 14.133/2021)', ano_teto:2026,
 valor_hora:185,
 catalogo:{
  pca:{t:'Elaboração e regularização do PCA (diagnóstico, coleta de DFDs, consolidação com curva ABC e calendário, aprovação, publicação e capacitação)',h:[180,240],faixa:[18663.33,65000],ancora:'Faixa praticada em 7 contratações por dispensa (R$ 18.663,33 a R$ 65.000,00; central R$ 35–45 mil).'},
  proj_basico:{t:'Projeto básico de engenharia',pct:[0.012,0.022],min:6500},
  proj_exec:{t:'Projeto executivo de engenharia',pct:[0.018,0.035],min:9500},
  docs_lic:{t:'Documentos da licitação (DFD, ETP, TR/projeto básico, pesquisa de preços, aviso/edital, minuta de contrato e ata SRP)',h:[22,44],min:3800},
  captacao:{t:'Captação de recurso (plano de trabalho, proposta no Transferegov/S2iD e acompanhamento até o instrumento)',h:[40,80],min:7500},
  defesa_civil:{t:'Implantação da Defesa Civil municipal (minuta de lei da COMPDEC, plano de contingência, cadastro no S2iD e capacitação)',h:[90,150],min:16000}
 },
 marcos:{ // dias antes da data desejada, por modalidade sugerida
  dispensa:{etp:45,publicacao:20,sessao:12},
  pregao:{etp:120,publicacao:60,sessao:45},
  concorrencia:{etp:180,publicacao:90,sessao:60}
 },
 dup_limiar:0.55
};

const P={emp:null,empNome:'',modo:null,ev:[],st:null,aba:'municipio',mun:null,ex:null,ver:{}};
window.PRUMO_ST=P;

/* ---------- Utilidades: hash e JSON canônico ---------- */
function canon(v){ if(v===null||typeof v!=='object') return JSON.stringify(v); if(Array.isArray(v)) return '['+v.map(canon).join(',')+']'; return '{'+Object.keys(v).sort().filter(k=>v[k]!==undefined).map(k=>JSON.stringify(k)+':'+canon(v[k])).join(',')+'}'; }
async function sha256(dados){ const buf=typeof dados==='string'?new TextEncoder().encode(dados):dados; const h=await crypto.subtle.digest('SHA-256',buf); return Array.from(new Uint8Array(h)).map(b=>b.toString(16).padStart(2,'0')).join(''); }

/* ---------- Armazenamento: servidor (tabela) ou demonstração local ---------- */
function tokenOk(){ return typeof sbToken!=='undefined'&&!!sbToken; }
async function api(path,opts={}){ const r=await fetch(SUPABASE_URL+path,{...opts,headers:{apikey:SUPABASE_KEY,'Content-Type':'application/json',...(tokenOk()?{Authorization:'Bearer '+sbToken}:{}),...(opts.headers||{})}}); let d=null; try{ d=await r.json(); }catch(e){} return {status:r.status,data:d}; }
async function detectarModo(){ if(!tokenOk()||typeof SUPABASE_URL==='undefined') return 'local'; try{ const r=await api('/rest/v1/'+TABELA+'?select=id&limit=1'); if(r.status===200) return 'servidor'; }catch(e){} return 'local'; }
const chaveLocal=()=>'prumo_eventos_'+P.emp;
async function carregarEventos(){
 if(P.modo==='servidor'){ const todos=[]; for(let de=0;de<200000;de+=1000){ const r=await api('/rest/v1/'+TABELA+'?select=*&empresa_id=eq.'+P.emp+'&order=seq.asc&offset='+de+'&limit=1000'); const lote=Array.isArray(r.data)?r.data:[]; todos.push(...lote); if(lote.length<1000) break; } P.ev=todos; }
 else { try{ P.ev=JSON.parse(localStorage.getItem(chaveLocal())||'[]'); }catch(e){ P.ev=[]; } }
 P.st=derivar(P.ev);
}
function salvarLocal(){ try{ localStorage.setItem(chaveLocal(),JSON.stringify(P.ev)); return true; }catch(e){ aviso('O navegador ficou sem espaço para a demonstração local. Use um timbrado menor ou arquive o município de demonstração.','erro'); return false; } }
function autor(){ return (typeof PERFIL!=='undefined'&&PERFIL&&(PERFIL.nome||PERFIL.email))||'Usuário'; }
let _fila=Promise.resolve();
function registrar(tipo,dados,extra={}){ const p=_fila.then(()=>registrarAgora(tipo,dados,extra)); _fila=p.catch(()=>null); return p; }
async function registrarAgora(tipo,dados,extra){
 const ant=P.ev.length?P.ev[P.ev.length-1].hash:'GENESIS';
 const corpo={empresa_id:P.emp,tipo,municipio_id:extra.mun||dados.mun||null,ref_id:extra.ref||dados.id||null,dados,hash_anterior:ant,autor_nome:extra.autor||autor(),carimbo:extra.criado_em||hojeISO()};
 corpo.hash=await sha256(canon(corpo));
 if(P.modo==='servidor'){ const r=await api('/rest/v1/'+TABELA,{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify(corpo)}); if(!(r.status>=200&&r.status<300)){ aviso('Não gravou no servidor: '+((r.data&&(r.data.message||r.data.hint||r.data.details))||('erro '+r.status))+'. Nada foi alterado.','erro'); return null; } const row=Array.isArray(r.data)?r.data[0]:corpo; P.ev.push(row); }
 else { P.ev.push({...corpo,criado_em:corpo.carimbo,seq:P.ev.length+1,id:uid()}); if(!salvarLocal()){ P.ev.pop(); return null; } }
 P.st=derivar(P.ev); return corpo;
}
async function verificarCadeia(){ let ant='GENESIS', ok=0; const falhas=[]; for(const e of P.ev){ const corpo={empresa_id:e.empresa_id,tipo:e.tipo,municipio_id:e.municipio_id||null,ref_id:e.ref_id||null,dados:e.dados,hash_anterior:e.hash_anterior,autor_nome:e.autor_nome,carimbo:e.carimbo}; const h=await sha256(canon(corpo)); if(h!==e.hash) falhas.push({seq:e.seq,motivo:'conteúdo alterado depois de gravado'}); else if(e.hash_anterior!==ant) falhas.push({seq:e.seq,motivo:'elo quebrado com o registro anterior'}); else ok++; ant=e.hash; } return {ok,falhas,total:P.ev.length}; }

/* ---------- Reconstrução do estado ---------- */
function novoMun(d){ return {id:d.id,nome:d.nome,cnpj:d.cnpj||'',uf:d.uf||'',ibge:d.ibge||'',sintetico:!!d.sintetico,criado_em:d.em||null,status:'prospeccao',arquivado:false,
 base:{dados:{},timbrado:null,unidades:{},normas:[],modelos:[]},
 pca:null, triagem:null, ofertas:{}, lacunas:{}, propostas:[], fechada:null,
 contrato:null, diag:null, recursos:{}, historico:[], dfds:{}, bloqueios:[], versoes:{}, pub:{}, dossie:{}, capac:[], med:{}, exec:{}, excecoes:{}, foraPlano:[], pacotes:{} }; }
function derivar(ev){
 const st={cfg:clone(CFG_PADRAO),mun:{},docs:[],bloq:[],travas:[]};
 for(const e of ev){ const d=e.dados||{}; const m=st.mun[e.municipio_id||d.mun]; const em=e.criado_em||e.carimbo;
  switch(e.tipo){
   case 'config': Object.assign(st.cfg,d.cfg||{}); if(d.cfg&&d.cfg.catalogo) st.cfg.catalogo={...CFG_PADRAO.catalogo,...d.cfg.catalogo}; break;
   case 'municipio_criado': st.mun[d.id]=novoMun({...d,em}); break;
   case 'municipio_arquivado': if(m) m.arquivado=true; break;
   /* Base documental */
   case 'base_dados': if(m) Object.assign(m.base.dados,d.campos||{}); break;
   case 'base_timbrado': if(m) m.base.timbrado=d.img?{img:d.img,w:d.w,h:d.h,origem:d.origem||'',em}:null; break;
   case 'base_unidade': if(m){ m.base.unidades[d.id]={...(m.base.unidades[d.id]||{}),...d.campos,id:d.id}; } break;
   case 'base_norma': if(m) m.base.normas.push({...d,em}); break;
   case 'base_modelo': if(m) m.base.modelos.push({...d,em}); break;
   /* PCA */
   case 'pca_importado': if(m){ m.pca={status:'importado',ano:d.ano,fonte:d.fonte,plano:d.plano||{},itens:(d.itens||[]).map((x,i)=>({...x,_i:x._i||('P'+(i+1))})),em}; m.triagem=null; } break;
   case 'pca_ausente': if(m) m.pca={status:'ausente',ano:d.ano,fonte:d.fonte,verificado:d.verificado||em,itens:[],em}; break;
   case 'pca_mapa_unidade': if(m&&m.pca){ m.pca.mapa=m.pca.mapa||{}; m.pca.mapa[d.de]=d.para; } break;
   case 'triagem_registrada': if(m) m.triagem={...d.resumo,em}; break;
   /* Ofertas e proposta */
   case 'oferta_definida': if(m){ if(d.remover) delete m.ofertas[d.chave]; else m.ofertas[d.chave]={...d,em}; } break;
   case 'lacuna_registrada': if(m) m.lacunas[d.id]={...d,em}; break;
   case 'lacuna_atualizada': if(m&&m.lacunas[d.id]) Object.assign(m.lacunas[d.id],d.campos||{}); break;
   case 'proposta_fechada': if(m){ m.fechada={...d,em}; m.status='execucao'; } break;
   /* M0 */
   case 'contrato_parametrizado': if(m) m.contrato={...(m.contrato||{}),...d.contrato,em}; break;
   /* M1 */
   case 'diag_registrado': if(m) m.diag={...(m.diag||{}),...d.diag,em}; break;
   case 'recurso_registrado': if(m) m.recursos[d.id]={...(m.recursos[d.id]||{}),...d,em}; break;
   case 'historico_registrado': if(m) m.historico.push({...d,em}); break;
   /* M2 */
   case 'dfd_lancado': if(m) m.dfds[d.id]={...d,status:d.status||'rascunho',hist:[{s:d.status||'rascunho',em,por:e.autor_nome}],em}; break;
   case 'dfd_editado': if(m&&m.dfds[d.id]){ Object.assign(m.dfds[d.id],d.campos||{}); m.dfds[d.id].hist.push({s:'editado',em,por:e.autor_nome,just:d.justificativa||''}); } break;
   case 'dfd_status': if(m&&m.dfds[d.id]){ m.dfds[d.id].status=d.status; if(d.motivo) m.dfds[d.id].motivo=d.motivo; m.dfds[d.id].hist.push({s:d.status,em,por:e.autor_nome,motivo:d.motivo||''}); } break;
   case 'dfd_agrupado': if(m) (d.ids||[]).forEach(id=>{ const x=m.dfds[id]; if(x){ x.grupo=d.grupo; x.grupo_nome=d.grupo_nome; x.dup_resolvida=true; x.hist.push({s:'agrupado',em,por:e.autor_nome,motivo:d.grupo_nome}); } }); break;
   /* M3 */
   case 'item_bloqueado': if(m){ m.bloqueios.push({...d,em}); st.travas.push({tipo:'consolidacao',mun:m.id,em,motivos:d.motivos}); } break;
   case 'consolidacao_fechada': if(m){ const ex=d.exercicio; m.versoes[ex]=m.versoes[ex]||[]; m.versoes[ex].push({v:d.v,estado:'em_consolidacao',itens:d.itens,captacao:d.captacao||[],fora:d.fora||[],total:d.total,hash:d.hash,em,por:e.autor_nome,hist:[{estado:'em_consolidacao',em,por:e.autor_nome}],motivo:d.motivo||''}); } break;
   /* M4 */
   case 'plano_estado': if(m){ const vv=(m.versoes[d.exercicio]||[]).find(x=>x.v===d.v); if(vv){ vv.estado=d.estado; vv.hist.push({estado:d.estado,em,por:e.autor_nome,autoridade:d.autoridade||'',apontamentos:d.apontamentos||''}); if(d.estado==='aprovado'){ vv.aprovado_por=d.autoridade; vv.aprovado_em=d.data||em; } } } break;
   case 'alteracao_bloqueada': if(m){ m.bloqueios.push({...d,em,trava:'alteracao'}); st.travas.push({tipo:'alteracao',mun:m.id,em,motivos:[d.motivo]}); } break;
   /* M5 */
   case 'publicacao_comprovante': if(m){ m.pub[d.exercicio]=m.pub[d.exercicio]||{}; m.pub[d.exercicio][d.canal]={...d,em}; } break;
   case 'dossie_bloqueado': if(m){ m.bloqueios.push({...d,em,trava:'dossie'}); st.travas.push({tipo:'dossie',mun:m.id,em,motivos:d.motivos}); } break;
   case 'dossie_gerado': if(m) m.dossie[d.exercicio]={...d,em}; break;
   /* M6 */
   case 'capacitacao_sessao': if(m) m.capac.push({...d,em}); break;
   /* M7 */
   case 'produto_evento': if(m){ const f=m.med[d.fase]=m.med[d.fase]||{eventos:[]}; f.eventos.push({...d,em}); f[d.evento]=d.data||em.slice(0,10); if(d.evento==='devolvido'){ f.devolvido_motivo=d.motivo; f.prazo_correcao=d.prazo; delete f.provisorio; delete f.definitivo; } if(d.evento==='entregue'){ delete f.devolvido_motivo; } } break;
   case 'medicao_bloqueada': if(m){ m.bloqueios.push({...d,em,trava:'medicao'}); st.travas.push({tipo:'medicao',mun:m.id,em,motivos:d.motivos}); } break;
   case 'medicao_liberada': if(m){ m.med['_parc_'+d.parcela]={...d,em}; } break;
   case 'pagamento_registrado': if(m&&m.med['_parc_'+d.parcela]) Object.assign(m.med['_parc_'+d.parcela],{nf:d.nf||m.med['_parc_'+d.parcela].nf,pago_em:d.pago_em||null}); break;
   /* M8 */
   case 'execucao_item': if(m) m.exec[d.item]={...(m.exec[d.item]||{}),...d,em}; break;
   case 'excecao_justificada': if(m) m.excecoes[d.item]={...d,em}; break;
   case 'fora_do_plano': if(m) m.foraPlano.push({...d,em}); break;
   /* Fábrica de documentos */
   case 'pacote_definido': if(m) m.pacotes[d.id]={...(m.pacotes[d.id]||{}),...d,em}; break;
   case 'doc_emitido': st.docs.push({...d,em,por:e.autor_nome,seq:e.seq}); break;
   case 'trava_base': st.travas.push({tipo:'base',mun:m?m.id:d.mun,em,motivos:d.faltas||d.motivos||[]}); break;
   case 'doc_bloqueado': st.bloq.push({...d,em,por:e.autor_nome,seq:e.seq}); st.travas.push({tipo:'documento',mun:d.mun,em,motivos:d.motivos,doc:d.tipo}); break;
  }
 }
 return st;
}
const munAtual=()=>P.st&&P.mun?P.st.mun[P.mun]:null;
const munsAtivos=()=>Object.values((P.st&&P.st.mun)||{}).filter(m=>!m.arquivado);

/* =====================================================================
   REGRAS DE NEGÓCIO
   ===================================================================== */
CFG_PADRAO.teto_eng=130984.20; // art. 75, I (obras e serviços de engenharia) — Decreto 12.807/2025

/* ---------- Base documental: completude e trava ---------- */
const CAMPOS_MUN=[['razao','Razão social / nome oficial'],['cnpj','CNPJ'],['endereco','Endereço da sede'],['autoridade','Autoridade máxima (prefeito/a)'],['cargo_autoridade','Cargo da autoridade']];
const CAMPOS_UN=[['nome','Nome oficial'],['endereco','Endereço'],['responsavel','Responsável (secretário/a ou gestor/a)'],['cargo','Cargo do responsável']];
function faltasBase(m,unidadeId){ const f=[]; if(!m) return ['município não selecionado'];
 if(!m.base.timbrado||!m.base.timbrado.img) f.push('papel timbrado / brasão oficial do município');
 CAMPOS_MUN.forEach(([k,t])=>{ if(!String(m.base.dados[k]||'').trim()) f.push('dado do município: '+t); });
 const uns=Object.values(m.base.unidades); if(!uns.length) f.push('estrutura administrativa: nenhuma secretaria/órgão cadastrado');
 if(unidadeId){ const u=m.base.unidades[unidadeId]; if(!u) f.push('unidade do documento não cadastrada na base'); else CAMPOS_UN.forEach(([k,t])=>{ if(!String(u[k]||'').trim()) f.push('dado de '+(u.nome||'unidade')+': '+t); }); }
 return f; }
function baseCompleta(m){ return faltasBase(m).length===0 && Object.values(m.base.unidades).every(u=>CAMPOS_UN.every(([k])=>String(u[k]||'').trim())); }
function unidadesIncompletas(m){ return Object.values(m.base.unidades).filter(u=>!CAMPOS_UN.every(([k])=>String(u[k]||'').trim())); }

/* ---------- PCA: normalização dos itens (campos da API transacional do PNCP) ---------- */
function catItem(x){ const c=norm(x.categoriaItemPcaNome||x.categoria||''); if(/obra|engenharia/.test(c)) return 'obra'; if(/tic|tecnologia|informa/.test(c)) return 'tic'; if(/servi/.test(c)) return 'servico'; if(/material|bem|compra/.test(c)) return 'material'; return 'servico'; }
const CAT_T={material:'Material',servico:'Serviço',obra:'Obras e serviços de engenharia',tic:'Soluções de TIC'};
function faixaValor(v,cfg){ if(v<=cfg.teto_dispensa) return 'Até o teto da dispensa ('+fmtR(cfg.teto_dispensa)+')'; if(v<=500000) return 'De '+fmtR(cfg.teto_dispensa)+' a R$ 500 mil'; if(v<=3000000) return 'De R$ 500 mil a R$ 3 milhões'; return 'Acima de R$ 3 milhões'; }
function trimestre(iso){ if(!iso) return 'Sem data'; const m=+String(iso).slice(5,7); return (Math.ceil(m/3))+'º trimestre'; }
const STOP=new Set(['de','da','do','das','dos','para','com','e','em','a','o','as','os','na','no','nas','nos','por','sem','tipo','unidade','municipal','municipio','secretaria','aquisicao','contratacao','servico','servicos','fornecimento','material','materiais','empresa','especializada']);
function tokens(s){ return new Set(norm(s).replace(/[^a-z0-9 ]/g,' ').split(/\s+/).filter(t=>t.length>2&&!STOP.has(t))); }
function similar(a,b){ const A=tokens(a),B=tokens(b); if(!A.size||!B.size) return 0; let i=0; A.forEach(t=>{ if(B.has(t)) i++; }); return i/(A.size+B.size-i); }
const RX_OBRA=/obra|reforma|constru|ampliac|pavimenta|drenagem|recapeamento|ponte|passagem molhada|projeto (basico|executivo|de engenharia)|urbaniza|quadra|escola nova|ubs nova|contencao|terraplan/;
function triar(m,cfg){ cfg=cfg||P.st.cfg; const itens=(m.pca&&m.pca.itens||[]).map(x=>{ const v=+x.valorTotal||0; const cat=catItem(x);
  const it={...x,cat,valor:v,faixa:faixaValor(v,cfg),tri:trimestre(x.dataDesejada),maturidade:(x.grupoContratacaoCodigo?'grupo':'intencao'),obraProj:cat==='obra'||RX_OBRA.test(norm(x.descricao)),dupCom:[],inc:[]};
  const q=+x.quantidade||0, u=+x.valorUnitario||0; if(q&&u&&Math.abs(q*u-v)>Math.max(1,v*0.01)) it.inc.push('valor total ('+fmtR(v)+') diferente de quantidade × valor unitário ('+fmtR(q*u)+')');
  if(!v) it.inc.push('item sem valor estimado'); if(!String(x.unidadeRequisitante||'').trim()) it.inc.push('sem unidade requisitante');
  if(x.dataDesejada&&m.pca.ano&&String(x.dataDesejada).slice(0,4)!==String(m.pca.ano)) it.inc.push('data desejada fora do exercício do PCA ('+fmtD(x.dataDesejada)+')');
  if(!x.dataDesejada) it.inc.push('sem data desejada'); return it; });
 for(let i=0;i<itens.length;i++) for(let j=i+1;j<itens.length;j++){ const a=itens[i],b=itens[j]; if(a.cat!==b.cat) continue; if(norm(a.unidadeRequisitante)===norm(b.unidadeRequisitante)) continue; if(a.grupoContratacaoCodigo&&a.grupoContratacaoCodigo===b.grupoContratacaoCodigo) continue; const s=similar(a.descricao,b.descricao); if(s>=cfg.dup_limiar){ a.dupCom.push(b._i); b.dupCom.push(a._i); } }
 const agr=(f)=>{ const o={}; itens.forEach(it=>{ const k=f(it)||'—'; (o[k]=o[k]||{n:0,v:0}); o[k].n++; o[k].v+=it.valor; }); return o; };
 const total=soma(itens,x=>x.valor);
 return {itens,total,porUnidade:agr(x=>x.unidadeRequisitante),porCat:agr(x=>CAT_T[x.cat]),porFaixa:agr(x=>x.faixa),porTri:agr(x=>x.tri),porMat:agr(x=>x.maturidade==='grupo'?'Grupo de contratação formado':'Só intenção (sem grupo)'),
  nObras:itens.filter(x=>x.obraProj).length,vObras:soma(itens.filter(x=>x.obraProj),x=>x.valor),nDup:itens.filter(x=>x.dupCom.length).length,nInc:itens.filter(x=>x.inc.length).length,nGrupo:itens.filter(x=>x.maturidade==='grupo').length}; }
function planoFraco(m,t){ if(!m.pca||m.pca.status!=='importado') return {fraco:true,motivo:'Município sem PCA publicado no PNCP (diagnóstico E0).'};
 const n=t.itens.length; const mot=[]; if(n<15) mot.push('plano com só '+n+' itens'); if(n&&t.nGrupo/n<0.3) mot.push(fmtN(t.nGrupo/n*100)+'% dos itens com grupo de contratação formado');
 if(n&&t.nInc/n>0.1) mot.push(t.nInc+' itens com inconsistência'); if(t.nDup) mot.push(t.nDup+' itens com duplicidade entre unidades');
 return {fraco:mot.length>0,motivo:mot.length?('Plano fraco: '+mot.join('; ')+'.'):'Plano consistente.'}; }

/* ---------- Mapa de ofertas ---------- */
function precoHoras(c,cfg){ const a=Math.max(c.min||0,c.h[0]*cfg.valor_hora), b=Math.max(c.min||0,c.h[1]*cfg.valor_hora); return {min:a,max:b,preco:Math.round((a+b)/2/10)*10,horas:Math.round((c.h[0]+c.h[1])/2)}; }
function precoPct(c,v){ const a=Math.max(c.min||0,v*c.pct[0]), b=Math.max(c.min||0,v*c.pct[1]); return {min:a,max:b,preco:Math.round((a+b)/2/10)*10,horas:null}; }
function familia(k){ return (k==='proj_basico'||k==='proj_exec')?'eng':k; }
const FAM_T={pca:'Elaboração e regularização do PCA',eng:'Serviços técnicos de engenharia (projetos)',docs_lic:'Documentos de licitação',captacao:'Captação de recursos',defesa_civil:'Implantação da Defesa Civil municipal'};
function tetoFam(f,cfg){ return f==='eng'?cfg.teto_eng:cfg.teto_dispensa; }
function sugestoesOferta(m){ const cfg=P.st.cfg, C=cfg.catalogo, out=[]; const t=triar(m,cfg); const pf=planoFraco(m,t);
 if(pf.fraco){ const c=C.pca; const p=precoHoras(c,cfg); p.min=Math.max(p.min,c.faixa[0]); p.max=Math.min(p.max,c.faixa[1]); p.preco=Math.min(Math.max(p.preco,p.min),p.max);
  out.push({chave:'pca',tipo:'pca',titulo:'PCA '+((m.pca&&m.pca.ano?+m.pca.ano:new Date().getFullYear())+1)+' do município',base:pf.motivo,servicos:[{k:'pca',t:c.t,...p,ancora:c.ancora}]}); }
 t.itens.filter(x=>x.obraProj).forEach(x=>{ const s=[]; s.push({k:'proj_basico',t:C.proj_basico.t,...precoPct(C.proj_basico,x.valor)}); if(x.valor>330000) s.push({k:'proj_exec',t:C.proj_exec.t,...precoPct(C.proj_exec,x.valor)}); s.push({k:'docs_lic',t:C.docs_lic.t,...precoHoras(C.docs_lic,cfg)});
  out.push({chave:'item:'+x._i,tipo:'item',ref:x._i,titulo:x.descricao,unidade:x.unidadeRequisitante,valor:x.valor,base:'Obra/projeto no PCA ('+fmtR(x.valor)+', '+x.tri+')',servicos:s}); });
 const grupos={}; t.itens.filter(x=>!x.obraProj).forEach(x=>{ const g=x.grupoContratacaoCodigo; if(g){ (grupos[g]=grupos[g]||{nome:x.grupoContratacaoNome||g,itens:[]}).itens.push(x); } else if(x.valor>=150000){ grupos['item:'+x._i]={nome:x.descricao,itens:[x]}; } });
 Object.entries(grupos).forEach(([g,G])=>{ const v=soma(G.itens,i=>i.valor); out.push({chave:'grupo:'+String(g).replace(/[^\w.-]/g,'_'),tipo:'grupo',ref:g,titulo:G.nome,valor:v,unidade:[...new Set(G.itens.map(i=>i.unidadeRequisitante))].join(', '),base:G.itens.length+' item(ns), '+fmtR(v)+' — licitação a preparar',servicos:[{k:'docs_lic',t:C.docs_lic.t,...precoHoras(C.docs_lic,cfg)}]}); });
 Object.values(m.lacunas).filter(l=>l.vira_oferta).forEach(l=>{ const s=[{k:'captacao',t:C.captacao.t,...precoHoras(C.captacao,cfg)}]; if(l.k==='defesa_civil') s.unshift({k:'defesa_civil',t:C.defesa_civil.t,...precoHoras(C.defesa_civil,cfg)});
  out.push({chave:'lacuna:'+l.id,tipo:'lacuna',ref:l.id,titulo:l.titulo,unidade:(m.base.unidades[l.unidade_id]||{}).nome||'',base:'Lacuna fora do PCA com rota de recurso',servicos:s}); });
 return out; }
function linhasProposta(m){ const sug=sugestoesOferta(m); const L=[]; sug.forEach(s=>{ const o=m.ofertas[s.chave]; if(!o) return; s.servicos.forEach(sv=>{ if(o.servicos&&!o.servicos.includes(sv.k)) return; const preco=(o.precos&&o.precos[sv.k]!=null)?+o.precos[sv.k]:sv.preco; L.push({chave:s.chave,fam:familia(sv.k),k:sv.k,servico:sv.t,ref:s.titulo,unidade:s.unidade||'',min:sv.min,max:sv.max,preco}); }); }); return L; }
function totaisPorFamilia(L){ const o={}; L.forEach(l=>{ o[l.fam]=(o[l.fam]||0)+l.preco; }); return o; }

/* ---------- Radar de lacunas e recursos ---------- */
const LACUNAS=[
 {k:'defesa_civil',t:'Defesa Civil municipal (estrutura, plano de contingência e prevenção)',rx:/defesa civil|compdec|conting|desastre|abrigo|ajuda humanit|alerta de chuva/,unidade:/gabinete|administra|governo/,
  desc:'O PCA não prevê a estrutura municipal de proteção e defesa civil: COMPDEC criada em lei, plano de contingência, kits de resposta e obras de prevenção (encostas, drenagem crítica).',valor_ref:180000,
  rotas:[{r:'Defesa Civil nacional (MIDR/SEDEC, sistema S2iD): apoio a prevenção e transferências para resposta e recuperação após reconhecimento federal (Lei 12.340/2010)',acao:'Cadastrar o município e o coordenador no S2iD e verificar chamamento de prevenção vigente (a confirmar)'},
   {r:'Transferegov: convênio ou contrato de repasse com o MIDR para prevenção e obras de contenção',acao:'Consultar programas abertos para o CNPJ do município no Transferegov (a confirmar)'},
   {r:'Novo PAC Seleções: eixo de prevenção a desastres (contenção de encostas e drenagem)',acao:'Verificar se há seleção aberta no ciclo vigente e o calendário (a confirmar)'},
   {r:'Transferência especial ou emenda individual/de bancada (art. 166-A da Constituição)',acao:'Levar a demanda à bancada com plano de trabalho e orçamento prontos'},
   {r:'Programa estadual de Defesa Civil (coordenadoria estadual — CEDEC)',acao:'Consultar a CEDEC sobre kits, veículos, capacitação e convênios (a confirmar)'}]},
 {k:'saneamento',t:'Plano Municipal de Saneamento Básico (PMSB)',rx:/saneamento|pmsb|abastecimento de agua|esgotamento/,unidade:/obra|infra|meio ambiente|saude/,
  desc:'Sem previsão de elaboração/revisão do PMSB, condição para acessar recursos federais de saneamento.',valor_ref:150000,
  rotas:[{r:'Funasa / Ministério das Cidades: apoio à elaboração de planos e obras de saneamento',acao:'Verificar edital/seleção vigente para municípios do porte (a confirmar)'},{r:'Transferegov: convênio para saneamento',acao:'Consultar programas abertos (a confirmar)'},{r:'Emenda parlamentar',acao:'Apresentar à bancada com termo de referência'}]},
 {k:'residuos',t:'Plano de gestão integrada de resíduos sólidos (PGIRS)',rx:/residuo|pgirs|aterro|coleta seletiva/,unidade:/meio ambiente|obra|infra/,
  desc:'Sem previsão do PGIRS nem de contratações de manejo de resíduos.',valor_ref:90000,
  rotas:[{r:'Ministério do Meio Ambiente / programas estaduais de resíduos',acao:'Verificar seleção vigente (a confirmar)'},{r:'Consórcio público regional de resíduos',acao:'Avaliar adesão a consórcio existente'}]},
 {k:'drenagem',t:'Drenagem urbana e manejo de águas pluviais',rx:/drenagem|galeria|aguas pluviais|bueiro|micro ?drenagem/,unidade:/obra|infra/,
  desc:'Sem obra ou projeto de drenagem no plano, apesar de ser demanda recorrente das cidades.',valor_ref:600000,
  rotas:[{r:'Novo PAC Seleções: drenagem urbana (Ministério das Cidades)',acao:'Verificar seleção vigente (a confirmar)'},{r:'Transferegov: contrato de repasse (CAIXA)',acao:'Consultar programas abertos (a confirmar)'}]}
];
function radar(m){ const it=(m.pca&&m.pca.itens)||[]; return LACUNAS.map(L=>{ const achados=it.filter(x=>L.rx.test(norm(x.descricao))); const reg=Object.values(m.lacunas).find(l=>l.k===L.k); return {...L,prevista:achados.length>0,achados,registrada:reg||null}; }); }

/* ---------- Execução: contrato (M0) ---------- */
function contratoModelo(m,valor){ const ano=new Date().getFullYear(); const ini=hoje(); const uns=Object.values(m.base.unidades);
 return {numero:'',valor:valor||37297,vigencia_ini:ini,vigencia_fim:ano+'-12-31',prorrogacao_automatica:true,exercicios:[ano+1,ano],norma_local:'',portal:'',processo:'',execucao:'remota',
  modelo_pagamento:'fases',fases:[{k:'F1',t:'Plano de trabalho e diagnóstico de conformidade',prazo:'3 dias úteis da ordem de serviço',dias_uteis:3,exercicio:null},
   {k:'F2',t:'PCA '+(ano+1)+': coleta, consolidação (curva ABC e calendário), aprovação e publicação com dossiê',prazo:'30 dias',dias:30,exercicio:ano+1},
   {k:'F3',t:'PCA '+ano+' (remanescente): consolidação, aprovação e publicação com dossiê',prazo:'20 dias',dias:20,exercicio:ano},
   {k:'F4',t:'Capacitação da equipe e relatório final',prazo:'até o fim da vigência',dias:null,exercicio:null}],
  parcelas:[{id:'P1',t:'1ª parcela (50%) — após o recebimento definitivo da Fase 2',pct:50,fases:['F2']},{id:'P2',t:'2ª parcela (50%) — após o recebimento definitivo das Fases 3 e 4',pct:50,fases:['F3','F4']}],
  aceite:{prov_du:0,def_du:5,correcao_du:5},pagamento:{base:'definitivo',dias:15,uteis:true,regra:'até 15 dias úteis da NF-e atestada, condicionado à regularidade fiscal; vedado pagamento antecipado'},
  fiscal:'',gestor:'',pontos_focais:Object.fromEntries(uns.map(u=>[u.id,''])),meta_capac_h:8,capac_formato:'presencial ou on-line ao vivo',cofre_ref:'',canais:['pncp','sitio']}; }
function paramFaltando(m){ const c=m.contrato; if(!c) return ['contrato não parametrizado']; const f=[];
 [['numero','nº do contrato'],['valor','valor'],['vigencia_ini','início da vigência'],['vigencia_fim','fim da vigência'],['fiscal','fiscal do contratante'],['gestor','gestor do contratante'],['meta_capac_h','meta de capacitação (h)']].forEach(([k,t])=>{ if(!String(c[k]==null?'':c[k]).trim()||c[k]===0) f.push(t); });
 if(!(c.exercicios||[]).length) f.push('exercício(s)-alvo'); if(!(c.fases||[]).length) f.push('fases contratadas'); if(!c.modelo_pagamento) f.push('modelo de pagamento');
 if(c.modelo_pagamento==='fases'&&Math.round(soma(c.parcelas||[],p=>p.pct))!==100) f.push('parcelas não somam 100%');
 Object.values(m.base.unidades).forEach(u=>{ if(!String((c.pontos_focais||{})[u.id]||'').trim()) f.push('ponto focal de '+u.nome); });
 if(!String(c.norma_local||'').trim()) f.push('norma local do PCA (nº/data ou "inexistente")');
 return f; }

/* ---------- M1: diagnóstico e recursos ---------- */
function alertasRecursos(m){ const al=[]; const lim=addDias(hoje(),60);
 Object.values(m.recursos).forEach(r=>{ if(r.vigencia_fim&&r.vigencia_fim<hoje()) al.push({nivel:'red',r,txt:r.numero+' ('+r.concedente+'): vigência encerrada em '+fmtD(r.vigencia_fim)});
  else if(r.vigencia_fim&&r.vigencia_fim<=lim) al.push({nivel:'amber',r,txt:r.numero+': vigência termina em '+fmtD(r.vigencia_fim)+' (menos de 60 dias)'});
  if(r.degrau==='em_risco') al.push({nivel:'red',r,txt:r.numero+': recurso marcado em risco'}); });
 Object.values(m.dfds).filter(d=>d.status!=='devolvido'&&d.recurso_id&&m.recursos[d.recurso_id]).forEach(d=>{ const r=m.recursos[d.recurso_id]; if(r.vigencia_fim&&d.data_desejada&&r.vigencia_fim<d.data_desejada) al.push({nivel:'red',r,d,txt:'O instrumento '+r.numero+' vence em '+fmtD(r.vigencia_fim)+', antes da data desejada do item "'+d.descricao+'" ('+fmtD(d.data_desejada)+')'}); });
 return al; }

/* ---------- M2: duplicidades ---------- */
function dfdsEx(m,ex){ return Object.values(m.dfds).filter(d=>String(d.exercicio)===String(ex)); }
function duplicidades(m,ex){ const L=dfdsEx(m,ex).filter(d=>d.status!=='devolvido'); const out=[]; const lim=P.st.cfg.dup_limiar;
 for(let i=0;i<L.length;i++) for(let j=i+1;j<L.length;j++){ const a=L[i],b=L[j]; if(a.unidade_id===b.unidade_id||a.categoria!==b.categoria) continue; if(a.grupo&&a.grupo===b.grupo&&a.dup_resolvida&&b.dup_resolvida) continue; const s=similar(a.descricao,b.descricao); if(s>=lim) out.push({a,b,s}); }
 return out; }

/* ---------- M3: consolidação com a trava do PCA ---------- */
function modalidadeSug(cat,valor,cfg){ cfg=cfg||P.st.cfg; if(cat==='obra') return valor<=cfg.teto_eng?'dispensa':(valor<=3300000?'pregao':'concorrencia'); return valor<=cfg.teto_dispensa?'dispensa':'pregao'; }
function avaliarConsolidacao(m,ex){ const cfg=P.st.cfg; const L=dfdsEx(m,ex).filter(d=>d.status==='validado'); const dups=duplicidades(m,ex); const dupIds=new Set(); dups.forEach(p=>{ dupIds.add(p.a.id); dupIds.add(p.b.id); });
 const ok=[],bloq=[],capt=[]; const porFonte={};
 L.forEach(d=>{ const mot=[]; const r=d.recurso_id?m.recursos[d.recurso_id]:null; const v=(+d.qtd||0)*(+d.valor_unit||0);
  if(!r&&!String(d.dotacao||'').trim()) mot.push('sem fonte de recurso nem dotação orçamentária identificada');
  if(dupIds.has(d.id)) mot.push('duplicidade não resolvida com outra unidade');
  if(r&&r.vigencia_fim&&d.data_desejada&&r.vigencia_fim<d.data_desejada) mot.push('data desejada ('+fmtD(d.data_desejada)+') depois do fim da vigência do instrumento '+r.numero+' ('+fmtD(r.vigencia_fim)+')');
  if(!d.data_desejada) mot.push('sem data desejada');
  if(mot.length) bloq.push({d,mot,destino:(mot[0].startsWith('sem fonte')?'captacao':'resolver')}); else { ok.push(d); if(r){ porFonte[r.id]=(porFonte[r.id]||0)+v; } } });
 // (iv) soma por fonte maior que o saldo do instrumento: bloqueia os itens daquela fonte que estouram, do menor para o maior prioridade
 Object.entries(porFonte).forEach(([rid,tot])=>{ const r=m.recursos[rid]; const saldo=+r.saldo||0; if(r.tipo==='dotacao'||!saldo||tot<=saldo) return; let acc=0; ok.filter(d=>d.recurso_id===rid).sort((a,b)=>(+a.prioridade||3)-(+b.prioridade||3)).forEach(d=>{ const v=(+d.qtd||0)*(+d.valor_unit||0); acc+=v; if(acc>saldo){ bloq.push({d,mot:['soma dos itens da fonte '+r.numero+' ('+fmtR(tot)+') maior que o saldo do instrumento ('+fmtR(saldo)+')'],destino:'resolver'}); } }); });
 const bset=new Set(bloq.map(b=>b.d.id)); const final=ok.filter(d=>!bset.has(d.id));
 final.forEach(d=>{ const r=d.recurso_id?m.recursos[d.recurso_id]:null; if(r&&r.tipo!=='dotacao'&&degrau(r.degrau).n<4&&!String(d.dotacao||'').trim()) capt.push(d); });
 return {ok:final,bloq,capt,dups,porFonte}; }
function curvaABC(itens){ const L=itens.map(d=>({d,v:(+d.qtd||0)*(+d.valor_unit||0)})).sort((a,b)=>b.v-a.v); const tot=soma(L,x=>x.v); let acc=0; return L.map(x=>{ acc+=x.v; const pc=tot?acc/tot:0; return {...x,acum:pc,classe:pc<=0.8||(x===L[0])?'A':(pc<=0.95?'B':'C')}; }); }
function calendario(itens,cfg){ cfg=cfg||P.st.cfg; return itens.map(d=>{ const v=(+d.qtd||0)*(+d.valor_unit||0); const mod=d.modalidade||modalidadeSug(d.categoria,v,cfg); const mk=cfg.marcos[mod]||cfg.marcos.pregao; const dd=d.data_desejada;
  return {d,v,mod,etp:addDias(dd,-mk.etp),publicacao:addDias(dd,-mk.publicacao),sessao:addDias(dd,-mk.sessao),contratacao:dd,atrasado:addDias(dd,-mk.etp)<hoje()}; }).sort((a,b)=>a.contratacao<b.contratacao?-1:1); }
function versoes(m,ex){ return (m.versoes[ex]||[]); }
function versaoAtual(m,ex){ const v=versoes(m,ex); return v[v.length-1]||null; }
function versaoAprovada(m,ex){ const v=versoes(m,ex).filter(x=>x.estado==='aprovado'); return v[v.length-1]||null; }
function itensDaVersao(m,vv){ return (vv&&vv.itens||[]).map(id=>m.dfds[id]).filter(Boolean); }

/* ---------- M5: dossiê ---------- */
const CANAIS={pncp:'PNCP (Portal Nacional de Contratações Públicas)',sitio:'Sítio oficial do município',transparencia:'Portal da Transparência',diario:'Diário Oficial'};
function faltasDossie(m,ex){ const f=[]; const va=versaoAprovada(m,ex); if(!va) f.push('não há versão aprovada do PCA '+ex+' pela autoridade competente'); const canais=(m.contrato&&m.contrato.canais)||['pncp','sitio']; const pub=m.pub[ex]||{};
 canais.forEach(c=>{ const x=pub[c]; if(!x) f.push('comprovante de publicação faltando: '+CANAIS[c]); else if(!x.link&&!x.arquivo_hash) f.push('comprovante sem link nem arquivo: '+CANAIS[c]); else if(va&&x.versao&&x.versao!==va.v) f.push('comprovante de '+CANAIS[c]+' é da versão v'+x.versao+', não da aprovada v'+va.v); });
 return f; }

/* ---------- M6: capacitação ---------- */
function capacSaldo(m){ const meta=+((m.contrato&&m.contrato.meta_capac_h)||0); const feita=soma(m.capac.filter(s=>(s.presenca||[]).length),s=>+s.horas||0); return {meta,feita,saldo:Math.max(0,meta-feita)}; }

/* ---------- M7: medição e faturamento ---------- */
function estadoFase(m,k){ const f=m.med[k]||{}; if(f.definitivo) return 'definitivo'; if(f.provisorio) return 'provisorio'; if(f.devolvido_motivo) return 'devolvido'; if(f.entregue) return 'entregue'; return 'pendente'; }
const EST_FASE={pendente:['A entregar','#94A3B8'],entregue:['Entregue (aguarda provisório)','#F59E0B'],provisorio:['Recebido provisoriamente','#3B82F6'],definitivo:['Recebido definitivamente','#16A34A'],devolvido:['Devolvido para correção','#DC2626']};
function faltasMedicao(m,parcela){ const c=m.contrato; const f=[]; if(!c) return ['contrato não parametrizado'];
 const fases=parcela.fases||[]; fases.forEach(k=>{ const fa=(c.fases||[]).find(x=>x.k===k); const e=estadoFase(m,k); if(e!=='definitivo') f.push((fa?fa.k+' — '+fa.t:k)+': sem recebimento definitivo ('+EST_FASE[e][0].toLowerCase()+')');
  if(fa&&fa.exercicio&&!m.dossie[fa.exercicio]) f.push(fa.k+': dossiê de evidências da publicação do PCA '+fa.exercicio+' não gerado'+(faltasDossie(m,fa.exercicio).length?' ('+faltasDossie(m,fa.exercicio).join('; ')+')':''));
  if(fa&&/capacita/i.test(fa.t)){ const cs=capacSaldo(m); if(cs.saldo>0) f.push(fa.k+': capacitação com '+fmtN(cs.saldo,1)+' h restantes da meta de '+cs.meta+' h'); } });
 return f; }
function dataLimitePag(c,baseISO){ const p=c.pagamento||{}; if(c.modelo_pagamento==='mensal') return dia10MesSeguinte(baseISO); return p.uteis?addDU(baseISO,+p.dias||0):addDias(baseISO,+p.dias||0); }
function parcelasMensais(c){ const ini=new Date(c.vigencia_ini+'T12:00:00'), fim=new Date(c.vigencia_fim+'T12:00:00'); const L=[]; const d=new Date(ini); let i=1; const n=Math.max(1,(fim.getFullYear()-ini.getFullYear())*12+fim.getMonth()-ini.getMonth()+1);
 while(d<=fim&&i<=n){ L.push({id:'M'+i,t:'Mensalidade '+i+'/'+n+' ('+d.toLocaleDateString('pt-BR',{month:'long',year:'numeric'})+')',pct:100/n,fases:[],mes:d.toISOString().slice(0,7)}); d.setMonth(d.getMonth()+1); i++; } return L; }
function parcelasDo(c){ if(!c) return []; if(c.modelo_pagamento==='mensal') return parcelasMensais(c); if(c.modelo_pagamento==='unica') return [{id:'U',t:'Parcela única (100%) — após a entrega do PCA consolidado e revisado, com ateste',pct:100,fases:(c.fases||[]).map(f=>f.k)}]; return c.parcelas||[]; }

/* ---------- M8: planejado × executado ---------- */
const SIT_EXEC={nao_iniciado:'Não iniciado',em_preparo:'Em preparo',publicado:'Publicado',contratado:'Contratado',executado:'Executado',cancelado:'Cancelado'};
function planejadoExecutado(m,ex){ const va=versaoAprovada(m,ex); const itens=itensDaVersao(m,va); return itens.map(d=>{ const e=m.exec[d.id]||{}; const est=(+d.qtd||0)*(+d.valor_unit||0); const real=+e.valor_contratado||0; const exc=m.excecoes[d.id];
  const precisa=(e.situacao==='cancelado')||(real&&real>est*1.25); return {d,est,real,sit:e.situacao||'nao_iniciado',processo:e.processo||'',exc,precisaJust:precisa&&!exc}; }); }
function riscos(m,ex){ const R=[]; alertasRecursos(m).forEach(a=>R.push({nivel:a.nivel==='red'?'Alto':'Médio',txt:a.txt}));
 const va=versaoAprovada(m,ex); if(va){ calendario(itensDaVersao(m,va)).filter(c=>c.atrasado&&!(m.exec[c.d.id]&&['publicado','contratado','executado'].includes(m.exec[c.d.id].situacao))).forEach(c=>R.push({nivel:'Médio',txt:'"'+c.d.descricao+'": a fase preparatória (ETP/TR) já deveria ter começado em '+fmtD(c.etp)}));
  (va.captacao||[]).forEach(id=>{ const d=m.dfds[id]; if(d) R.push({nivel:'Médio',txt:'"'+d.descricao+'" depende de captação: recurso ainda em "'+degrau((m.recursos[d.recurso_id]||{}).degrau).t+'"'}); }); }
 planejadoExecutado(m,ex).filter(x=>x.precisaJust).forEach(x=>R.push({nivel:'Alto',txt:'"'+x.d.descricao+'" saiu do plano ('+SIT_EXEC[x.sit]+(x.real?', contratado por '+fmtR(x.real):'')+') sem exceção justificada'}));
 return R; }

/* =====================================================================
   MOTOR DE PDF COM PAPEL TIMBRADO (sem dependências)
   Helvetica WinAnsi, texto justificado, tabelas, imagem JPEG do timbrado em todas as páginas,
   linha da unidade emissora abaixo do timbrado e rodapé com conferência e paginação.
   ===================================================================== */
const WH=[278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,350,556,350,222,556,333,1000,556,556,333,1000,667,333,1000,350,611,350,350,222,222,333,333,350,556,1000,333,1000,500,333,944,350,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500];
const WB=[278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,350,556,350,278,556,500,1000,556,556,333,1000,667,333,1000,350,611,350,350,278,278,500,500,350,556,1000,333,1000,556,333,944,350,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556];
const CP={'€':128,'‚':130,'ƒ':131,'„':132,'…':133,'†':134,'‡':135,'ˆ':136,'‰':137,'Š':138,'‹':139,'Œ':140,'Ž':142,'‘':145,'’':146,'“':147,'”':148,'•':149,'–':150,'—':151,'˜':152,'™':153,'š':154,'›':155,'œ':156,'ž':158,'Ÿ':159,'☑':'[X]','☐':'[ ]','✓':'v','✔':'v','→':'->','−':'-','≥':'>=','≤':'<=','×':215,'º':186,'ª':170,'§':167};
function enc(s){ const o=[]; for(const ch of String(s==null?'':s)){ const c=ch.codePointAt(0); if(c===9){o.push(32);continue;} if(c>=32&&c<127||c>=160&&c<=255){o.push(c);continue;} const mm=CP[ch]; if(typeof mm==='number') o.push(mm); else if(typeof mm==='string') for(const x of mm) o.push(x.charCodeAt(0)); else if(c>255) o.push(63); } return o; }
const larg=(cs,b,sz)=>cs.reduce((s,c)=>s+((b?WB:WH)[c-32]||556),0)*sz/1000;
const pstr=(cs)=>'('+cs.map(c=>c===40?'\\(':c===41?'\\)':c===92?'\\\\':String.fromCharCode(c)).join('')+')';
const n2=(v)=>(Math.round(v*100)/100).toString();
function quebra(txt,b,sz,w){ const out=[]; for(const par of String(txt==null?'':txt).split('\n')){ const pal=par.split(/ +/).filter(x=>x!==''); let cur=[]; const cabe=(arr)=>larg(enc(arr.join(' ')),b,sz)<=w;
  for(const p of pal){ if(cur.length&&!cabe([...cur,p])){ out.push(cur.join(' ')); cur=[]; } if(!cur.length&&!cabe([p])){ let pd=''; for(const ch of p){ if(larg(enc(pd+ch),b,sz)>w&&pd){ out.push(pd); pd=''; } pd+=ch; } cur=[pd]; continue; } cur.push(p); } out.push(cur.join(' ')); } return out; }
function b64bin(dataUrl){ const b=String(dataUrl||'').split(',')[1]||''; try{ return atob(b); }catch(e){ return ''; } }
/* cab: {img (dataURL JPEG), w, h, linhas:[{t,b}]}  rod: texto do rodapé */
function gerarPDF(pags,titulo,cab,rod){
 const PW=595.28, PH=841.89, ML=60, MR=60, MB=62, LW=PW-ML-MR;
 const imgW=PW-50, imgH=cab&&cab.img&&cab.w?Math.min(92,imgW*cab.h/cab.w):0; const imgDW=imgH&&cab.w?Math.min(imgW,imgH*cab.w/cab.h):0;
 const linhasCab=(cab&&cab.linhas)||[]; const MT=24+imgH+8+linhasCab.length*11+14;
 const paginas=[]; let ops=null, y=0;
 const nova=()=>{ ops=[]; paginas.push(ops); y=PH-MT; };
 const cabe=(h)=>{ if(y-h<MB) nova(); };
 const texto=(cs,x,yy,b,sz,tw)=>{ ops.push('BT /'+(b?'F2':'F1')+' '+n2(sz)+' Tf '+(tw?n2(tw)+' Tw ':'0 Tw ')+n2(x)+' '+n2(yy)+' Td '+pstr(cs)+' Tj ET'); };
 for(const pg of pags){ nova();
  for(const x of pg){ if(!x) continue;
   if(x.pb){ nova(); continue; }
   if(x.tab){ const T=x.tab, sz=T.sz||x.sz||8.6, ld=sz*1.28; const tot=T.w.reduce((a,b)=>a+b,0); const wsc=T.w.map(v=>v/tot*LW);
    T.rows.forEach((r,i)=>{ const neg=(j)=>(T.head&&i===0)||(T.total&&i===T.rows.length-1); const ls=r.map((c,j)=>quebra(String(c==null?'':c),neg(j),sz,wsc[j]-7)); const h=Math.max(...ls.map(l=>l.length))*ld+5;
     if(T.head&&i===0) cabe(h+ld*2+5); else cabe(h); let xx=ML;
     r.forEach((c,j)=>{ if(T.head&&i===0) ops.push('0.89 0.91 0.94 rg '+n2(xx)+' '+n2(y-h)+' '+n2(wsc[j])+' '+n2(h)+' re f 0 g'); ops.push('0.55 G 0.4 w '+n2(xx)+' '+n2(y-h)+' '+n2(wsc[j])+' '+n2(h)+' re S');
      const dir=/^[R$\s\d.,%-]+$/.test(String(c))&&/\d/.test(String(c))&&j>0; ls[j].forEach((l,k)=>{ const cs=enc(l); const lx=dir?xx+wsc[j]-3.5-larg(cs,neg(j),sz):xx+3.5; texto(cs,lx,y-2.5-sz-k*ld+1.5,neg(j),sz); }); xx+=wsc[j]; });
     y-=h; });
    y-=5+(x.sp||0)*7; continue; }
   if(x.assin){ cabe(70); y-=38; const w=200; const xx=ML+(LW-w)/2; ops.push('0 G 0.6 w '+n2(xx)+' '+n2(y)+' m '+n2(xx+w)+' '+n2(y)+' l S'); [x.assin[0],x.assin[1]].forEach((t,k)=>{ if(!t) return; const cs=enc(t); texto(cs,ML+(LW-larg(cs,k===0,9))/2,y-12-k*11,k===0,9); }); y-=36; continue; }
   const sz=x.sz||10, ld=sz*1.34, b=!!x.b; const ls=quebra(x.t,b,sz,LW-(x.ind||0)); if(b&&x.h) cabe(ld*2+30);
   ls.forEach((l,k)=>{ cabe(ld); const cs=enc(l), w=larg(cs,b,sz); let lx=ML+(x.ind||0), tw=0; if(x.al==='c') lx=ML+(LW-w)/2; else if(x.al==='r') lx=ML+LW-w; else if(x.j&&k<ls.length-1){ const esp=cs.filter(c=>c===32).length; if(esp) tw=(LW-(x.ind||0)-w)/esp; } texto(cs,lx,y-sz,b,sz,tw); y-=ld; });
   y-=3+(x.sp||0)*7; } }
 // cabeçalho (timbrado + unidade emissora) e rodapé em todas as páginas
 paginas.forEach((o,i)=>{ const top=[]; if(imgH){ top.push('q '+n2(imgDW)+' 0 0 '+n2(imgH)+' '+n2((PW-imgDW)/2)+' '+n2(PH-24-imgH)+' cm /Im1 Do Q'); }
  let yy=PH-24-imgH-8; linhasCab.forEach(l=>{ const cs=enc(l.t); const sz=l.b?9:7.6; top.push('BT /'+(l.b?'F2':'F1')+' '+sz+' Tf 0.15 g '+n2((PW-larg(cs,l.b,sz))/2)+' '+n2(yy-sz)+' Td '+pstr(cs)+' Tj ET 0 g'); yy-=11; });
  top.push('0.7 G 0.5 w '+ML+' '+n2(yy-4)+' m '+n2(PW-MR)+' '+n2(yy-4)+' l S'); o.unshift(...top);
  o.push('0.7 G 0.4 w '+ML+' 50 m '+n2(PW-MR)+' 50 l S'); const rr=quebra(rod||'',false,6.8,LW-95); rr.slice(0,2).forEach((l,k)=>o.push('BT /F1 6.8 Tf 0.4 g '+ML+' '+n2(40-k*8.5)+' Td '+pstr(enc(l))+' Tj ET 0 g'));
  const cs=enc('Página '+(i+1)+' de '+paginas.length); o.push('BT /F1 7.5 Tf 0.4 g '+n2(PW-MR-larg(cs,false,7.5))+' 40 Td '+pstr(cs)+' Tj ET 0 g'); });
 const objs=[]; const add=(s)=>{ objs.push(s); return objs.length; };
 const cat=add(''), pai=add(''), f1=add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'), f2=add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
 let im=0; if(imgH){ const bin=b64bin(cab.img); im=add('<< /Type /XObject /Subtype /Image /Width '+cab.w+' /Height '+cab.h+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+bin.length+' >>\nstream\n'+bin+'\nendstream'); }
 const kids=[]; for(const o of paginas){ const s=o.join('\n'); const c=add('<< /Length '+s.length+' >>\nstream\n'+s+'\nendstream'); kids.push(add('<< /Type /Page /Parent '+pai+' 0 R /MediaBox [0 0 '+PW+' '+PH+'] /Resources << /Font << /F1 '+f1+' 0 R /F2 '+f2+' 0 R >>'+(im?' /XObject << /Im1 '+im+' 0 R >>':'')+' >> /Contents '+c+' 0 R >>')); }
 objs[cat-1]='<< /Type /Catalog /Pages '+pai+' 0 R >>'; objs[pai-1]='<< /Type /Pages /Kids ['+kids.map(k=>k+' 0 R').join(' ')+'] /Count '+kids.length+' >>';
 const info=add('<< /Title '+pstr(enc(String(titulo||'Documento')))+' /Producer (PRUMO - Portal Certame360) /Creator (PRUMO - Portal Certame360) >>');
 let bin='%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'; const off=[]; objs.forEach((s,i)=>{ off.push(bin.length); bin+=(i+1)+' 0 obj\n'+s+'\nendobj\n'; });
 const xr=bin.length; bin+='xref\n0 '+(objs.length+1)+'\n0000000000 65535 f \n'+off.map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('');
 bin+='trailer\n<< /Size '+(objs.length+1)+' /Root '+cat+' 0 R /Info '+info+' 0 R >>\nstartxref\n'+xr+'\n%%EOF';
 const u=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++) u[i]=bin.charCodeAt(i)&255; return {bytes:u,paginas:paginas.length}; }
function baixar(blob,nome){ if(window._prumoSemDownload){ window._prumoBaixados=(window._prumoBaixados||[]); window._prumoBaixados.push({nome,tam:blob.size}); return; } const url=URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download=nome; a.rel='noopener'; a.style.display='none'; document.body.appendChild(a); a.click(); setTimeout(()=>{ URL.revokeObjectURL(url); a.remove(); },4000); }
const nomeArq=(s)=>String(s||'documento').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^\w.-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,90)||'documento';

/* ---------- Timbrados gerados (sintético e Certame360) ---------- */
function canvasJPEG(desenha,w,h){ const c=document.createElement('canvas'); c.width=w; c.height=h; const g=c.getContext('2d'); g.fillStyle='#fff'; g.fillRect(0,0,w,h); desenha(g,w,h); return {img:c.toDataURL('image/jpeg',0.88),w,h}; }
function timbradoSintetico(nome,uf){ return canvasJPEG((g,w,h)=>{ // brasão fictício (escudo genérico) + nome
  g.save(); g.translate(70,h/2); g.fillStyle='#1E3A8A'; g.beginPath(); g.moveTo(-42,-52); g.lineTo(42,-52); g.lineTo(42,8); g.quadraticCurveTo(42,46,0,60); g.quadraticCurveTo(-42,46,-42,8); g.closePath(); g.fill();
  g.fillStyle='#FACC15'; g.beginPath(); g.moveTo(-30,-40); g.lineTo(30,-40); g.lineTo(30,6); g.quadraticCurveTo(30,36,0,47); g.quadraticCurveTo(-30,36,-30,6); g.closePath(); g.fill();
  g.fillStyle='#166534'; g.beginPath(); g.moveTo(-30,10); g.lineTo(-8,-14); g.lineTo(6,2); g.lineTo(16,-8); g.lineTo(30,8); g.lineTo(30,10); g.quadraticCurveTo(30,36,0,47); g.quadraticCurveTo(-30,36,-30,10); g.fill(); g.restore();
  g.fillStyle='#0F172A'; g.font='bold 34px Helvetica, Arial, sans-serif'; g.fillText('PREFEITURA MUNICIPAL DE '+String(nome).toUpperCase(),135,62);
  g.font='22px Helvetica, Arial, sans-serif'; g.fillStyle='#334155'; g.fillText('Estado Fictício ('+uf+') · documento de demonstração sem valor oficial',135,98);
  g.fillStyle='#1E3A8A'; g.fillRect(135,116,w-170,5); g.fillStyle='#FACC15'; g.fillRect(135,121,w-170,3); },1400,150); }
function timbradoCertame(){ return canvasJPEG((g,w,h)=>{ g.fillStyle='#0A1428'; g.fillRect(0,0,w,h); g.fillStyle='#F59E0B'; g.fillRect(0,h-8,w,8); g.fillStyle='#F59E0B'; g.fillRect(40,38,58,58); g.fillStyle='#0A1428'; g.font='bold 44px Helvetica, Arial, sans-serif'; g.fillText('C',55,83);
  g.fillStyle='#fff'; g.font='bold 40px Helvetica, Arial, sans-serif'; g.fillText('CERTAME360',120,72); g.font='22px Helvetica, Arial, sans-serif'; g.fillStyle='#CBD5E1'; g.fillText('Licitações de ponta a ponta · PRUMO — consultoria de planejamento e contratações públicas',120,104); },1400,140); }
let _tbC=null; const tbCertame=()=>_tbC||(_tbC=timbradoCertame());
function imgParaJPEG(file){ return new Promise((res,rej)=>{ const fr=new FileReader(); fr.onload=()=>{ const im=new Image(); im.onload=()=>{ const maxW=1600; const k=Math.min(1,maxW/im.width); const w=Math.round(im.width*k), h=Math.round(im.height*k); res(canvasJPEG(g=>g.drawImage(im,0,0,w,h),w,h)); }; im.onerror=()=>rej(new Error('imagem inválida')); im.src=fr.result; }; fr.onerror=rej; fr.readAsDataURL(file); }); }

/* ---------- Cabeçalho da unidade emissora ---------- */
function cabUnidade(m,unidadeId){ const d=m.base.dados, u=unidadeId?m.base.unidades[unidadeId]:null; const t=m.base.timbrado||{};
 const l1=u?String(u.nome).toUpperCase():String(d.razao||('Prefeitura Municipal de '+m.nome)).toUpperCase();
 const l2=u?[u.cnpj?'CNPJ '+u.cnpj:'CNPJ do município '+(d.cnpj||''),u.endereco,'Responsável: '+u.responsavel+(u.cargo?' ('+u.cargo+')':'')].filter(Boolean).join(' · '):[d.cnpj?'CNPJ '+d.cnpj:'',d.endereco,d.autoridade?(d.cargo_autoridade||'Prefeito(a)')+': '+d.autoridade:''].filter(Boolean).join(' · ');
 return {img:t.img,w:t.w,h:t.h,linhas:[{t:l1,b:true},{t:l2}]}; }

/* =====================================================================
   DOCUMENTOS GERADOS + CONFERÊNCIA DE CONSISTÊNCIA (trava de emissão)
   Todo documento: base documental completa, dados da unidade certa, nenhum dado de outra unidade,
   objeto idêntico entre peças, datas × vigência, valores × teto, campos obrigatórios. Falhou = bloqueia.
   ===================================================================== */
const T=(t,o)=>Object.assign({t},o||{});
const H=(t)=>({t,b:true,sz:10.5,h:true,sp:0.3});
const PAR=(t)=>({t,j:true,sp:0.3});
const TIT=(t,sub)=>[{t,b:true,sz:13,al:'c'},sub?{t:sub,al:'c',sz:9.5,sp:1}:{t:'',sp:0.5}];
const tab=(w,rows,o)=>({tab:Object.assign({w,rows,head:true},o||{}),sp:0.6});
const local=(m)=>(m.nome+(m.uf?'/'+m.uf:''))+', '+new Date().toLocaleDateString('pt-BR',{day:'2-digit',month:'long',year:'numeric'})+'.';
function textoDoc(pags){ const out=[]; (pags||[]).forEach(pg=>(pg||[]).forEach(x=>{ if(!x) return; if(x.t) out.push(x.t); if(x.tab) x.tab.rows.forEach(r=>out.push(r.join(' '))); if(x.assin) out.push(x.assin.join(' ')); })); return out.join('\n'); }
function conferir(m,doc){ const mot=[]; if(!doc.semBase) faltasBase(m,doc.unidade_id).forEach(f=>mot.push('Base documental incompleta: '+f));
 const txt=norm(textoDoc(doc.pags)); const M=doc.meta||{};
 if(doc.unidade_id){ Object.values(m.base.unidades).filter(u=>u.id!==doc.unidade_id).forEach(u=>{ if(u.nome&&txt.includes(norm(u.nome))) mot.push('Dado de outra unidade na peça: "'+u.nome+'" aparece num documento de '+((m.base.unidades[doc.unidade_id]||{}).nome||'outra unidade')); if(u.cnpj&&u.cnpj!==(m.base.unidades[doc.unidade_id]||{}).cnpj&&txt.includes(norm(u.cnpj))) mot.push('CNPJ de outra unidade ('+u.nome+') na peça'); }); }
 if(/\bundefined\b|\bnan\b|\[object object\]/.test(txt)) mot.push('Campo vazio ou inválido no texto da peça');
 const objs=(M.objetos||[]).map(o=>norm(o).trim()).filter(Boolean); if(objs.length>1&&new Set(objs).size>1) mot.push('Objeto diferente entre as peças do mesmo processo');
 (M.datas||[]).forEach(d=>{ if(!d.d){ if(d.obrig) mot.push('Data obrigatória ausente: '+d.rot); return; } if(d.max&&d.d>d.max) mot.push(d.rot+' ('+fmtD(d.d)+') depois de '+d.maxRot+' ('+fmtD(d.max)+')'); if(d.min&&d.d<d.min) mot.push(d.rot+' ('+fmtD(d.d)+') antes de '+d.minRot+' ('+fmtD(d.min)+')'); });
 (M.valores||[]).forEach(v=>{ if(v.max!=null&&v.v>v.max+0.005) mot.push(v.rot+' ('+fmtR(v.v)+') acima de '+v.maxRot+' ('+fmtR(v.max)+')'); if(v.igual!=null&&Math.abs(v.v-v.igual)>0.01) mot.push(v.rot+' ('+fmtR(v.v)+') diferente de '+v.igualRot+' ('+fmtR(v.igual)+')'); if(v.min!=null&&v.v<v.min) mot.push(v.rot+' abaixo do mínimo ('+v.minRot+')'); });
 (M.obrig||[]).forEach(o=>{ if(!String(o.v==null?'':o.v).trim()) mot.push('Campo obrigatório vazio: '+o.rot); });
 (M.regras||[]).forEach(r=>mot.push(r));
 return [...new Set(mot)]; }
async function emitir(m,doc,opts={}){ const mot=conferir(m,doc);
 if(mot.length){ await registrar('doc_bloqueado',{mun:m.id,tipo:doc.tipo,titulo:doc.titulo,unidade_id:doc.unidade_id||null,ref:doc.ref||null,motivos:mot,pacote:doc.pacote||null},{mun:m.id}); if(!opts.silencioso) aviso('Geração BLOQUEADA — '+doc.titulo+':\n• '+mot.join('\n• '),'erro'); render(); return {ok:false,motivos:mot}; }
 const cab=doc.cab||cabUnidade(m,doc.unidade_id); const rod='PRUMO · Certame360 · '+doc.titulo+' · conferência de consistência aprovada em '+fmtDH(hojeISO())+(m.sintetico?' · DEMONSTRAÇÃO com dados fictícios, sem valor oficial':'')+(doc.rodape?' · '+doc.rodape:'');
 const r=gerarPDF(doc.pags,doc.titulo,cab,rod); const hash=await sha256(r.bytes);
 await registrar('doc_emitido',{mun:m.id,tipo:doc.tipo,titulo:doc.titulo,unidade_id:doc.unidade_id||null,ref:doc.ref||null,hash,paginas:r.paginas,pacote:doc.pacote||null,exercicio:doc.exercicio||null},{mun:m.id});
 if(!opts.semBaixar) baixar(new Blob([r.bytes],{type:'application/pdf'}),nomeArq(doc.arquivo||doc.titulo)+'.pdf');
 if(doc.csv&&!opts.semBaixar&&opts.csv) baixar(new Blob(['\ufeff'+doc.csv],{type:'text/csv;charset=utf-8'}),nomeArq(doc.arquivo||doc.titulo)+'.csv');
 if(!opts.silencioso) aviso('Documento gerado e registrado na auditoria: '+doc.titulo+' ('+r.paginas+' pág.) · hash '+hash.slice(0,12)+'…','ok'); render(); return {ok:true,hash,paginas:r.paginas}; }
function csvDe(rows){ return rows.map(r=>r.map(c=>{ const s=String(c==null?'':c); return /[;"\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s; }).join(';')).join('\r\n'); }
const v$=d=>(+d.qtd||0)*(+d.valor_unit||0);
const nomeUn=(m,id)=>(m.base.unidades[id]||{}).nome||'—';
const recTxt=(m,d)=>{ const r=d.recurso_id&&m.recursos[d.recurso_id]; return r?(r.tipo==='dotacao'?'Dotação própria '+(r.numero||''):r.numero+' ('+r.concedente+')'):(d.dotacao?'Dotação '+d.dotacao:'—'); };

/* ---------- FRENTE PRUMO ---------- */
function docTriagem(m){ const t=triar(m); const pf=planoFraco(m,t); const rows=(o)=>Object.entries(o).sort((a,b)=>b[1].v-a[1].v).map(([k,x])=>[k,String(x.n),fmtR(x.v),t.total?fmtN(x.v/t.total*100,1)+'%':'–']);
 const pags=[[...TIT('RELATÓRIO DE TRIAGEM DO PLANO DE CONTRATAÇÕES ANUAL — PCA '+(m.pca?m.pca.ano:''),'Município de '+m.nome+' · fonte: '+((m.pca&&m.pca.fonte)||'—')),
  H('1. Retrato do plano'),PAR('O PCA '+m.pca.ano+' publicado reúne '+t.itens.length+' itens, no total de '+fmtR(t.total)+'. '+t.nObras+' itens são obras ou projetos de engenharia ('+fmtR(t.vObras)+'). '+t.nGrupo+' itens já têm grupo de contratação formado; os demais são só intenção. Foram sinalizados '+t.nDup+' itens com possível duplicidade entre unidades e '+t.nInc+' com inconsistência. '+pf.motivo),
  H('2. Onde o município quer gastar — por unidade requisitante'),tab([5,1,2,1.2],[['Unidade','Itens','Valor','%'],...rows(t.porUnidade)]),
  H('3. Por categoria'),tab([5,1,2,1.2],[['Categoria','Itens','Valor','%'],...rows(t.porCat)]),
  H('4. Por faixa de valor'),tab([5,1,2,1.2],[['Faixa','Itens','Valor','%'],...rows(t.porFaixa)]),
  H('5. Por período (data desejada)'),tab([5,1,2,1.2],[['Período','Itens','Valor','%'],...rows(t.porTri)]),
  H('6. Maturidade'),tab([5,1,2,1.2],[['Maturidade','Itens','Valor','%'],...rows(t.porMat)]),
  H('7. Obras e projetos (oportunidade de engenharia)'),tab([0.6,5,2.4,1.6,1.4],[['Nº','Descrição','Unidade','Valor','Data'],...t.itens.filter(x=>x.obraProj).map(x=>[x.numeroItem||x._i,x.descricao,x.unidadeRequisitante,fmtR(x.valor),fmtD(x.dataDesejada)])]),
  H('8. Duplicidades e inconsistências'),tab([0.6,4.5,4.5],[['Nº','Item','Apontamento'],...t.itens.filter(x=>x.dupCom.length||x.inc.length).map(x=>[x.numeroItem||x._i,x.descricao+' ('+x.unidadeRequisitante+')',[...x.dupCom.map(o=>'possível duplicidade com o item '+((t.itens.find(i=>i._i===o)||{}).numeroItem||o)),...x.inc].join('; ')])]),
  T('Documento de análise interna gerado a partir do PCA importado; números conferidos pelo sistema.',{sz:8.5})]];
 return {tipo:'triagem',titulo:'Relatório de triagem do PCA '+m.pca.ano+' — '+m.nome,unidade_id:null,pags,meta:{obrig:[{rot:'PCA importado',v:m.pca&&m.pca.status==='importado'?'ok':''}]}}; }
function docProposta(m,numero){ const cfg=P.st.cfg; const L=linhasProposta(m); const tf=totaisPorFamilia(L); const total=soma(L,l=>l.preco); const d=m.base.dados;
 const regras=[]; if(!L.length) regras.push('Nenhuma oferta selecionada no mapa de ofertas');
 Object.entries(tf).forEach(([f,v])=>{ const teto=tetoFam(f,cfg); if(v>teto) regras.push('Objeto "'+FAM_T[f]+'" soma '+fmtR(v)+', acima do teto da dispensa ('+fmtR(teto)+', art. 75, '+(f==='eng'?'I':'II')+'). A soma no exercício por objeto do mesmo ramo não pode passar do teto (art. 75, §1º); acima dele a contratação exige licitação — ajuste o escopo ou separe só objetos de natureza distinta.'); });
 const pags=[[T('À '+(d.razao||('Prefeitura Municipal de '+m.nome)),{b:true}),T((d.cargo_autoridade||'Prefeito(a) Municipal')+': '+(d.autoridade||''),{}),T((d.endereco||'')+' · CNPJ '+(d.cnpj||''),{sz:9,sp:1}),
  ...TIT('PROPOSTA COMERCIAL Nº '+numero,'PRUMO · planejamento e contratações públicas — município de '+m.nome),
  PAR('A Certame360 apresenta ao Município de '+m.nome+' proposta para os serviços abaixo, identificados na triagem do Plano de Contratações Anual'+(m.pca&&m.pca.status==='importado'?' '+m.pca.ano+' publicado no PNCP':' (o município não tem PCA publicado no PNCP)')+' e no radar de lacunas e recursos. Cada objeto foi dimensionado para contratação direta por dispensa em razão do valor (art. 75, I e II, da Lei 14.133/2021; tetos de '+cfg.ano_teto+': '+fmtR(cfg.teto_dispensa)+' para serviços e '+fmtR(cfg.teto_eng)+' para serviços de engenharia, '+cfg.teto_norma+').'),
  H('1. Serviços propostos'),tab([0.5,3.4,3.2,1.6],[['#','Serviço','Referência no plano','Valor'],...L.map((l,i)=>[String(i+1),l.servico,l.ref+(l.unidade?' — '+l.unidade:''),fmtR(l.preco)]),['','','VALOR GLOBAL',fmtR(total)]],{total:true}),
  H('2. Totais por objeto (conferência do teto da dispensa)'),tab([4,2,2],[['Objeto','Valor','Teto aplicável'],...Object.entries(tf).map(([f,v])=>[FAM_T[f],fmtR(v),fmtR(tetoFam(f,cfg))])]),
  H('3. Como o trabalho é executado'),PAR('Execução pelo sistema PRUMO: base documental do município, coleta assistida de DFDs, consolidação com curva ABC, calendário e matriz item × recurso, fluxo de aprovação versionado, publicação com dossiê de evidências, capacitação registrada e acompanhamento planejado × executado. Os documentos de cada licitação (DFD, ETP, termo de referência ou projeto básico, pesquisa de preços, aviso ou edital, minuta de contrato e ata de registro de preços) saem em papel timbrado da secretaria demandante, com conferência automática de consistência. Os produtos são do município, em formato aberto e editável.'),
  H('4. Condições'),PAR('Validade da proposta: 60 dias. Pagamento por produto entregue e recebido, sem antecipação, conforme o termo de referência do município. Preços com tributos incluídos. Faixas de mercado consideradas: '+cfg.catalogo.pca.ancora),
  T(local(m),{al:'r',sp:1}),{assin:['CERTAME360','Diretoria']},
  T('MINUTA INTERNA — o envio desta proposta ao município depende de aprovação registrada do Lucas (regra da Certame360 para proposta e preço).',{sz:8,b:true})]];
 const tbc=tbCertame();
 return {tipo:'proposta',titulo:'Proposta comercial '+numero+' — '+m.nome,unidade_id:null,pags,cab:{img:tbc.img,w:tbc.w,h:tbc.h,linhas:[{t:'CERTAME360 — PROPOSTA COMERCIAL',b:true},{t:'Destinatário: '+(d.razao||m.nome)+' · CNPJ '+(d.cnpj||'')}]},
  meta:{regras,valores:[{rot:'Valor global',v:total,igual:soma(Object.values(tf)),igualRot:'soma dos objetos'}],obrig:[{rot:'número da proposta',v:numero}]},ref:numero,total,linhas:L}; }

/* ---------- EXECUÇÃO: os 10 documentos ---------- */
function docDFD(m,ex,unidadeId){ const u=m.base.unidades[unidadeId]; const L=dfdsEx(m,ex).filter(d=>d.unidade_id===unidadeId&&d.status!=='devolvido'); const tot=soma(L,v$);
 const pags=[[...TIT('DOCUMENTO DE FORMALIZAÇÃO DA DEMANDA — DFD','Exercício '+ex+' · '+(u?u.nome:'')),
  PAR('Em atendimento ao art. 12, VII, da Lei nº 14.133/2021 e à norma local do PCA ('+((m.contrato&&m.contrato.norma_local)||'a informar')+'), a unidade requisitante formaliza as demandas abaixo para o Plano de Contratações Anual '+ex+'.'),
  tab([0.4,2.8,1.1,0.8,0.9,1.5,1.3,0.6,2.0],[['#','Objeto','Categoria','Qtd.','Un.','Valor estimado','Data desejada','Prior.','Recurso / dotação'],...L.map((d,i)=>[String(i+1),d.descricao+(d.catmat?' (CAT '+d.catmat+')':''),CAT_T[d.categoria]||d.categoria,fmtN(d.qtd,0),d.unidade_medida||'un',fmtR(v$(d)),fmtD(d.data_desejada),String(d.prioridade||'—'),recTxt(m,d)]),['','','','','','TOTAL '+fmtR(tot),'','','']],{total:true,sz:7.6}),
  H('Justificativas da necessidade'),...L.map((d,i)=>PAR((i+1)+'. '+d.descricao+': '+(d.justificativa||'—')+(d.remanescente?' Demanda remanescente: já contratado '+fmtN(d.qtd_contratada)+' de '+fmtN(d.qtd_necessaria)+'.':''))),
  T(local(m),{al:'r',sp:1}),{assin:[u?u.responsavel:'',u?(u.cargo||'Responsável pela unidade'):'']},(m.contrato&&m.contrato.pontos_focais&&m.contrato.pontos_focais[unidadeId])?T('Ponto focal da unidade: '+m.contrato.pontos_focais[unidadeId],{sz:8.5,al:'c'}):null]];
 return {tipo:'dfd',titulo:'DFD '+ex+' — '+(u?u.nome:''),unidade_id:unidadeId,exercicio:ex,ref:unidadeId+':'+ex,pags,meta:{regras:L.length?[]:['A unidade não tem DFD lançado no exercício '+ex],obrig:[{rot:'responsável da unidade',v:u&&u.responsavel}]}}; }
function docDiagnostico(m){ const dg=m.diag||{}; const R=Object.values(m.recursos); const al=alertasRecursos(m);
 const pags=[[...TIT('RELATÓRIO DE DIAGNÓSTICO DE CONFORMIDADE E MAPA DE RECURSOS','Plano de trabalho — Fase 1 · '+m.nome),
  H('1. Situação do PCA anterior'),PAR(dg.pca_anterior==='inexistente'?'Não há PCA do exercício anterior elaborado ou publicado. Isso é o achado típico do diagnóstico inicial e deve ser saneado neste ciclo.':('PCA anterior: '+(dg.pca_anterior||'a informar')+(dg.pca_anterior_link?' — '+dg.pca_anterior_link:''))),
  H('2. Norma local'),PAR('Decreto/regulamento do PCA: '+(dg.decreto||'a informar')+'. Adequação: '+(dg.decreto_adequado||'a avaliar')+'.'),
  H('3. Estrutura administrativa e unidades requisitantes'),tab([3,2,2.5,2],[['Unidade','CNPJ','Responsável','Ponto focal'],...Object.values(m.base.unidades).map(u=>[u.nome,u.cnpj||'(CNPJ do município)',u.responsavel+(u.cargo?' — '+u.cargo:''),((m.contrato&&m.contrato.pontos_focais)||{})[u.id]||'—'])]),
  H('4. Histórico de contratações considerado'),m.historico.length?tab([4,2,1,1.5],[['Objeto','Unidade','Ano','Quantidade contratada'],...m.historico.map(h=>[h.objeto,nomeUn(m,h.unidade_id),String(h.ano),fmtN(h.qtd)])]):PAR('Sem histórico registrado.'),
  H('5. Mapa de recursos (escada de certeza)'),tab([1.6,1.8,2.4,1.4,1.4,1.2,1.6],[['Instrumento','Concedente','Objeto','Valor','Saldo','Vigência','Degrau'],...R.map(r=>[r.numero,r.concedente||'—',r.objeto||'—',fmtR(r.valor),fmtR(r.saldo),fmtD(r.vigencia_fim),degrau(r.degrau).t])],{sz:7.8}),
  H('6. Alertas'),al.length?tab([1,8],[['Nível','Alerta'],...al.map(a=>[a.nivel==='red'?'ALTO':'MÉDIO',a.txt])]):PAR('Nenhum alerta de vigência.'),
  H('7. Achados e providências'),...((dg.achados||[]).length?dg.achados.map((a,i)=>PAR((i+1)+'. '+a)):[PAR('—')]),
  T(local(m),{al:'r',sp:1}),{assin:['CERTAME360','Consultoria — responsável técnico']}]];
 return {tipo:'diagnostico',titulo:'Relatório de Diagnóstico — '+m.nome,unidade_id:null,pags,meta:{regras:m.diag?[]:['Diagnóstico não registrado (M1)']}}; }
function linhasPlano(m,ex,vv){ return itensDaVersao(m,vv).map((d,i)=>[String(i+1),d.descricao,CAT_T[d.categoria]||d.categoria,d.catmat||'',nomeUn(m,d.unidade_id),fmtN(d.qtd),d.unidade_medida||'un',fmtR(d.valor_unit),fmtR(v$(d)),fmtD(d.data_desejada),d.grupo_nome||d.grupo||'',recTxt(m,d),(vv.captacao||[]).includes(d.id)?'Fila de captação':'Fila de licitação']); }
function docPlano(m,ex){ const vv=versaoAtual(m,ex); const regras=[]; if(!vv) regras.push('Consolidação do PCA '+ex+' ainda não fechada (M3)'); const L=vv?linhasPlano(m,ex,vv):[]; const tot=vv?vv.total:0;
 const cab=['#','Objeto','Categoria','CATMAT/CATSER','Unidade','Qtd.','Un.','Valor unit.','Valor total','Data desejada','Grupo','Recurso','Destino'];
 const pags=[[...TIT('PLANO DE CONTRATAÇÕES ANUAL — PCA '+ex,'Município de '+m.nome+(vv?' · versão v'+vv.v+' ('+EST_PLANO[vv.estado]+')':'')),
  PAR('Plano consolidado a partir dos DFDs validados das unidades requisitantes, com itens agrupados por natureza, estimativas de preço e fonte de recurso ou dotação de cada item. Itens sem lastro de recurso, com duplicidade não resolvida ou com data incompatível com a vigência do instrumento não entram no plano (trava do PCA) e seguem para a fila de captação/saneamento.'),
  tab([0.4,3,1.1,1,1.4,0.6,0.5,1,1.1,0.9,1,1.3,1],[cab,...L,['','','','','','','','TOTAL',fmtR(tot),'','','','']],{total:true,sz:6.4}),
  vv&&vv.aprovado_por?T('Aprovado por '+vv.aprovado_por+' em '+fmtD(vv.aprovado_em)+'.',{b:true}):T('Versão ainda não aprovada pela autoridade competente.',{sz:9}),
  T(local(m),{al:'r',sp:1}),{assin:[m.base.dados.autoridade||'',(m.base.dados.cargo_autoridade||'Prefeito(a) Municipal')+' — autoridade competente']}]];
 return {tipo:'plano',titulo:'Plano Consolidado PCA '+ex+' — '+m.nome,unidade_id:null,exercicio:ex,ref:'v'+(vv?vv.v:0),pags,csv:csvDe([cab,...L]),meta:{regras,valores:vv?[{rot:'Total do plano',v:soma(itensDaVersao(m,vv),v$),igual:tot,igualRot:'total registrado na versão'}]:[]}}; }
function docABC(m,ex){ const vv=versaoAtual(m,ex); const A=vv?curvaABC(itensDaVersao(m,vv)):[]; const tot=soma(A,x=>x.v); const res=['A','B','C'].map(c=>{ const g=A.filter(x=>x.classe===c); return [c,String(g.length),fmtR(soma(g,x=>x.v)),tot?fmtN(soma(g,x=>x.v)/tot*100,1)+'%':'–']; });
 const cab=['Classe','#','Objeto','Unidade','Valor','% acumulado'];
 const rows=A.map((x,i)=>[x.classe,String(i+1),x.d.descricao,nomeUn(m,x.d.unidade_id),fmtR(x.v),fmtN(x.acum*100,1)+'%']);
 const pags=[[...TIT('CURVA ABC DO PCA '+ex,m.nome+(vv?' · versão v'+vv.v:'')),PAR('Classificação pelo valor estimado: classe A até 80% do valor acumulado, B até 95% e C o restante. A classe A concentra o esforço de planejamento e a prioridade de preparo das licitações.'),
  tab([1,1,2,1.2],[['Classe','Itens','Valor','% do total'],...res]),tab([0.6,0.5,4.4,2,1.4,1.1],[cab,...rows],{sz:7.6})]];
 return {tipo:'abc',titulo:'Curva ABC PCA '+ex+' — '+m.nome,unidade_id:null,exercicio:ex,pags,csv:csvDe([cab,...rows]),meta:{regras:vv?[]:['Consolidação não fechada'],valores:[{rot:'Total da curva ABC',v:tot,igual:vv?vv.total:0,igualRot:'total do plano'}]}}; }
function docCalendario(m,ex){ const vv=versaoAtual(m,ex); const C=vv?calendario(itensDaVersao(m,vv)):[]; const MOD={dispensa:'Dispensa',pregao:'Pregão',concorrencia:'Concorrência'};
 const pags=[[...TIT('CALENDÁRIO DE CONTRATAÇÕES — PCA '+ex,m.nome),PAR('Marcos regressivos a partir da data desejada de cada contratação, conforme a modalidade provável: início da fase preparatória (ETP/TR), publicação, sessão e contratação.'),
  tab([3.4,1.2,1.2,1.1,1.1,1.1,1.1],[['Objeto','Modalidade','Valor','ETP/TR','Publicação','Sessão','Contratação'],...C.map(c=>[c.d.descricao+' ('+nomeUn(m,c.d.unidade_id)+')',MOD[c.mod]||c.mod,fmtR(c.v),fmtD(c.etp)+(c.atrasado?' (!)':''),fmtD(c.publicacao),fmtD(c.sessao),fmtD(c.contratacao)])],{sz:7.4}),T('(!) fase preparatória já deveria ter começado.',{sz:8})]];
 return {tipo:'calendario',titulo:'Calendário de Contratações PCA '+ex+' — '+m.nome,unidade_id:null,exercicio:ex,pags,meta:{regras:vv?[]:['Consolidação não fechada']}}; }
function docMatriz(m,ex){ const vv=versaoAtual(m,ex); const L=vv?itensDaVersao(m,vv):[]; const cab=['Item','Unidade','Fonte','Nº instrumento','Degrau de certeza','Valor amarrado','Vigência / condição','Destino','Próxima ação'];
 const rows=L.map(d=>{ const r=d.recurso_id?m.recursos[d.recurso_id]:null; const cap=(vv.captacao||[]).includes(d.id); return [d.descricao,nomeUn(m,d.unidade_id),r?(r.tipo==='dotacao'?'Dotação própria':r.concedente):'Dotação '+(d.dotacao||''),r?r.numero:(d.dotacao||''),r?degrau(r.degrau).t:'Dotação na LOA',fmtR(v$(d)),r&&r.vigencia_fim?'até '+fmtD(r.vigencia_fim):'exercício',cap?'Fila de captação':'Fila de licitação',cap?(r&&r.proxima_acao||'acompanhar até instrumento celebrado'):'preparar licitação']; });
 const pf=Object.entries(m.recursos).map(([id,r])=>{ const tot=soma(L.filter(d=>d.recurso_id===id),v$); return [r.numero,r.concedente||'—',fmtR(tot),fmtR(r.saldo),r.tipo==='dotacao'||!(+r.saldo)||tot<=+r.saldo?'confere':'ESTOURO']; });
 const pags=[[...TIT('MATRIZ ITEM × RECURSO — PCA '+ex,m.nome),PAR('Cada item do plano amarrado à fonte que o financia, com o degrau na escada de certeza (intenção → programa aberto → proposta habilitada → instrumento celebrado → empenho → liberado). Item com degrau abaixo de "instrumento celebrado" e sem dotação própria vai para a fila de captação, não para a fila de licitação.'),
  tab([2.6,1.4,1.3,1.2,1.3,1.1,1.1,1.1,1.6],[cab,...rows],{sz:6.8}),H('Soma por fonte × saldo do instrumento'),tab([2,2,1.5,1.5,1.2],[['Instrumento','Concedente','Soma dos itens','Saldo','Situação'],...pf])]];
 const regras=vv?[]:['Consolidação não fechada']; pf.forEach(r=>{ if(r[4]==='ESTOURO') regras.push('Soma dos itens da fonte '+r[0]+' maior que o saldo'); });
 return {tipo:'matriz',titulo:'Matriz Item × Recurso PCA '+ex+' — '+m.nome,unidade_id:null,exercicio:ex,pags,csv:csvDe([cab,...rows]),meta:{regras}}; }
function docDossie(m,ex){ const va=versaoAprovada(m,ex); const pub=m.pub[ex]||{}; const canais=(m.contrato&&m.contrato.canais)||['pncp','sitio'];
 const pags=[[...TIT('DOSSIÊ DE EVIDÊNCIAS DA PUBLICAÇÃO — PCA '+ex,m.nome),PAR('Reúne os comprovantes de publicação do PCA aprovado nos canais exigidos (art. 12, §1º, da Lei 14.133/2021: divulgação no sítio eletrônico oficial e no PNCP).'),
  H('1. Versão publicada'),PAR(va?('Versão v'+va.v+', aprovada por '+va.aprovado_por+' em '+fmtD(va.aprovado_em)+'. Total: '+fmtR(va.total)+' em '+va.itens.length+' itens. Hash da versão: '+va.hash):'—'),
  H('2. Comprovantes'),tab([2.2,3.4,1.4,1.6,2],[['Canal','Link / arquivo','Data e hora','Responsável','Integridade'],...canais.map(c=>{ const x=pub[c]; return [CANAIS[c],x?(x.link||x.arquivo_nome||''):'FALTANDO',x?fmtDH(x.data):'',x?x.responsavel:'',x&&x.arquivo_hash?'SHA-256 '+x.arquivo_hash.slice(0,16)+'…':(x?'link':'')]; })]),
  H('3. Trilha de aprovação'),va?tab([2,2,2,4],[['Estado','Data','Quem','Apontamentos'],...va.hist.map(h=>[EST_PLANO[h.estado]||h.estado,fmtDH(h.em),h.autoridade||h.por||'',h.apontamentos||''])]):PAR('—'),
  T(local(m),{al:'r',sp:1}),{assin:['CERTAME360','Consultoria — responsável pela publicação assistida']}]];
 return {tipo:'dossie',titulo:'Dossiê de Evidências da Publicação PCA '+ex+' — '+m.nome,unidade_id:null,exercicio:ex,pags,meta:{regras:faltasDossie(m,ex)}}; }
function docPresenca(m,s){ const pags=[[...TIT('ATA E LISTA DE PRESENÇA — CAPACITAÇÃO','PCA e planejamento das contratações · '+m.nome),
  tab([2,5],[['Campo','Registro'],['Data',fmtD(s.data)],['Formato',s.formato],['Carga horária',fmtN(s.horas,1)+' h'],['Pauta',s.pauta||''],['Material utilizado',s.material||'']],{head:false}),
  H('Participantes'),tab([0.5,3.5,3,2.5],[['#','Nome','Unidade','Assinatura / registro on-line'],...(s.presenca||[]).map((p,i)=>[String(i+1),p.nome,nomeUn(m,p.unidade_id),s.formato==='on-line ao vivo'?'presença registrada na sala virtual':''])]),
  PAR('Carga acumulada no contrato: '+fmtN(capacSaldo(m).feita,1)+' h de '+capacSaldo(m).meta+' h (saldo '+fmtN(capacSaldo(m).saldo,1)+' h).'),T(local(m),{al:'r',sp:1}),{assin:['CERTAME360','Instrutor(a)']}]];
 return {tipo:'presenca',titulo:'Lista de presença — capacitação '+fmtD(s.data)+' — '+m.nome,unidade_id:null,ref:s.id,pags,meta:{regras:(s.presenca||[]).length?[]:['Sessão sem lista de presença'],obrig:[{rot:'carga horária',v:s.horas}]}}; }
function docMedicao(m){ const c=m.contrato||{}; const PA=parcelasDo(c); const rows=(c.fases||[]).map(f=>{ const x=m.med[f.k]||{}; return [f.k,f.t,EST_FASE[estadoFase(m,f.k)][0],fmtD(x.entregue),fmtD(x.provisorio),fmtD(x.definitivo),x.devolvido_motivo?('Devolvido: '+x.devolvido_motivo+' (corrigir até '+fmtD(x.prazo_correcao)+')'):''];});
 const prow=PA.map(p=>{ const lib=m.med['_parc_'+p.id]; const val=(+c.valor||0)*p.pct/100; return [p.t,fmtN(p.pct,1)+'%',fmtR(val),lib?'LIBERADA em '+fmtD(lib.data):'Não liberada',lib?fmtD(lib.data_limite):'—',lib&&lib.pago_em?'pago '+fmtD(lib.pago_em):'']; });
 const lib=soma(PA.filter(p=>m.med['_parc_'+p.id]),p=>p.pct);
 const pags=[[...TIT('RELATÓRIO DE MEDIÇÃO POR FASE E PRODUTO','Contrato '+(c.numero||'')+' · '+m.nome),PAR('Valor do contrato: '+fmtR(c.valor)+'. Modelo de pagamento: '+({unica:'parcela única pós-entrega',fases:'por produto/fase',mensal:'mensal/continuado'}[c.modelo_pagamento]||'')+'. Regra: '+((c.pagamento||{}).regra||'')+'. Liberado até agora: '+fmtN(lib,1)+'% ('+fmtR((+c.valor||0)*lib/100)+'). Dias úteis contados de segunda a sexta, sem feriados locais.'),
  H('1. Fases e produtos'),tab([0.6,3.4,1.6,1,1,1,2.2],[['Fase','Produto','Situação','Entrega','Provisório','Definitivo','Observação'],...rows],{sz:7.6}),
  H('2. Parcelas e prazos de pagamento'),tab([3.6,0.8,1.3,1.6,1.4,1.2],[['Parcela','%','Valor','Situação','Data-limite pagamento','Pagamento'],...prow],{sz:7.8}),
  T(local(m),{al:'r',sp:1}),{assin:[c.fiscal||'','Fiscal do contrato']}]];
 return {tipo:'medicao',titulo:'Relatório de Medição — '+m.nome,unidade_id:null,pags,meta:{regras:m.contrato?[]:['Contrato não parametrizado'],obrig:[{rot:'fiscal do contrato',v:c.fiscal}]}}; }
function docPxE(m,ex){ const L=planejadoExecutado(m,ex); const tE=soma(L,x=>x.est), tR=soma(L,x=>x.real); const R=riscos(m,ex);
 const pags=[[...TIT('RELATÓRIO PLANEJADO × EXECUTADO E RELATÓRIO DE RISCOS — PCA '+ex,m.nome),PAR('Acompanhamento do plano vivo: cada item do PCA aprovado com o processo gerado, a situação, o valor estimado × contratado e a exceção justificada quando a contratação sai do plano.'),
  tab([3,1.4,1.4,1.3,1.3,2.6],[['Item','Situação','Processo','Estimado','Realizado','Exceção justificada'],...L.map(x=>[x.d.descricao,SIT_EXEC[x.sit],x.processo||'—',fmtR(x.est),x.real?fmtR(x.real):'—',x.exc?x.exc.justificativa:(x.precisaJust?'FALTA JUSTIFICATIVA':'')]),['TOTAL','','',fmtR(tE),fmtR(tR),'']],{total:true,sz:7.6}),
  H('Contratações fora do plano'),m.foraPlano.length?tab([3,1.5,4],[['Objeto','Valor','Justificativa'],...m.foraPlano.map(f=>[f.objeto,fmtR(f.valor),f.justificativa])]):PAR('Nenhuma.'),
  H('Relatório de riscos'),R.length?tab([1,8],[['Nível','Risco'],...R.map(r=>[r.nivel,r.txt])]):PAR('Nenhum risco aberto.'),T(local(m),{al:'r',sp:1}),{assin:['CERTAME360','Consultoria']}]];
 return {tipo:'pxe',titulo:'Planejado × Executado PCA '+ex+' — '+m.nome,unidade_id:null,exercicio:ex,pags,meta:{regras:versaoAprovada(m,ex)?L.filter(x=>x.precisaJust).map(x=>'Item "'+x.d.descricao+'" saiu do plano sem exceção justificada'):['Não há versão aprovada do PCA '+ex]}}; }
const EST_PLANO={em_consolidacao:'em consolidação',submetido:'submetido',em_analise:'em análise da autoridade',devolvido:'devolvido com apontamentos',aprovado:'aprovado'};

/* =====================================================================
   FÁBRICA DE DOCUMENTOS — DISPENSA E PREGÃO (pacote completo a partir do item do PCA)
   Peças: DFD formalizado, ETP, TR (ou projeto básico, para obra), pesquisa de preços, aviso de dispensa
   ou edital de pregão, minuta de contrato, minuta de ata SRP (quando registro de preços) e anexos/declarações.
   Tudo montado dos dados lançados (item, recurso, dotação, prazos, unidade) — sem redigitação.
   ===================================================================== */
const MODALIDADES={dispensa:'Dispensa eletrônica sem disputa (art. 75)',dispensa_disputa:'Dispensa eletrônica com disputa de lances (art. 75, §3º)',pregao_eletronico:'Pregão eletrônico',pregao_presencial:'Pregão presencial (art. 17, §2º — justificado)'};
const ehPregao=k=>/^pregao/.test(k);
function pacoteBase(m,d){ const v=v$(d); const mod=modalidadeSug(d.categoria,v)==='dispensa'?'dispensa':'pregao_eletronico'; const pub=addDU(hoje(),2);
 const abert=ehPregao(mod)?addDU(pub,d.categoria==='material'?8:10):addDU(pub,3);
 return {id:uid('PK-'),item:d.id,modalidade:mod,srp:d.categoria==='material'&&(+d.qtd||0)>1,objeto:d.descricao,publicacao:pub,abertura:abert,hora:'09:00',propostas_ate:abert,hora_propostas:'08:59',
  prazo_execucao:d.categoria==='obra'?120:30,vigencia_meses:12,local:(m.base.unidades[d.unidade_id]||{}).endereco||'',criterio:'menor preço',modo_disputa:'aberto',validade_ata:12,qtd_minima:Math.max(1,Math.round((+d.qtd||1)*0.2)),
  garantia:d.categoria==='obra'?5:0,pagamento_dias:30,pesquisa:[{fonte:'Painel de Preços / PNCP (contratações similares)',fornecedor:'Referência 1',valor:+d.valor_unit||0},{fonte:'Contratação similar de outro ente (PNCP)',fornecedor:'Referência 2',valor:Math.round((+d.valor_unit||0)*1.04*100)/100},{fonte:'Pesquisa direta com fornecedor',fornecedor:'Referência 3',valor:Math.round((+d.valor_unit||0)*0.97*100)/100}]}; }
function mediana(a){ const s=a.filter(x=>x>0).sort((x,y)=>x-y); if(!s.length) return 0; const k=Math.floor(s.length/2); return s.length%2?s[k]:(s[k-1]+s[k])/2; }
function pacoteCalc(m,pk){ const d=m.dfds[pk.item]; const unit=Math.round(mediana((pk.pesquisa||[]).map(p=>+p.valor))*100)/100; const qtd=+((d&&d.qtd)||0); return {d,unit,qtd,total:Math.round(unit*qtd*100)/100,r:d&&d.recurso_id?m.recursos[d.recurso_id]:null}; }
function conferirPacote(m,pk){ const cfg=P.st.cfg; const {d,unit,qtd,total,r}=pacoteCalc(m,pk); const reg=[]; const datas=[], valores=[], obrig=[];
 if(!d){ return {regras:['Item do PCA não encontrado'],datas,valores,obrig}; }
 const teto=d.categoria==='obra'?cfg.teto_eng:cfg.teto_dispensa;
 if(/^dispensa/.test(pk.modalidade)) valores.push({rot:'Valor estimado da dispensa',v:total,max:teto,maxRot:'teto do art. 75, '+(d.categoria==='obra'?'I':'II')+' em '+cfg.ano_teto});
 if(r&&r.tipo!=='dotacao'&&+r.saldo) valores.push({rot:'Valor estimado',v:total,max:+r.saldo,maxRot:'saldo do instrumento '+r.numero});
 if(similar(pk.objeto,d.descricao)<0.3) reg.push('O objeto das peças ("'+pk.objeto+'") não corresponde ao item do PCA ("'+d.descricao+'")');
 const nPesq=(pk.pesquisa||[]).filter(p=>+p.valor>0).length; if(nPesq<3&&!String(pk.just_pesquisa||'').trim()) reg.push('Pesquisa de preços com '+nPesq+' preço(s): o mínimo é 3 (art. 23, §1º, IV) ou justificativa registrada');
 const minDU=ehPregao(pk.modalidade)?(d.categoria==='material'?8:10):3; const minAb=addDU(pk.publicacao,minDU);
 datas.push({rot:'Data de abertura/sessão',d:pk.abertura,min:minAb,minRot:'o prazo mínimo de '+minDU+' dias úteis após a publicação ('+(ehPregao(pk.modalidade)?'art. 55, '+(d.categoria==='material'?'I, a':'II, a'):'art. 75, §3º')+')',obrig:true});
 datas.push({rot:'Data de publicação',d:pk.publicacao,obrig:true});
 if(pk.propostas_ate&&pk.abertura){ const a=pk.propostas_ate+'T'+(pk.hora_propostas||'00:00'), b=pk.abertura+'T'+(pk.hora||'00:00'); if(a>b) reg.push('Horário-limite das propostas ('+fmtD(pk.propostas_ate)+' '+pk.hora_propostas+') depois da abertura da sessão ('+fmtD(pk.abertura)+' '+pk.hora+') — Aviso, TR e minuta precisam do mesmo horário'); }
 const fimExec=addDias(pk.abertura,(+pk.prazo_execucao||0)+15); if(r&&r.vigencia_fim) datas.push({rot:'Fim previsto da execução (sessão + 15 dias para contratar + '+pk.prazo_execucao+' dias de execução)',d:fimExec,max:r.vigencia_fim,maxRot:'o fim da vigência do instrumento de recurso '+r.numero});
 if(d.data_desejada&&pk.abertura>d.data_desejada) reg.push('Sessão marcada ('+fmtD(pk.abertura)+') depois da data desejada da contratação no PCA ('+fmtD(d.data_desejada)+')');
 obrig.push({rot:'fonte de recurso ou dotação',v:r?r.numero:d.dotacao},{rot:'justificativa da necessidade',v:d.justificativa},{rot:'local de entrega/execução',v:pk.local},{rot:'critério de julgamento',v:pk.criterio},{rot:'prazo de execução',v:pk.prazo_execucao});
 if(ehPregao(pk.modalidade)) obrig.push({rot:'modo de disputa',v:pk.modo_disputa});
 if(pk.modalidade==='pregao_presencial') obrig.push({rot:'justificativa da forma presencial (art. 17, §2º)',v:pk.just_presencial});
 if(pk.srp){ obrig.push({rot:'validade da ata',v:pk.validade_ata}); if(+pk.validade_ata>12) reg.push('Validade da ata de registro de preços acima de 1 ano (art. 84 — prorrogável por igual período só com vantajosidade)'); if(!(+pk.qtd_minima>0)) reg.push('Ata SRP sem quantidade mínima a ser cotada'); }
 return {regras:reg,datas,valores,obrig,objetos:[pk.objeto]}; }
function cabPeca(n,titulo,pk){ return [{t:n+' · '+titulo,b:true,sz:12.5,al:'c'},{t:'Processo de contratação — '+MODALIDADES[pk.modalidade]+(pk.srp?' · Sistema de Registro de Preços':''),al:'c',sz:9},{t:'Objeto: '+pk.objeto,al:'c',sz:9,b:true,sp:1}]; }
function pecasPacote(m,pk){ const cfg=P.st.cfg; const {d,unit,qtd,total,r}=pacoteCalc(m,pk); const u=m.base.unidades[d.unidade_id]||{}; const md=m.base.dados; const ex=d.exercicio; const obra=d.categoria==='obra'; const preg=ehPregao(pk.modalidade);
 const fonteTxt=r?(r.tipo==='dotacao'?'dotação orçamentária própria '+(r.numero||''):r.numero+' — '+r.concedente+' ('+degrau(r.degrau).t.toLowerCase()+')'):'dotação '+(d.dotacao||'');
 const dot='Dotação/fonte: '+fonteTxt+(d.dotacao&&r?'; dotação '+d.dotacao:'')+'.';
 const quando=fmtD(pk.abertura)+' às '+pk.hora+' (horário de Brasília)'; const propAte=fmtD(pk.propostas_ate)+' às '+pk.hora_propostas;
 const fundamento=preg?'Lei nº 14.133/2021, arts. 6º, XLI, 17 e 28, I'+(pk.srp?', e arts. 82 a 86 (registro de preços)':''):'Lei nº 14.133/2021, art. 75, '+(obra?'I':'II')+(pk.modalidade==='dispensa_disputa'?', com disputa de lances (art. 75, §3º)':'');
 const ass=[u.responsavel,(u.cargo||'Responsável')+' — '+u.nome];
 const P1=[...cabPeca('PEÇA 1','DOCUMENTO DE FORMALIZAÇÃO DA DEMANDA (DFD)',pk),
  tab([2,5],[['Campo','Conteúdo'],['Unidade requisitante',u.nome],['Item do PCA '+ex,d.descricao+(d.catmat?' — CATMAT/CATSER '+d.catmat:'')],['Quantidade',fmtN(qtd)+' '+(d.unidade_medida||'un')],['Valor estimado (pesquisa)',fmtR(total)],['Data desejada',fmtD(d.data_desejada)],['Grupo de contratação',d.grupo_nome||'—'],['Recurso',fonteTxt]],{head:false}),
  H('Justificativa da necessidade'),PAR(d.justificativa||''),T(local(m),{al:'r',sp:1}),{assin:ass}];
 const P2=[...cabPeca('PEÇA 2','ESTUDO TÉCNICO PRELIMINAR (ETP)',pk),
  H('I — Necessidade (art. 18, §1º, I)'),PAR(d.justificativa||''),
  H('II — Previsão no Plano de Contratações Anual'),PAR('A contratação está prevista no PCA '+ex+' do Município de '+m.nome+(versaoAprovada(m,ex)?' (versão v'+versaoAprovada(m,ex).v+', aprovada)':'')+', item "'+d.descricao+'", unidade requisitante '+u.nome+'.'),
  H('III — Requisitos da contratação'),PAR((obra?'Execução por empresa com registro no CREA/CAU e responsável técnico habilitado, conforme projeto básico. ':'Fornecimento/prestação conforme especificações do termo de referência, com padrão de qualidade de mercado. ')+'Prazo de '+(obra?'execução':'entrega/execução')+': '+pk.prazo_execucao+' dias.'),
  H('IV — Estimativa das quantidades'),PAR(fmtN(qtd)+' '+(d.unidade_medida||'unidades')+', dimensionadas pela demanda da unidade e pelo histórico de consumo'+(d.remanescente?' (remanescente: já contratado '+fmtN(d.qtd_contratada)+' de '+fmtN(d.qtd_necessaria)+')':'')+'.'),
  H('V — Levantamento de mercado'),PAR('Foram consultadas '+(pk.pesquisa||[]).length+' referências de preço (painel/contratações similares e fornecedores), detalhadas na pesquisa de preços (peça 4).'),
  H('VI — Estimativa do valor'),PAR('Valor unitário estimado pela mediana das referências: '+fmtR(unit)+'. Valor total estimado: '+fmtR(total)+'.'),
  H('VII — Descrição da solução'),PAR('Contratação de '+pk.objeto.toLowerCase()+', por '+MODALIDADES[pk.modalidade].toLowerCase()+(pk.srp?', com registro de preços para aquisições parceladas conforme a demanda':'')+'.'),
  H('VIII — Parcelamento'),PAR(pk.srp?'O registro de preços permite contratações parceladas, preservando economia de escala.':'Objeto de natureza única, sem ganho técnico ou econômico no parcelamento.'),
  H('IX a XII — Resultados, providências, correlatas e impactos'),PAR('Resultado esperado: atendimento da demanda no prazo do calendário de contratações. Providências prévias: reserva orçamentária e designação de fiscal. Sem contratações correlatas pendentes. Impactos ambientais: observar descarte e logística reversa quando aplicável.'),
  H('XIII — Posicionamento conclusivo'),PAR('A contratação é viável e adequada ao interesse público, com lastro orçamentário identificado ('+fonteTxt+').'),T(local(m),{al:'r',sp:1}),{assin:ass}];
 const P3=[...cabPeca('PEÇA 3',obra?'PROJETO BÁSICO (art. 6º, XXV)':'TERMO DE REFERÊNCIA (art. 6º, XXIII)',pk),
  H('1. Definição do objeto'),PAR(pk.objeto+'. Quantidade: '+fmtN(qtd)+' '+(d.unidade_medida||'un')+'. Prazo de '+(obra?'execução':'entrega')+': '+pk.prazo_execucao+' dias'+(pk.srp?'. Vigência da ata: '+pk.validade_ata+' meses':'. Vigência do contrato: '+pk.vigencia_meses+' meses')+'.'),
  H('2. Fundamentação'),PAR('Demanda formalizada no DFD da unidade '+u.nome+' e prevista no PCA '+ex+'. Fundamento: '+fundamento+'.'),
  H('3. Descrição da solução e requisitos'),PAR(obra?'Execução conforme memorial descritivo, planilha orçamentária e cronograma físico-financeiro que integram este projeto básico, com ART/RRT do responsável técnico.':'Itens conforme especificação; entrega no local indicado, com garantia mínima legal.'),
  H('4. Modelo de execução e de gestão'),PAR('Local de '+(obra?'execução':'entrega')+': '+pk.local+'. Gestão e fiscalização por servidores designados pela unidade '+u.nome+' (arts. 117 e 140). Recebimento provisório e definitivo por termo.'),
  H('5. Medição e pagamento'),PAR('Pagamento em até '+pk.pagamento_dias+' dias da nota fiscal atestada, condicionado à regularidade fiscal e trabalhista.'),
  H('6. Seleção do fornecedor'),PAR(MODALIDADES[pk.modalidade]+', critério '+pk.criterio+(preg?', modo de disputa '+pk.modo_disputa:'')+'. Abertura em '+quando+'. Propostas até '+propAte+'.'),
  H('7. Estimativa do valor e adequação orçamentária'),PAR('Valor estimado: '+fmtR(total)+'. '+dot+(pk.garantia?' Garantia contratual de '+pk.garantia+'% (art. 96).':'')),T(local(m),{al:'r',sp:1}),{assin:ass}];
 const P4=[...cabPeca('PEÇA 4','PESQUISA DE PREÇOS (art. 23)',pk),PAR('Parâmetros do art. 23, §1º, da Lei 14.133/2021. Método: mediana das referências válidas.'),
  tab([0.5,3.5,2.5,1.6],[['#','Fonte','Referência','Valor unitário'],...(pk.pesquisa||[]).map((p,i)=>[String(i+1),p.fonte,p.fornecedor||'',fmtR(p.valor)]),['','','Mediana (valor de referência)',fmtR(unit)]],{total:true}),
  PAR('Quantidade: '+fmtN(qtd)+'. Valor total estimado: '+fmtR(total)+'.'+(pk.just_pesquisa?' Justificativa: '+pk.just_pesquisa:'')),T(local(m),{al:'r',sp:1}),{assin:ass}];
 const P5=preg?[...cabPeca('PEÇA 5','EDITAL DE '+(pk.modalidade==='pregao_presencial'?'PREGÃO PRESENCIAL':'PREGÃO ELETRÔNICO')+(pk.srp?' PARA REGISTRO DE PREÇOS':''),pk),
  PAR('O Município de '+m.nome+', por meio da unidade '+u.nome+', torna público que realizará '+MODALIDADES[pk.modalidade].toLowerCase()+', critério de julgamento '+pk.criterio+', modo de disputa '+pk.modo_disputa+', nos termos da '+fundamento+'.'),
  tab([2.2,5],[['Item','Regra'],['Objeto',pk.objeto],['Valor estimado',fmtR(total)],['Propostas até',propAte],['Abertura da sessão',quando],['Impugnação e esclarecimento','até 3 dias úteis antes da abertura (art. 164)'],['Recursos','intenção imediata e razões em 3 dias úteis (art. 165)'],['Validade da proposta','60 dias'],['Prazo de '+(obra?'execução':'entrega'),pk.prazo_execucao+' dias'],['Habilitação','jurídica, fiscal, social e trabalhista, econômico-financeira e técnica (arts. 62 a 70)'],['Tratamento ME/EPP','arts. 42 a 49 da LC 123/2006'],['Dotação',fonteTxt]],{head:true}),
  PAR('Anexos: I — Termo de referência'+(obra?' / projeto básico':'')+'; II — Pesquisa de preços; III — Minuta de contrato'+(pk.srp?'; IV — Minuta de ata de registro de preços':'')+'; '+(pk.srp?'V':'IV')+' — Modelos de proposta e declarações.'),T(local(m),{al:'r',sp:1}),{assin:[md.autoridade||'',md.cargo_autoridade||'Prefeito(a) Municipal']}]
 :[...cabPeca('PEÇA 5','AVISO DE CONTRATAÇÃO DIRETA — DISPENSA ELETRÔNICA',pk),
  PAR('O Município de '+m.nome+', por meio da unidade '+u.nome+', torna pública a intenção de contratar diretamente, nos termos da '+fundamento+', convidando interessados a apresentar propostas.'),
  tab([2.2,5],[['Item','Regra'],['Objeto',pk.objeto],['Valor estimado',fmtR(total)+' (teto '+fmtR(obra?cfg.teto_eng:cfg.teto_dispensa)+')'],['Divulgação do aviso',fmtD(pk.publicacao)+' (mínimo de 3 dias úteis — art. 75, §3º)'],['Propostas até',propAte],['Abertura / disputa',quando+(pk.modalidade==='dispensa_disputa'?' — com lances':' — sem lances, menor proposta')],['Prazo de '+(obra?'execução':'entrega'),pk.prazo_execucao+' dias'],['Habilitação','documentos do art. 62, nos limites do art. 70, III'],['Dotação',fonteTxt]],{head:true}),
  T(local(m),{al:'r',sp:1}),{assin:[md.autoridade||'',md.cargo_autoridade||'Prefeito(a) Municipal']}];
 const P6=[...cabPeca('PEÇA 6','MINUTA DE CONTRATO (art. 92)',pk),
  PAR('CONTRATANTE: Município de '+m.nome+', CNPJ '+(md.cnpj||'')+', por meio da unidade '+u.nome+(u.cnpj?' (CNPJ '+u.cnpj+')':'')+', representada por '+u.responsavel+', '+(u.cargo||'')+'. CONTRATADA: [a qualificar após a '+(preg?'adjudicação':'seleção')+'].'),
  H('Cláusula 1ª — Objeto'),PAR(pk.objeto+', conforme '+(obra?'projeto básico':'termo de referência')+' e proposta vencedora, vinculados ao processo de '+MODALIDADES[pk.modalidade].toLowerCase()+'.'),
  H('Cláusula 2ª — Valor e dotação'),PAR('Valor estimado de '+fmtR(total)+'. '+dot),
  H('Cláusula 3ª — Vigência e prazo'),PAR('Vigência de '+pk.vigencia_meses+' meses a partir da assinatura; prazo de '+(obra?'execução':'entrega')+' de '+pk.prazo_execucao+' dias da ordem de serviço/fornecimento.'),
  H('Cláusula 4ª — Pagamento'),PAR('Até '+pk.pagamento_dias+' dias da nota fiscal atestada, mediante regularidade fiscal e trabalhista; atraso corrigido pelo IPCA.'),
  H('Cláusula 5ª — Recebimento'),PAR('Provisório e definitivo por termo, pelos fiscais designados (art. 140).'),
  H('Cláusula 6ª — Garantia, sanções e extinção'),PAR((pk.garantia?'Garantia de '+pk.garantia+'% do valor (art. 96). ':'Sem garantia contratual. ')+'Sanções dos arts. 155 a 163; extinção nos arts. 137 a 139.'),
  H('Cláusula 7ª — Foro'),PAR('Foro da comarca de '+m.nome+'.'),T(local(m),{al:'r',sp:1}),{assin:ass}];
 const P7=pk.srp?[...cabPeca('PEÇA 7','MINUTA DE ATA DE REGISTRO DE PREÇOS (arts. 82 a 86)',pk),
  PAR('Órgão gerenciador: '+u.nome+' do Município de '+m.nome+'. Validade da ata: '+pk.validade_ata+' meses, prorrogável por igual período se comprovada a vantajosidade (art. 84).'),
  tab([3.5,1.2,1.2,1.4,1.4],[['Item','Qtd. mínima','Qtd. máxima','Valor unitário registrado','Valor total máximo'],[pk.objeto,fmtN(pk.qtd_minima),fmtN(qtd),fmtR(unit)+' (referência)',fmtR(total)]]),
  PAR('A existência de preços registrados não obriga a Administração a contratar. Adesões de não participantes seguem o art. 86.'),T(local(m),{al:'r',sp:1}),{assin:ass}]:null;
 const P8=[...cabPeca('PEÇA '+(pk.srp?'8':'7'),'ANEXOS — MODELO DE PROPOSTA E DECLARAÇÕES',pk),
  H('Modelo de proposta'),PAR('À '+u.nome+' — '+MODALIDADES[pk.modalidade]+'. Objeto: '+pk.objeto+'. Quantidade: '+fmtN(qtd)+'. Valor unitário: R$ ____. Valor total: R$ ____. Validade: 60 dias. Prazo: '+pk.prazo_execucao+' dias.'),
  H('Declarações'),...['cumprimento dos requisitos de habilitação e conformidade da proposta (art. 63, I)','inexistência de trabalho noturno, perigoso ou insalubre a menores de 18 anos e de qualquer trabalho a menores de 16, salvo aprendiz a partir de 14 (art. 68, VI)','cumprimento da reserva de cargos para pessoa com deficiência e reabilitados (art. 63, IV)','enquadramento como ME/EPP, quando for o caso (LC 123/2006)','proposta econômica que compreende todos os custos trabalhistas e previdenciários (art. 63, §1º)','inexistência de impedimento de licitar ou contratar (art. 14)'].map((x,i)=>PAR((i+1)+'. Declaro '+x+'.')),T(local(m),{al:'r',sp:1})];
 return [['dfd','DFD',P1],['etp','ETP',P2],['tr',obra?'Projeto básico':'Termo de referência',P3],['pesquisa','Pesquisa de preços',P4],['aviso',preg?'Edital de pregão':'Aviso de dispensa',P5],['contrato','Minuta de contrato',P6],...(P7?[['ata','Ata de registro de preços',P7]]:[]),['anexos','Modelo de proposta e declarações',P8]]; }
function docPacote(m,pk,pecaK){ const d=m.dfds[pk.item]; if(!d) return {tipo:'pacote',titulo:'Pacote',unidade_id:null,pags:[[]],meta:{regras:['Item do PCA não encontrado']}};
 const pecas=pecasPacote(m,pk); const sel=pecaK?pecas.filter(p=>p[0]===pecaK):pecas; const meta=conferirPacote(m,pk);
 const capa=[...TIT('PACOTE DO PROCESSO DE CONTRATAÇÃO',MODALIDADES[pk.modalidade]+(pk.srp?' · registro de preços':'')),tab([2,5],[['Campo','Conteúdo'],['Objeto',pk.objeto],['Unidade',nomeUn(m,d.unidade_id)],['Item do PCA',d.descricao+' (exercício '+d.exercicio+')'],['Valor estimado',fmtR(pacoteCalc(m,pk).total)],['Sessão',fmtD(pk.abertura)+' '+pk.hora],['Peças',pecas.map((p,i)=>(i+1)+'. '+p[1]).join('; ')]],{head:false}),T('Conferência de consistência: aprovada (datas × vigência, valores × teto, horários Aviso × TR × minuta, objeto idêntico, campos obrigatórios da modalidade).',{sz:8.5})];
 const pags=pecaK?sel.map(p=>p[2]):[capa,...sel.map(p=>p[2])];
 return {tipo:pecaK?'peca_'+pecaK:'pacote',titulo:(pecaK?sel[0][1]+' — ':'Pacote '+(ehPregao(pk.modalidade)?'pregão':'dispensa')+' — ')+pk.objeto,unidade_id:d.unidade_id,ref:pk.id,pacote:pk.id,pags,meta,arquivo:(pecaK||'pacote')+'-'+pk.objeto}; }

/* =====================================================================
   TELAS
   ===================================================================== */
function css(){ if($e('pr-css')) return; const s=document.createElement('style'); s.id='pr-css'; s.textContent=`
#view-prumo{position:fixed;inset:0;z-index:4000;background:#F8FAFC!important;color:#0F172A;overflow:auto;font-family:inherit}
#view-prumo *{box-sizing:border-box}
.pr-top{display:flex;align-items:center;gap:12px;padding:10px 20px;background:#0A1428;color:#fff;position:sticky;top:0;z-index:5;flex-wrap:wrap}
.pr-top b{font-size:17px;letter-spacing:.3px}.pr-top .sub{color:#F59E0B;font-size:12px;font-weight:700}
.pr-top button,.pr-top select{background:#1E293B;color:#fff;border:1px solid #334155;border-radius:8px;padding:6px 10px;cursor:pointer;font:inherit;font-size:13px}
.pr-modo{margin-left:auto;font-size:12px;padding:4px 10px;border-radius:999px;font-weight:700}.pr-modo.loc{background:#FEF3C7;color:#92400E}.pr-modo.srv{background:#DCFCE7;color:#166534}
.pr-tabs{display:flex;gap:2px;padding:6px 20px 0;background:#fff;border-bottom:1px solid #E2E8F0;flex-wrap:wrap;align-items:flex-end}
.pr-tabs .g{font-size:10.5px;font-weight:800;letter-spacing:.08em;color:#94A3B8;padding:0 8px 9px 12px;text-transform:uppercase}
.pr-tabs button{border:0;background:none;padding:8px 10px;font:inherit;font-size:13px;font-weight:600;color:#475569;cursor:pointer;border-bottom:3px solid transparent;white-space:nowrap}
.pr-tabs button.on{color:#0A1428;border-bottom-color:#F59E0B}.pr-tabs button.off{color:#CBD5E1}
.pr-body{padding:16px 20px 70px;max-width:1500px;margin:0 auto}
.pr-card{background:#fff;border:1px solid #E2E8F0;border-radius:12px;padding:16px;margin-bottom:14px}.pr-card h3{margin:0 0 10px;font-size:15px}.pr-card h4{margin:12px 0 6px;font-size:13.5px}
.pr-kpis{display:grid;grid-template-columns:repeat(auto-fill,minmax(165px,1fr));gap:10px;margin-bottom:14px}
.pr-kpi{background:#fff;border:1px solid #E2E8F0;border-radius:12px;padding:12px}.pr-kpi b{display:block;font-size:21px}.pr-kpi span{font-size:12px;color:#475569}
.pr-kpi.red{border-color:#FCA5A5;background:#FEF2F2}.pr-kpi.red b{color:#B91C1C}.pr-kpi.green b{color:#15803D}
.pr-btn{background:#0A1428;color:#fff;border:0;border-radius:8px;padding:7px 12px;font:inherit;font-size:13px;font-weight:600;cursor:pointer;margin:2px 2px 2px 0}
.pr-btn.sec{background:#fff;color:#0A1428;border:1px solid #CBD5E1}.pr-btn.amb{background:#F59E0B;color:#0A1428}.pr-btn.red{background:#DC2626}.pr-btn.grn{background:#16A34A}.pr-btn.sm{padding:4px 9px;font-size:12px}
.pr-btn:disabled{opacity:.45;cursor:not-allowed}
.pr-tab{width:100%;border-collapse:collapse;font-size:12.5px}.pr-tab th{text-align:left;color:#475569;font-weight:600;border-bottom:1px solid #E2E8F0;padding:6px 5px;white-space:nowrap;position:sticky;top:0;background:#fff}
.pr-tab td{border-bottom:1px solid #F1F5F9;padding:6px 5px;vertical-align:top}.pr-tab td.n{text-align:right;white-space:nowrap}
.pr-scroll{max-height:520px;overflow:auto}
.pr-chip{display:inline-block;padding:2px 8px;border-radius:999px;font-size:11.5px;font-weight:700;color:#fff;white-space:nowrap;margin:1px}
.pr-al{padding:8px 10px;border-radius:8px;margin-bottom:6px;font-size:13px}.pr-al.red{background:#FEE2E2;color:#991B1B}.pr-al.amber{background:#FEF3C7;color:#92400E}.pr-al.green{background:#DCFCE7;color:#166534}.pr-al.blue{background:#DBEAFE;color:#1E3A8A}
.pr-grid2{display:grid;grid-template-columns:1fr 1fr;gap:14px}.pr-grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}@media(max-width:900px){.pr-grid2,.pr-grid3{grid-template-columns:1fr}}
.pr-ok{color:#15803D;font-weight:700}.pr-no{color:#B91C1C;font-weight:700}
.pr-modal{position:fixed;inset:0;background:rgba(10,20,40,.55);z-index:5000;display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:24px 12px}
.pr-modal>div{background:#fff;border-radius:14px;max-width:760px;width:100%;padding:18px}
.pr-f{display:grid;gap:3px;margin-bottom:9px;font-size:12.5px}.pr-f input,.pr-f select,.pr-f textarea{font:inherit;font-size:13.5px;padding:7px;border:1px solid #CBD5E1;border-radius:8px;width:100%}
.pr-fg{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:0 12px}
.pr-note{font-size:12px;color:#475569}.pr-hash{font-family:ui-monospace,Menlo,monospace;font-size:11px;color:#475569;word-break:break-all}
.pr-tb img{max-width:100%;border:1px solid #E2E8F0;border-radius:8px;max-height:120px}
.pr-bar{height:9px;background:#E2E8F0;border-radius:6px;overflow:hidden}.pr-bar>i{display:block;height:100%}
.pr-sel{font:inherit;padding:6px;border-radius:8px;border:1px solid #CBD5E1}
`; document.head.appendChild(s); }
const ABAS_F=[['municipio','1 · Município e base'],['pca','2 · PCA e triagem'],['ofertas','3 · Ofertas e proposta'],['radar','4 · Radar de lacunas'],['painel','5 · Painel']];
const ABAS_E=[['m0','M0 Contrato'],['m1','M1 Diagnóstico'],['m2','M2 DFDs'],['m3','M3 Consolidação'],['m4','M4 Aprovação'],['m5','M5 Publicação'],['m6','M6 Capacitação'],['m7','M7 Medição'],['m8','M8 Plano vivo'],['fabrica','Fábrica de documentos'],['docs','Documentos']];
const ABAS_S=[['auditoria','Auditoria'],['testes','Testes e parâmetros']];
function montar(){ css(); let v=$e('view-prumo'); if(!v){ v=document.createElement('div'); v.id='view-prumo'; document.body.appendChild(v); }
 v.innerHTML=`<div class="pr-top"><button onclick="PRUMO.fechar()">← Voltar</button><div><b>PRUMO</b> <span class="sub">consultoria de PCA · ${E(P.empNome)}</span></div><span id="pr-sel-mun"></span><span id="pr-modo" class="pr-modo"></span></div>
 <div class="pr-tabs" id="pr-tabs"></div><div class="pr-body" id="pr-body"></div>`; v.style.display='block'; }
function pintarTopo(){ const m=$e('pr-modo'); if(m){ if(P.modo==='servidor'){ m.className='pr-modo srv'; m.textContent='Gravando no servidor · '+P.ev.length+' registros'; } else { m.className='pr-modo loc'; m.textContent='Demonstração local (neste navegador) · '+P.ev.length+' registros'; m.title='A tabela prumo_eventos ainda não existe no banco. Tudo funciona, mas fica só neste navegador.'; } }
 const ms=munsAtivos(); if(P.mun&&(!P.st.mun[P.mun]||P.st.mun[P.mun].arquivado)) P.mun=null; if(!P.mun&&ms.length) P.mun=ms[0].id;
 const s=$e('pr-sel-mun'); if(s) s.innerHTML=ms.length?`<select onchange="PRUMO.mun(this.value)">${ms.map(x=>`<option value="${x.id}" ${x.id===P.mun?'selected':''}>${E(x.nome)}${x.uf?'/'+E(x.uf):''}${x.sintetico?' (demonstração)':''} · ${x.status==='execucao'?'em execução':'prospecção'}</option>`).join('')}</select> <button onclick="PRUMO.aba('municipio');PRUMO.novoMun()">+ Município</button>`:'';
 const m2=munAtual(); const ex=m2&&m2.status==='execucao';
 const t=$e('pr-tabs'); if(t) t.innerHTML='<span class="g">Frente PRUMO</span>'+ABAS_F.map(([k,x])=>`<button class="${P.aba===k?'on':''}" onclick="PRUMO.aba('${k}')">${x}</button>`).join('')+'<span class="g">Execução</span>'+ABAS_E.map(([k,x])=>`<button class="${P.aba===k?'on':''} ${ex?'':'off'}" title="${ex?'':'Disponível quando a proposta fechar e o município migrar para a execução'}" onclick="PRUMO.aba('${k}')">${x}</button>`).join('')+'<span class="g">Sistema</span>'+ABAS_S.map(([k,x])=>`<button class="${P.aba===k?'on':''}" onclick="PRUMO.aba('${k}')">${x}</button>`).join(''); }
function render(){ if(!$e('pr-body')) return; pintarTopo(); const B=$e('pr-body'); const m=munAtual();
 if(!m&&!['testes','auditoria'].includes(P.aba)){ B.innerHTML=telaSemMun(); return; }
 if(ABAS_E.some(a=>a[0]===P.aba)&&m.status!=='execucao'){ B.innerHTML=`<div class="pr-card"><h3>Execução ainda não aberta para ${E(m.nome)}</h3><p class="pr-note">A camada de execução (M0–M8 e a fábrica de documentos) abre quando a proposta é fechada na aba "3 · Ofertas e proposta". O município migra com a base documental, as unidades, o PCA e as lacunas, sem redigitação.</p><button class="pr-btn amb" onclick="PRUMO.aba('ofertas')">Ir para Ofertas e proposta</button></div>`; return; }
 try{ ({municipio:rMun,pca:rPCA,ofertas:rOfertas,radar:rRadar,painel:rPainel,m0:rM0,m1:rM1,m2:rM2,m3:rM3,m4:rM4,m5:rM5,m6:rM6,m7:rM7,m8:rM8,fabrica:rFabrica,docs:rDocs,auditoria:rAuditoria,testes:rTestes})[P.aba](B,m); }catch(err){ console.error('PRUMO',err); B.innerHTML='<div class="pr-al red">Erro ao montar a tela: '+E(err.message)+'</div>'; } }
function telaSemMun(){ return `<div class="pr-card"><h3>Indicar o município</h3><p class="pr-note">Informe nome, CNPJ e UF. A primeira etapa é obrigatória: montar a base documental (papel timbrado, dados do cliente e das secretarias) antes da importação do PCA e de qualquer documento.</p>${formMun()}</div>
 <div class="pr-card"><h3>Demonstração</h3><p class="pr-note">Município sintético "Vale do Exemplo" (UF fictícia EX): PCA espelhando a estrutura de um PCA publicado no PNCP, 4 secretarias, cerca de 40 itens, contrato-modelo no padrão Dom Eliseu. Nenhum dado real.</p><button class="pr-btn amb" onclick="PRUMO.carregarDemo()">Carregar Vale do Exemplo</button> <button class="pr-btn sec" onclick="PRUMO.aba('testes')">Ver roteiro de testes</button></div>`; }
function formMun(){ return `<div class="pr-fg"><div class="pr-f"><label>Nome do município</label><input id="pr-n-nome" placeholder="ex.: Município de ..."></div><div class="pr-f"><label>CNPJ</label><input id="pr-n-cnpj" placeholder="00.000.000/0001-00"></div><div class="pr-f"><label>UF</label><input id="pr-n-uf" maxlength="2"></div><div class="pr-f"><label>Código IBGE (opcional)</label><input id="pr-n-ibge"></div></div><button class="pr-btn" onclick="PRUMO.criarMun()">Indicar município</button>`; }
const chip=(t,c)=>`<span class="pr-chip" style="background:${c}">${E(t)}</span>`;
const kpi=(v,t,cls)=>`<div class="pr-kpi ${cls||''}"><b>${v}</b><span>${E(t)}</span></div>`;
const inp=(id,lab,val,tipo,extra)=>`<div class="pr-f"><label>${E(lab)}</label><input id="${id}" type="${tipo||'text'}" value="${E(val==null?'':val)}" ${extra||''}></div>`;
const sel=(id,lab,val,ops)=>`<div class="pr-f"><label>${E(lab)}</label><select id="${id}">${ops.map(o=>{ const [k,t]=Array.isArray(o)?o:[o,o]; return `<option value="${E(k)}" ${String(k)===String(val)?'selected':''}>${E(t)}</option>`; }).join('')}</select></div>`;
const val=id=>{ const x=$e(id); return x?x.value.trim():''; };
function exercicios(m){ const c=m.contrato; const L=(c&&c.exercicios&&c.exercicios.length)?c.exercicios:[new Date().getFullYear()+1]; if(!P.ex||!L.map(String).includes(String(P.ex))) P.ex=L[0]; return L; }
function selEx(m){ const L=exercicios(m); return `<div style="display:flex;gap:8px;align-items:center;margin-bottom:10px"><span class="pr-note">Exercício do PCA</span><select class="pr-sel" onchange="PRUMO.ex(this.value)">${L.map(x=>`<option ${String(x)===String(P.ex)?'selected':''}>${x}</option>`).join('')}</select></div>`; }

/* ---------- 1 · Município e base documental ---------- */
function rMun(B,m){ const f=faltasBase(m); const inc=unidadesIncompletas(m); const d=m.base.dados; const ok=!f.length&&!inc.length;
 B.innerHTML=`<div class="pr-card"><div style="display:flex;gap:16px;flex-wrap:wrap;align-items:center"><div style="flex:1;min-width:260px"><b style="font-size:17px">${E(m.nome)}${m.uf?'/'+E(m.uf):''}</b><div class="pr-note">CNPJ ${E(m.cnpj||'—')} · ${m.status==='execucao'?'em execução':'em prospecção'} · indicado em ${fmtDH(m.criado_em)}</div>${m.sintetico?'<div class="pr-note" style="color:#92400E;font-weight:700">Município sintético de demonstração: dados fictícios.</div>':''}</div>
 <div>${ok?chip('Base documental completa','#16A34A'):chip('Base documental incompleta — geração bloqueada','#DC2626')}</div></div>
 ${ok?'':`<div class="pr-al red" style="margin-top:10px"><b>Trava da base documental:</b> nenhuma importação de PCA nem documento sai enquanto faltar:<br>• ${[...f,...inc.map(u=>'dados completos de '+u.nome+' ('+CAMPOS_UN.filter(([k])=>!String(u[k]||'').trim()).map(x=>x[1].toLowerCase()).join(', ')+')')].map(E).join('<br>• ')}</div>`}
 <p class="pr-note" style="margin-top:8px">Coleta nesta versão: assistida (envio do timbrado e preenchimento a partir do site oficial, diário oficial e documentos publicados). A busca automática no site/diário/PNCP entra no Ciclo 4.</p></div>
 <div class="pr-grid2"><div class="pr-card"><h3>Papel timbrado e brasão oficiais</h3><div class="pr-tb">${m.base.timbrado?`<img src="${m.base.timbrado.img}" alt="timbrado"><div class="pr-note">${E(m.base.timbrado.origem||'')} · ${m.base.timbrado.w}×${m.base.timbrado.h}px · ${fmtDH(m.base.timbrado.em)}</div>`:'<div class="pr-al red">Sem papel timbrado.</div>'}</div>
  <div class="pr-f" style="margin-top:8px"><label>Enviar timbrado (imagem do cabeçalho oficial, PNG ou JPG)</label><input type="file" accept="image/*" onchange="PRUMO.timbrado(this)"></div>
  <div class="pr-f"><label>Origem do timbrado</label><input id="pr-tb-orig" placeholder="ex.: cabeçalho do Diário Oficial de 10/12/2026"></div>
  ${m.sintetico?'<button class="pr-btn sec" onclick="PRUMO.timbradoSint()">Gerar timbrado sintético (demonstração)</button>':''}</div>
 <div class="pr-card"><h3>Dados cadastrais do cliente</h3><div class="pr-fg">${inp('pr-d-razao','Razão social / nome oficial',d.razao)}${inp('pr-d-cnpj','CNPJ',d.cnpj||m.cnpj)}${inp('pr-d-endereco','Endereço da sede',d.endereco)}${inp('pr-d-cep','CEP',d.cep)}${inp('pr-d-autoridade','Autoridade máxima',d.autoridade)}${inp('pr-d-cargo','Cargo da autoridade',d.cargo_autoridade||'Prefeito(a) Municipal')}${inp('pr-d-ordenadores','Ordenadores de despesa',d.ordenadores)}${inp('pr-d-site','Site oficial',d.site)}${inp('pr-d-diario','Diário oficial (endereço)',d.diario)}${inp('pr-d-tel','Telefone / e-mail institucional',d.contato)}</div><button class="pr-btn" onclick="PRUMO.salvarDados()">Salvar dados do cliente</button></div></div>
 <div class="pr-card"><h3>Estrutura administrativa — secretarias, órgãos e unidades gestoras (${Object.keys(m.base.unidades).length})</h3><p class="pr-note">Cada unidade com seus dados próprios. Documento da secretaria X sai só com os dados da X.</p>
 <table class="pr-tab"><tr><th>Unidade</th><th>Sigla</th><th>CNPJ</th><th>Endereço</th><th>Responsável</th><th>Situação</th><th></th></tr>${Object.values(m.base.unidades).map(u=>{ const fx=CAMPOS_UN.filter(([k])=>!String(u[k]||'').trim()); return `<tr><td><b>${E(u.nome)}</b><div class="pr-note">${E(u.tipo||'secretaria')}</div></td><td>${E(u.sigla||'')}</td><td>${E(u.cnpj||'(CNPJ do município)')}</td><td>${E(u.endereco||'')}</td><td>${E(u.responsavel||'')}${u.cargo?'<div class="pr-note">'+E(u.cargo)+'</div>':''}</td><td>${fx.length?'<span class="pr-no">falta '+E(fx.map(x=>x[1].toLowerCase()).join(', '))+'</span>':'<span class="pr-ok">completa</span>'}</td><td><button class="pr-btn sec sm" onclick="PRUMO.unidade('${u.id}')">Editar</button></td></tr>`; }).join('')}</table>
 <button class="pr-btn sec" onclick="PRUMO.unidade()">+ Secretaria / órgão</button></div>
 <div class="pr-grid2"><div class="pr-card"><h3>Normas locais</h3>${m.base.normas.length?`<table class="pr-tab"><tr><th>Tipo</th><th>Nº / data</th><th>Ementa</th></tr>${m.base.normas.map(n=>`<tr><td>${E(n.tipo)}</td><td>${E(n.numero)} ${n.data?'· '+fmtD(n.data):''}</td><td>${E(n.ementa)}${n.link?' <a href="'+E(n.link)+'" target="_blank" rel="noopener">abrir</a>':''}</td></tr>`).join('')}</table>`:'<p class="pr-note">Nenhuma norma registrada.</p>'}
  <div class="pr-fg">${sel('pr-no-tipo','Tipo',null,['Decreto de regulamentação da Lei 14.133','Decreto/portaria do PCA','Portaria de designação (agente/comissão)','Modelo oficial','Outra'])}${inp('pr-no-num','Nº (ou "inexistente")','')}${inp('pr-no-data','Data','','date')}${inp('pr-no-ementa','Ementa','')}${inp('pr-no-link','Link','')}</div><button class="pr-btn sec" onclick="PRUMO.norma()">Registrar norma</button></div>
 <div class="pr-card"><h3>Modelos que o município já usa</h3><p class="pr-note">Editais, TRs e avisos anteriores do próprio município (PNCP/portal oficial): referência de forma das peças.</p>${m.base.modelos.length?`<table class="pr-tab"><tr><th>Tipo</th><th>Título</th><th>Origem</th></tr>${m.base.modelos.map(n=>`<tr><td>${E(n.tipo)}</td><td>${E(n.titulo)}</td><td>${n.link?'<a href="'+E(n.link)+'" target="_blank" rel="noopener">'+E(n.origem||'link')+'</a>':E(n.origem||'')}</td></tr>`).join('')}</table>`:'<p class="pr-note">Nenhum modelo registrado.</p>'}
  <div class="pr-fg">${sel('pr-mo-tipo','Tipo',null,['Edital de pregão','Aviso de dispensa','Termo de referência','ETP','Minuta de contrato','Ata de registro de preços','Outro'])}${inp('pr-mo-tit','Título / processo','')}${inp('pr-mo-orig','Origem','PNCP')}${inp('pr-mo-link','Link','')}</div><button class="pr-btn sec" onclick="PRUMO.modelo()">Registrar modelo</button></div></div>
 ${m.sintetico?'':''}<div class="pr-card"><button class="pr-btn sec sm" onclick="PRUMO.arquivarMun()">Arquivar este município</button> <span class="pr-note">Os registros continuam na auditoria; só saem das telas.</span></div>`; }

/* ---------- 2 · PCA e triagem ---------- */
function rPCA(B,m){ const okBase=baseCompleta(m);
 const imp=`<div class="pr-card"><h3>Importar o PCA publicado</h3>${okBase?'':'<div class="pr-al red"><b>Bloqueado pela base documental incompleta.</b> Complete a aba "1 · Município e base" antes de importar. <button class="pr-btn sm red" onclick="PRUMO.tentarImportar()">Tentar importar mesmo assim</button></div>'}
  <p class="pr-note">Nesta versão a importação usa o espelho sintético ou um arquivo baixado do PNCP (JSON da API transacional ou CSV com as mesmas colunas: numeroItem, categoriaItemPcaNome, descricao, unidadeFornecimento, quantidade, valorUnitario, valorTotal, unidadeRequisitante, dataDesejada, grupoContratacaoCodigo, grupoContratacaoNome). A busca ao vivo na API do PNCP entra no Ciclo 4.</p>
  <div class="pr-fg">${inp('pr-pca-ano','Ano do PCA',(m.pca&&m.pca.ano)||new Date().getFullYear(),'number')}${inp('pr-pca-fonte','Fonte','PNCP — plano consolidado')}</div>
  ${m.sintetico?`<button class="pr-btn amb" ${okBase?'':'disabled'} onclick="PRUMO.importarEspelho()">Importar espelho sintético (Vale do Exemplo)</button>`:''}
  <label class="pr-btn sec" style="display:inline-block;${okBase?'':'opacity:.45;pointer-events:none'}">Importar arquivo (JSON/CSV)<input type="file" accept=".json,.csv,.txt" style="display:none" onchange="PRUMO.importarArquivo(this)"></label>
  <button class="pr-btn sec" ${okBase?'':'disabled'} onclick="PRUMO.semPCA()">Registrar: município sem PCA publicado</button></div>`;
 if(!m.pca){ B.innerHTML=imp; return; }
 if(m.pca.status==='ausente'){ B.innerHTML=`<div class="pr-card" style="border:2px solid #DC2626"><h3 style="color:#B91C1C">Sem PCA publicado — diagnóstico E0</h3><p>Verificado em ${fmtDH(m.pca.verificado)} na fonte "${E(m.pca.fonte)}": o município não tem PCA ${E(m.pca.ano)} publicado. É o argumento comercial de entrada: a elaboração e regularização do PCA (art. 12, VII, e §1º, da Lei 14.133/2021) já aparece no mapa de ofertas.</p><button class="pr-btn amb" onclick="PRUMO.aba('ofertas')">Ver mapa de ofertas</button></div>`+imp; return; }
 const t=triar(m); const F=P.filtro||(P.filtro={});
 const lst=t.itens.filter(x=>(!F.un||x.unidadeRequisitante===F.un)&&(!F.cat||x.cat===F.cat)&&(!F.fx||x.faixa===F.fx)&&(!F.tri||x.tri===F.tri)&&(!F.obra||x.obraProj)&&(!F.ap||(x.dupCom.length||x.inc.length))&&(!F.mat||x.maturidade===F.mat));
 const grp=(o,tit)=>`<div class="pr-card"><h4 style="margin-top:0">${tit}</h4><table class="pr-tab">${Object.entries(o).sort((a,b)=>b[1].v-a[1].v).map(([k,x])=>`<tr><td>${E(k)}</td><td class="n">${x.n}</td><td class="n">${fmtR(x.v)}</td><td style="width:90px"><div class="pr-bar"><i style="width:${t.total?x.v/t.total*100:0}%;background:#3B82F6"></i></div></td></tr>`).join('')}</table></div>`;
 const uns=[...new Set(t.itens.map(x=>x.unidadeRequisitante))];
 B.innerHTML=`<div class="pr-kpis">${kpi(fmtR(t.total),'total planejado (PCA '+m.pca.ano+')')}${kpi(t.itens.length,'itens')}${kpi(t.nObras+' · '+fmtR(t.vObras),'obras e projetos','green')}${kpi(t.nGrupo,'com grupo de contratação')}${kpi(t.nDup,'duplicidades entre unidades',t.nDup?'red':'')}${kpi(t.nInc,'itens com inconsistência',t.nInc?'red':'')}</div>
 <div class="pr-card"><b>${E(planoFraco(m,t).motivo)}</b> <span class="pr-note">Importado em ${fmtDH(m.pca.em)} · ${E(m.pca.fonte)}</span><div style="margin-top:8px"><button class="pr-btn" onclick="PRUMO.registrarTriagem()">Registrar triagem</button> <button class="pr-btn sec" onclick="PRUMO.gerarDoc('triagem')">Relatório de triagem (PDF)</button> ${m.triagem?'<span class="pr-ok">Triagem registrada em '+fmtDH(m.triagem.em)+'</span>':''}</div></div>
 <div class="pr-grid3">${grp(t.porUnidade,'Por secretaria / unidade')}${grp(t.porCat,'Por categoria')}${grp(t.porFaixa,'Por faixa de valor')}${grp(t.porTri,'Por período (data desejada)')}${grp(t.porMat,'Maturidade')}</div>
 <div class="pr-card"><h3>Itens do plano (${lst.length} de ${t.itens.length})</h3><div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">
 <select class="pr-sel" onchange="PRUMO.filtro('un',this.value)"><option value="">Todas as unidades</option>${uns.map(u=>`<option ${F.un===u?'selected':''}>${E(u)}</option>`).join('')}</select>
 <select class="pr-sel" onchange="PRUMO.filtro('cat',this.value)"><option value="">Todas as categorias</option>${Object.entries(CAT_T).map(([k,x])=>`<option value="${k}" ${F.cat===k?'selected':''}>${x}</option>`).join('')}</select>
 <select class="pr-sel" onchange="PRUMO.filtro('fx',this.value)"><option value="">Todas as faixas</option>${Object.keys(t.porFaixa).map(k=>`<option ${F.fx===k?'selected':''}>${E(k)}</option>`).join('')}</select>
 <select class="pr-sel" onchange="PRUMO.filtro('tri',this.value)"><option value="">Todos os períodos</option>${Object.keys(t.porTri).sort().map(k=>`<option ${F.tri===k?'selected':''}>${E(k)}</option>`).join('')}</select>
 <select class="pr-sel" onchange="PRUMO.filtro('mat',this.value)"><option value="">Toda maturidade</option><option value="grupo" ${F.mat==='grupo'?'selected':''}>Grupo formado</option><option value="intencao" ${F.mat==='intencao'?'selected':''}>Só intenção</option></select>
 <label class="pr-note"><input type="checkbox" ${F.obra?'checked':''} onchange="PRUMO.filtro('obra',this.checked)"> só obras e projetos</label> <label class="pr-note"><input type="checkbox" ${F.ap?'checked':''} onchange="PRUMO.filtro('ap',this.checked)"> só com apontamento</label></div>
 <div class="pr-scroll"><table class="pr-tab"><tr><th>Nº</th><th>Descrição</th><th>Unidade</th><th>Categoria</th><th>Valor</th><th>Data</th><th>Maturidade</th><th>Apontamentos</th></tr>${lst.map(x=>`<tr style="${x.obraProj?'background:#F0FDF4':''}"><td>${E(x.numeroItem||x._i)}</td><td>${x.obraProj?chip('OBRA/PROJETO','#16A34A')+' ':''}${E(x.descricao)}</td><td>${E(x.unidadeRequisitante)}</td><td>${E(CAT_T[x.cat])}</td><td class="n">${fmtR(x.valor)}</td><td>${fmtD(x.dataDesejada)}</td><td>${x.maturidade==='grupo'?chip('grupo '+(x.grupoContratacaoCodigo||''),'#3B82F6'):chip('intenção','#94A3B8')}</td><td>${x.dupCom.map(o=>`<div class="pr-no">possível duplicidade com nº ${E((t.itens.find(i=>i._i===o)||{}).numeroItem||o)}</div>`).join('')}${x.inc.map(i=>`<div class="pr-no">${E(i)}</div>`).join('')}</td></tr>`).join('')}</table></div></div>`+imp; }

/* ---------- 3 · Ofertas e proposta ---------- */
function rOfertas(B,m){ const cfg=P.st.cfg; if(!m.pca){ B.innerHTML='<div class="pr-card"><h3>Importe o PCA (ou registre a ausência) antes do mapa de ofertas.</h3><button class="pr-btn" onclick="PRUMO.aba(\'pca\')">Ir para PCA e triagem</button></div>'; return; }
 const S=sugestoesOferta(m); const L=linhasProposta(m); const tf=totaisPorFamilia(L); const props=P.st.docs.filter(d=>d.mun===m.id&&d.tipo==='proposta'); const bloqs=P.st.bloq.filter(d=>d.mun===m.id&&d.tipo==='proposta');
 B.innerHTML=`<div class="pr-card"><h3>Mapa de ofertas (${S.length} oportunidades)</h3><p class="pr-note">Para cada item ou grupo triado, o trabalho ofertável com esforço e faixa de preço. Âncora de mercado: ${E(cfg.catalogo.pca.ancora)} Tetos ${cfg.ano_teto}: serviços ${fmtR(cfg.teto_dispensa)} (art. 75, II) · engenharia ${fmtR(cfg.teto_eng)} (art. 75, I).</p>
 <div class="pr-scroll" style="max-height:620px"><table class="pr-tab"><tr><th></th><th>Oportunidade</th><th>Serviço ofertável</th><th>Faixa</th><th>Preço na proposta</th></tr>${S.map(s=>{ const o=m.ofertas[s.chave]; return s.servicos.map((sv,i)=>{ const on=o&&(!o.servicos||o.servicos.includes(sv.k)); const pr=o&&o.precos&&o.precos[sv.k]!=null?o.precos[sv.k]:sv.preco; return `<tr style="${on?'background:#F0FDF4':''}">${i===0?`<td rowspan="${s.servicos.length}">${chip({pca:'PCA',item:'OBRA',grupo:'LICITAÇÃO',lacuna:'LACUNA'}[s.tipo],{pca:'#7C3AED',item:'#16A34A',grupo:'#3B82F6',lacuna:'#EA580C'}[s.tipo])}</td><td rowspan="${s.servicos.length}"><b>${E(s.titulo)}</b><div class="pr-note">${E(s.base)}${s.unidade?' · '+E(s.unidade):''}</div></td>`:''}<td><label><input type="checkbox" ${on?'checked':''} onchange="PRUMO.oferta('${E(s.chave)}','${sv.k}',this.checked)"> ${E(sv.t)}</label>${sv.horas?'<div class="pr-note">esforço ≈ '+sv.horas+' h</div>':''}</td><td class="n">${fmtR(sv.min)} a ${fmtR(sv.max)}</td><td><input type="number" step="10" value="${pr}" style="width:120px;padding:5px;border:1px solid #CBD5E1;border-radius:6px" ${on?'':'disabled'} onchange="PRUMO.ofertaPreco('${E(s.chave)}','${sv.k}',this.value)"></td></tr>`; }).join(''); }).join('')}</table></div></div>
 <div class="pr-grid2"><div class="pr-card"><h3>Proposta comercial</h3><table class="pr-tab"><tr><th>Objeto</th><th>Total</th><th>Teto</th><th></th></tr>${Object.entries(tf).map(([f,v])=>`<tr><td>${E(FAM_T[f])}</td><td class="n">${fmtR(v)}</td><td class="n">${fmtR(tetoFam(f,cfg))}</td><td>${v>tetoFam(f,cfg)?'<span class="pr-no">acima do teto</span>':'<span class="pr-ok">ok</span>'}</td></tr>`).join('')}<tr><td><b>Global</b></td><td class="n"><b>${fmtR(soma(L,l=>l.preco))}</b></td><td></td><td></td></tr></table>
  <div class="pr-f" style="margin-top:8px"><label>Nº da proposta</label><input id="pr-prop-num" value="${E(String(props.length+bloqs.length+1).padStart(3,'0')+'/'+new Date().getFullYear()+'-PRUMO')}"></div>
  <button class="pr-btn amb" onclick="PRUMO.gerarProposta()">Gerar proposta comercial (PDF)</button><p class="pr-note">A proposta sai como minuta interna. O envio ao município só com a aprovação registrada do Lucas.</p></div>
 <div class="pr-card"><h3>Histórico e fechamento</h3>${props.length?`<table class="pr-tab"><tr><th>Proposta</th><th>Emitida</th><th>Hash</th></tr>${props.map(p=>`<tr><td>${E(p.ref)}</td><td>${fmtDH(p.em)}</td><td class="pr-hash">${E(p.hash.slice(0,16))}…</td></tr>`).join('')}</table>`:'<p class="pr-note">Nenhuma proposta emitida.</p>'}
  ${bloqs.length?`<h4>Bloqueios da conferência</h4>${bloqs.slice(-3).map(b=>`<div class="pr-al red">${fmtDH(b.em)}: ${E(b.motivos.join(' · '))}</div>`).join('')}`:''}
  ${m.fechada?`<div class="pr-al green">Proposta ${E(m.fechada.numero)} fechada em ${fmtDH(m.fechada.em)}: município em execução.</div><button class="pr-btn" onclick="PRUMO.aba('m0')">Abrir execução (M0)</button>`:`<button class="pr-btn grn" ${props.length?'':'disabled'} onclick="PRUMO.fecharProposta()">Proposta fechada → migrar para a execução</button><p class="pr-note">Migra base documental, unidades, PCA (itens viram DFDs do próximo exercício) e lacunas (viram recursos no mapa), sem redigitação.</p>`}</div></div>`; }

/* ---------- 4 · Radar de lacunas e recursos ---------- */
function rRadar(B,m){ const R=radar(m); const uns=Object.values(m.base.unidades);
 B.innerHTML=`<div class="pr-card"><h3>Radar de lacunas — necessidades fora do PCA</h3><p class="pr-note">Compara o plano com as necessidades típicas de um município. Lacuna com recurso viável vira oferta. Disponibilidade de programas e editais é sempre "a confirmar" na fonte oficial antes de afirmar ao cliente.</p>
 <table class="pr-tab"><tr><th>Necessidade</th><th>No PCA?</th><th>Situação</th><th></th></tr>${R.map(l=>`<tr><td><b>${E(l.t)}</b><div class="pr-note">${E(l.desc)}</div></td><td>${l.prevista?'<span class="pr-ok">prevista ('+l.achados.length+' item)</span>':'<span class="pr-no">não prevista</span>'}</td><td>${l.registrada?chip('lacuna registrada','#EA580C'):(l.prevista?'—':chip('sugerida','#94A3B8'))}</td><td>${!l.registrada?`<select class="pr-sel" id="pr-lac-un-${l.k}">${uns.map(u=>`<option value="${u.id}" ${l.unidade.test(norm(u.nome))?'selected':''}>${E(u.nome)}</option>`).join('')}</select> <button class="pr-btn sm ${l.prevista?'sec':'amb'}" onclick="PRUMO.registrarLacuna('${l.k}')">Registrar lacuna</button>`:''}</td></tr>`).join('')}</table></div>
 ${Object.values(m.lacunas).map(l=>`<div class="pr-card" style="border-left:5px solid #EA580C"><div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center"><div style="flex:1"><h3 style="margin:0">${E(l.titulo)}</h3><div class="pr-note">${E(nomeUn(m,l.unidade_id))} · valor de referência ${fmtR(l.valor_ref)} · registrada ${fmtDH(l.em)}</div></div>
  <label><input type="checkbox" ${l.vira_oferta?'checked':''} onchange="PRUMO.lacunaOferta('${l.id}',this.checked)"> <b>vira oferta</b> (recurso viável)</label></div>
  <table class="pr-tab" style="margin-top:8px"><tr><th>Rota de recurso</th><th>Degrau de certeza</th><th>Próxima ação</th></tr>${(l.rotas||[]).map((r,i)=>`<tr><td>${E(r.r)}</td><td><select class="pr-sel" onchange="PRUMO.lacunaRota('${l.id}',${i},'degrau',this.value)">${DEGRAUS.map(d=>`<option value="${d.k}" ${r.degrau===d.k?'selected':''}>${d.t}</option>`).join('')}</select></td><td><input value="${E(r.acao)}" style="width:100%;padding:5px;border:1px solid #CBD5E1;border-radius:6px" onchange="PRUMO.lacunaRota('${l.id}',${i},'acao',this.value)"></td></tr>`).join('')}</table></div>`).join('')}`; }

/* ---------- 5 · Painel do município ---------- */
function rPainel(B,m){ const t=m.pca&&m.pca.status==='importado'?triar(m):null; const L=linhasProposta(m); const docs=P.st.docs.filter(d=>d.mun===m.id); const tv=P.st.travas.filter(x=>x.mun===m.id);
 B.innerHTML=`<div class="pr-kpis">${kpi(baseCompleta(m)?'completa':'incompleta','base documental',baseCompleta(m)?'green':'red')}${kpi(m.pca?(m.pca.status==='ausente'?'sem PCA (E0)':fmtR(t.total)):'—','PCA '+((m.pca&&m.pca.ano)||''),m.pca&&m.pca.status==='ausente'?'red':'')}${kpi(t?t.nObras:'—','obras e projetos no plano','green')}${kpi(L.length+' · '+fmtR(soma(L,l=>l.preco)),'serviços na proposta')}${kpi(Object.keys(m.lacunas).length,'lacunas registradas')}${kpi(m.status==='execucao'?'execução':'prospecção','situação',m.status==='execucao'?'green':'')}${kpi(docs.length,'documentos emitidos')}${kpi(tv.length,'travas disparadas')}</div>
 <div class="pr-grid2"><div class="pr-card"><h3>Plano triado</h3>${t?`<p>${t.itens.length} itens · ${fmtR(t.total)} · ${t.nDup} duplicidades · ${t.nInc} inconsistências.</p><table class="pr-tab">${Object.entries(t.porUnidade).sort((a,b)=>b[1].v-a[1].v).map(([k,x])=>`<tr><td>${E(k)}</td><td class="n">${x.n}</td><td class="n">${fmtR(x.v)}</td></tr>`).join('')}</table>`:'<p class="pr-note">'+(m.pca?'Sem PCA publicado: diagnóstico E0.':'PCA não importado.')+'</p>'}</div>
 <div class="pr-card"><h3>Mapa de ofertas e proposta</h3>${L.length?`<table class="pr-tab">${L.map(l=>`<tr><td>${E(l.servico)}<div class="pr-note">${E(l.ref)}</div></td><td class="n">${fmtR(l.preco)}</td></tr>`).join('')}</table>`:'<p class="pr-note">Nenhuma oferta selecionada.</p>'}</div>
 <div class="pr-card"><h3>Radar</h3>${Object.values(m.lacunas).length?Object.values(m.lacunas).map(l=>`<div class="pr-al amber"><b>${E(l.titulo)}</b> — ${(l.rotas||[]).length} rotas · ${l.vira_oferta?'vira oferta':'em análise'}</div>`).join(''):'<p class="pr-note">Nenhuma lacuna registrada.</p>'}</div>
 <div class="pr-card"><h3>Travas disparadas</h3>${tv.length?tv.slice(-8).reverse().map(x=>`<div class="pr-al red"><b>${E(x.tipo)}</b> ${fmtDH(x.em)}: ${E((x.motivos||[]).slice(0,3).join(' · '))}</div>`).join(''):'<p class="pr-note">Nenhuma.</p>'}</div></div>`; }

/* ---------- M0 · Contrato ---------- */
function rM0(B,m){ const c=m.contrato||contratoModelo(m); const f=paramFaltando(m); const uns=Object.values(m.base.unidades);
 B.innerHTML=`<div class="pr-card"><h3>Município-cliente e contrato de consultoria</h3>${f.length?`<div class="pr-al red"><b>Parâmetros faltando para operar:</b> ${E(f.join(' · '))}</div>`:'<div class="pr-al green">Contrato parametrizado: nenhum parâmetro faltando.</div>'}
 <div class="pr-fg">${inp('c-numero','Nº do contrato',c.numero)}${inp('c-valor','Valor (R$)',c.valor,'number','step="0.01"')}${inp('c-ini','Início da vigência',c.vigencia_ini,'date')}${inp('c-fim','Fim da vigência',c.vigencia_fim,'date')}${inp('c-ex','Exercícios-alvo (separados por vírgula)',(c.exercicios||[]).join(', '))}${sel('c-modelo','Modelo de pagamento',c.modelo_pagamento,[['fases','Por produto/fase (ex.: 50/50)'],['unica','Parcela única pós-entrega'],['mensal','Mensal / continuado']])}${inp('c-norma','Norma local do PCA (nº/data ou "inexistente")',c.norma_local)}${inp('c-portal','Portal / processo de origem',c.portal)}${inp('c-processo','Nº do processo',c.processo)}${sel('c-exec','Execução',c.execucao,[['remota','Remota'],['presencial','Presencial'],['hibrida','Híbrida']])}${inp('c-fiscal','Fiscal do contratante',c.fiscal)}${inp('c-gestor','Gestor do contratante',c.gestor)}${inp('c-meta','Meta de capacitação (h)',c.meta_capac_h,'number')}${inp('c-cofre','Acesso operacional ao PNCP (referência ao cofre — nunca a senha)',c.cofre_ref)}${inp('c-canais','Canais de publicação exigidos (pncp, sitio, transparencia, diario)',(c.canais||[]).join(', '))}</div>
 <h4>Aceite e pagamento</h4><div class="pr-fg">${inp('c-prov','Recebimento provisório (dias úteis após a entrega; 0 = no ato)',c.aceite.prov_du,'number')}${inp('c-def','Recebimento definitivo (dias úteis após o provisório)',c.aceite.def_du,'number')}${inp('c-cor','Prazo de correção de devolução (dias úteis)',c.aceite.correcao_du,'number')}${inp('c-pagd','Prazo de pagamento (dias)',c.pagamento.dias,'number')}${sel('c-pagu','Contagem do prazo de pagamento',c.pagamento.uteis?'1':'0',[['1','dias úteis'],['0','dias corridos']])}${inp('c-pagr','Regra de pagamento (texto do TR)',c.pagamento.regra)}</div>
 <h4>Fases contratadas</h4><table class="pr-tab"><tr><th>Fase</th><th>Produto</th><th>Prazo</th><th>Exercício do PCA (dossiê exigido)</th></tr>${(c.fases||[]).map((x,i)=>`<tr><td><input id="c-fk-${i}" value="${E(x.k)}" style="width:50px"></td><td><input id="c-ft-${i}" value="${E(x.t)}" style="width:100%"></td><td><input id="c-fp-${i}" value="${E(x.prazo||'')}" style="width:170px"></td><td><input id="c-fe-${i}" value="${E(x.exercicio||'')}" style="width:80px"></td></tr>`).join('')}</table>
 <h4>Parcelas (modelo por fase)</h4><table class="pr-tab"><tr><th>Parcela</th><th>%</th><th>Fases que liberam</th></tr>${(c.parcelas||[]).map((x,i)=>`<tr><td><input id="c-pt-${i}" value="${E(x.t)}" style="width:100%"></td><td><input id="c-pp-${i}" value="${x.pct}" type="number" style="width:70px"></td><td><input id="c-pf-${i}" value="${E((x.fases||[]).join(', '))}" style="width:120px"></td></tr>`).join('')}</table>
 <h4>Pontos focais por secretaria (obrigação do contratante)</h4><div class="pr-fg">${uns.map(u=>inp('c-pf-'+u.id,u.nome,(c.pontos_focais||{})[u.id])).join('')}</div>
 <button class="pr-btn" onclick="PRUMO.salvarContrato()">Salvar parametrização</button> <button class="pr-btn sec" onclick="PRUMO.modeloDomEliseu()">Aplicar modelo Dom Eliseu (2 exercícios, 50/50)</button>
 <p class="pr-note">Dias úteis contados de segunda a sexta, sem feriados locais nesta versão.</p></div>`; }

/* ---------- M1 · Diagnóstico e mapa de recursos ---------- */
function rM1(B,m){ const dg=m.diag||{}; const al=alertasRecursos(m); const R=Object.values(m.recursos);
 B.innerHTML=`${al.length?`<div class="pr-card"><h3>Alertas de vigência</h3>${al.map(a=>`<div class="pr-al ${a.nivel}">${E(a.txt)}</div>`).join('')}</div>`:''}
 <div class="pr-grid2"><div class="pr-card"><h3>Checklist de conformidade</h3><div class="pr-fg">${sel('dg-pca','PCA do exercício anterior',dg.pca_anterior||'',[['','— selecionar —'],['inexistente','Inexistente'],['existente publicado','Existe e está publicado'],['existente nao publicado','Existe, mas não publicado']])}${inp('dg-link','Link / comprovante do PCA anterior',dg.pca_anterior_link)}${inp('dg-dec','Decreto local do PCA (nº/data ou inexistente)',dg.decreto||((m.contrato&&m.contrato.norma_local)||''))}${sel('dg-adeq','Decreto adequado?',dg.decreto_adequado||'',[['','—'],['adequado','Adequado'],['inadequado','Inadequado — propor minuta'],['inexistente','Inexistente — propor minuta']])}</div>
  <div class="pr-f"><label>Achados (um por linha)</label><textarea id="dg-ach" rows="4">${E((dg.achados||[]).join('\n'))}</textarea></div><button class="pr-btn" onclick="PRUMO.salvarDiag()">Registrar diagnóstico</button> <button class="pr-btn sec" onclick="PRUMO.gerarDoc('diagnostico')">Relatório de Diagnóstico (PDF)</button></div>
 <div class="pr-card"><h3>Histórico de contratações</h3>${m.historico.length?`<table class="pr-tab"><tr><th>Objeto</th><th>Unidade</th><th>Ano</th><th>Qtd.</th></tr>${m.historico.map(h=>`<tr><td>${E(h.objeto)}</td><td>${E(nomeUn(m,h.unidade_id))}</td><td>${h.ano}</td><td class="n">${fmtN(h.qtd)}</td></tr>`).join('')}</table>`:'<p class="pr-note">Sem histórico.</p>'}
  <div class="pr-fg">${inp('h-obj','Objeto','')}${sel('h-un','Unidade','',Object.values(m.base.unidades).map(u=>[u.id,u.nome]))}${inp('h-ano','Ano',new Date().getFullYear(),'number')}${inp('h-qtd','Quantidade contratada','','number')}</div><button class="pr-btn sec" onclick="PRUMO.historico()">Registrar contratação anterior</button></div></div>
 <div class="pr-card"><h3>Mapa de recursos — escada de certeza</h3><table class="pr-tab"><tr><th>Instrumento</th><th>Tipo</th><th>Concedente</th><th>Objeto</th><th>Valor</th><th>Saldo</th><th>Vigência</th><th>Degrau</th><th>Próxima ação</th><th></th></tr>${R.map(r=>`<tr><td><b>${E(r.numero)}</b></td><td>${E(TIPO_REC[r.tipo]||r.tipo)}</td><td>${E(r.concedente||'')}</td><td>${E(r.objeto||'')}</td><td class="n">${fmtR(r.valor)}</td><td class="n">${fmtR(r.saldo)}</td><td>${fmtD(r.vigencia_fim)}</td><td>${chip(degrau(r.degrau).t,degrau(r.degrau).n>=4?'#16A34A':(r.degrau==='em_risco'?'#DC2626':'#F59E0B'))}</td><td class="pr-note">${E(r.proxima_acao||'')}</td><td><button class="pr-btn sec sm" onclick="PRUMO.recurso('${r.id}')">Editar</button></td></tr>`).join('')}</table><button class="pr-btn sec" onclick="PRUMO.recurso()">+ Recurso / instrumento</button></div>`; }
const TIPO_REC={dotacao:'Dotação própria (LOA)',convenio:'Convênio',contrato_repasse:'Contrato de repasse',emenda:'Emenda parlamentar',transferencia_especial:'Transferência especial',fundo_a_fundo:'Fundo a fundo'};

/* ---------- M2 · Coleta de DFDs ---------- */
const ST_DFD={rascunho:['Rascunho','#94A3B8'],em_revisao:['Em revisão da consultoria','#F59E0B'],validado:['Validado','#16A34A'],devolvido:['Devolvido','#DC2626']};
function rM2(B,m){ const ex=(exercicios(m),P.ex); const L=dfdsEx(m,ex); const D2=duplicidades(m,ex); const uns=Object.values(m.base.unidades);
 B.innerHTML=selEx(m)+`<div class="pr-kpis">${uns.map(u=>{ const lu=L.filter(d=>d.unidade_id===u.id); const pend=lu.filter(d=>d.status!=='validado'&&d.status!=='devolvido').length; return kpi(lu.length+' DFD · '+pend+' pendente(s)',u.nome,pend?'':'green'); }).join('')}</div>
 ${D2.length?`<div class="pr-card" style="border:2px solid #DC2626"><h3 style="color:#B91C1C">Duplicidades entre unidades (${D2.length})</h3>${D2.map(p=>`<div class="pr-al red"><b>${E(p.a.descricao)}</b> (${E(nomeUn(m,p.a.unidade_id))}) × <b>${E(p.b.descricao)}</b> (${E(nomeUn(m,p.b.unidade_id))}) · semelhança ${fmtN(p.s*100)}%<br><button class="pr-btn sm grn" onclick="PRUMO.agrupar('${p.a.id}','${p.b.id}')">Agrupar em grupo de contratação único</button> <button class="pr-btn sm sec" onclick="PRUMO.statusDFD('${p.b.id}','devolvido','duplicidade com item de outra unidade')">Devolver o segundo</button></div>`).join('')}</div>`:''}
 <div class="pr-card"><h3>DFDs do PCA ${ex} (${L.length})</h3><div style="margin-bottom:8px"><button class="pr-btn" onclick="PRUMO.dfd()">+ Novo DFD</button> <button class="pr-btn sec" onclick="PRUMO.validarTodos()">Validar todos em revisão</button> ${uns.map(u=>`<button class="pr-btn sec sm" onclick="PRUMO.gerarDoc('dfd','${u.id}')">DFD ${E(u.sigla||u.nome)} (PDF)</button>`).join('')}</div>
 <div class="pr-scroll"><table class="pr-tab"><tr><th>Objeto</th><th>Unidade</th><th>Cat.</th><th>Qtd.</th><th>Valor</th><th>Data</th><th>Grupo</th><th>Recurso</th><th>Situação</th><th></th></tr>${L.map(d=>`<tr><td>${E(d.descricao)}${d.remanescente?'<div class="pr-note">remanescente: já contratado '+fmtN(d.qtd_contratada)+' de '+fmtN(d.qtd_necessaria)+'</div>':''}</td><td>${E(nomeUn(m,d.unidade_id))}</td><td>${E(d.categoria)}</td><td class="n">${fmtN(d.qtd)}</td><td class="n">${fmtR(v$(d))}</td><td>${fmtD(d.data_desejada)}</td><td>${E(d.grupo_nome||d.grupo||'')}</td><td>${E(recTxt(m,d))}</td><td>${chip(ST_DFD[d.status][0],ST_DFD[d.status][1])}${d.motivo&&d.status==='devolvido'?'<div class="pr-note">'+E(d.motivo)+'</div>':''}</td><td style="white-space:nowrap"><button class="pr-btn sec sm" onclick="PRUMO.dfd('${d.id}')">Editar</button>${d.status==='rascunho'?`<button class="pr-btn sec sm" onclick="PRUMO.statusDFD('${d.id}','em_revisao')">Enviar p/ revisão</button>`:''}${d.status==='em_revisao'?`<button class="pr-btn grn sm" onclick="PRUMO.statusDFD('${d.id}','validado')">Validar</button><button class="pr-btn red sm" onclick="PRUMO.devolverDFD('${d.id}')">Devolver</button>`:''}</td></tr>`).join('')}</table></div></div>`; }

/* ---------- M3 · Consolidação ---------- */
function rM3(B,m){ const ex=(exercicios(m),P.ex); const A=avaliarConsolidacao(m,ex); const vv=versaoAtual(m,ex); const tot=soma(A.ok,v$); const abc=curvaABC(A.ok);
 const fontes=Object.entries(A.porFonte).map(([id,v])=>{ const r=m.recursos[id]; return {r,v,ok:r.tipo==='dotacao'||!(+r.saldo)||v<=+r.saldo}; });
 B.innerHTML=selEx(m)+`<div class="pr-kpis">${kpi(A.ok.length,'itens aptos ao plano','green')}${kpi(fmtR(tot),'valor apto')}${kpi(A.bloq.length,'barrados pela trava do PCA',A.bloq.length?'red':'')}${kpi(A.capt.length,'na fila de captação')}${kpi(vv?'v'+vv.v+' · '+EST_PLANO[vv.estado]:'—','versão atual')}</div>
 <div class="pr-card"><h3>Trava do PCA</h3><p class="pr-note">Não entra no plano consolidado: (i) item sem recurso nem dotação, (ii) duplicidade não resolvida, (iii) data desejada incompatível com a vigência do instrumento, (iv) soma por fonte maior que o saldo. Itens barrados vão para a fila de captação ou de saneamento, com o motivo registrado na auditoria.</p>
 ${A.bloq.length?`<table class="pr-tab"><tr><th>Item</th><th>Unidade</th><th>Valor</th><th>Motivo do bloqueio</th><th>Destino</th></tr>${A.bloq.map(b=>`<tr><td>${E(b.d.descricao)}</td><td>${E(nomeUn(m,b.d.unidade_id))}</td><td class="n">${fmtR(v$(b.d))}</td><td class="pr-no">${E(b.mot.join('; '))}</td><td>${b.destino==='captacao'?chip('fila de captação','#EA580C'):chip('sanear','#DC2626')}</td></tr>`).join('')}</table>`:'<div class="pr-al green">Nenhum item barrado.</div>'}
 <div style="margin-top:10px"><button class="pr-btn amb" onclick="PRUMO.fecharConsolidacao()">Fechar consolidação (gera nova versão)</button></div></div>
 <div class="pr-grid2"><div class="pr-card"><h3>Soma por fonte × saldo</h3><table class="pr-tab"><tr><th>Fonte</th><th>Soma</th><th>Saldo</th><th></th></tr>${fontes.map(x=>`<tr><td>${E(x.r.numero)}</td><td class="n">${fmtR(x.v)}</td><td class="n">${x.r.tipo==='dotacao'?'LOA':fmtR(x.r.saldo)}</td><td>${x.ok?'<span class="pr-ok">confere</span>':'<span class="pr-no">estouro</span>'}</td></tr>`).join('')}</table></div>
 <div class="pr-card"><h3>Curva ABC (prévia)</h3><table class="pr-tab">${['A','B','C'].map(c=>{ const g=abc.filter(x=>x.classe===c); return `<tr><td><b>${c}</b></td><td class="n">${g.length} itens</td><td class="n">${fmtR(soma(g,x=>x.v))}</td></tr>`; }).join('')}</table>
 <div style="margin-top:8px"><button class="pr-btn sec sm" onclick="PRUMO.gerarDoc('plano')">Plano consolidado (PDF)</button><button class="pr-btn sec sm" onclick="PRUMO.csv('plano')">Plano (planilha CSV)</button><button class="pr-btn sec sm" onclick="PRUMO.gerarDoc('abc')">Curva ABC (PDF)</button><button class="pr-btn sec sm" onclick="PRUMO.csv('abc')">ABC (CSV)</button><button class="pr-btn sec sm" onclick="PRUMO.gerarDoc('calendario')">Calendário (PDF)</button><button class="pr-btn sec sm" onclick="PRUMO.gerarDoc('matriz')">Matriz item × recurso (PDF)</button><button class="pr-btn sec sm" onclick="PRUMO.csv('matriz')">Matriz (CSV)</button></div><p class="pr-note">Os documentos saem da última versão fechada.</p></div></div>
 <div class="pr-card"><h3>Mesa de consolidação — itens aptos (${A.ok.length})</h3><div class="pr-scroll"><table class="pr-tab"><tr><th>Objeto</th><th>Unidade</th><th>Grupo</th><th>Valor</th><th>Data</th><th>Recurso</th><th>Degrau</th><th>Destino</th></tr>${A.ok.map(d=>{ const r=d.recurso_id&&m.recursos[d.recurso_id]; const cap=A.capt.includes(d); return `<tr><td>${E(d.descricao)}</td><td>${E(nomeUn(m,d.unidade_id))}</td><td>${E(d.grupo_nome||'')}</td><td class="n">${fmtR(v$(d))}</td><td>${fmtD(d.data_desejada)}</td><td>${E(recTxt(m,d))}</td><td>${r?E(degrau(r.degrau).t):'LOA'}</td><td>${cap?chip('fila de captação','#EA580C'):chip('fila de licitação','#16A34A')}</td></tr>`; }).join('')}</table></div></div>`; }

/* ---------- M4 · Aprovação ---------- */
function rM4(B,m){ const ex=(exercicios(m),P.ex); const V=versoes(m,ex); const vv=versaoAtual(m,ex); const tv=m.bloqueios.filter(b=>b.trava==='alteracao'&&String(b.exercicio)===String(ex));
 const acoes=vv?{em_consolidacao:[['submetido','Submeter à autoridade','']],submetido:[['em_analise','Registrar: em análise','sec'],['devolvido','Registrar devolução com apontamentos','red'],['aprovado','Registrar aprovação da autoridade','grn']],em_analise:[['devolvido','Registrar devolução com apontamentos','red'],['aprovado','Registrar aprovação da autoridade','grn']],devolvido:[],aprovado:[]}[vv.estado]:[];
 B.innerHTML=selEx(m)+`<div class="pr-card"><h3>Fluxo de aprovação — PCA ${ex}</h3><p class="pr-note">A consultoria nunca aprova: o sistema registra a decisão do agente público competente (quem, quando, sobre qual versão). Depois de aprovado, qualquer alteração exige justificativa e gera nova versão com trilha.</p>
 ${vv?`<div class="pr-al blue">Versão atual: <b>v${vv.v}</b> — ${E(EST_PLANO[vv.estado])} · ${vv.itens.length} itens · ${fmtR(vv.total)}</div><div class="pr-fg">${inp('ap-aut','Autoridade competente',m.base.dados.autoridade||'')}${inp('ap-data','Data',hoje(),'date')}${inp('ap-apont','Apontamentos (devolução) / ato de aprovação','')}</div>${acoes.map(([s,t,c])=>`<button class="pr-btn ${c}" onclick="PRUMO.estadoPlano('${s}')">${t}</button>`).join('')}${vv.estado==='devolvido'?'<div class="pr-al amber">Versão devolvida: corrija os DFDs (M2) e feche nova consolidação (M3) para gerar a próxima versão.</div>':''}`:'<div class="pr-al amber">Nenhuma versão: feche a consolidação no M3.</div>'}
 ${versaoAprovada(m,ex)?`<div style="margin-top:10px"><button class="pr-btn sec" onclick="PRUMO.alterarAprovado()">Alterar item do plano aprovado</button></div>`:''}</div>
 <div class="pr-card"><h3>Versões e trilha (${V.length})</h3>${V.slice().reverse().map(x=>`<div style="border-left:4px solid ${x.estado==='aprovado'?'#16A34A':(x.estado==='devolvido'?'#DC2626':'#F59E0B')};padding:6px 10px;margin-bottom:10px"><b>v${x.v}</b> · ${E(EST_PLANO[x.estado])} · ${x.itens.length} itens · ${fmtR(x.total)} ${x.motivo?'<div class="pr-note">Motivo da versão: '+E(x.motivo)+'</div>':''}<div class="pr-hash">${E(x.hash)}</div>${x.hist.map(h=>`<div class="pr-note">${fmtDH(h.em)} — ${E(EST_PLANO[h.estado]||h.estado)} ${h.autoridade?'por '+E(h.autoridade):'(registrado por '+E(h.por||'')+')'} ${h.apontamentos?'· '+E(h.apontamentos):''}</div>`).join('')}</div>`).join('')||'<p class="pr-note">—</p>'}</div>
 ${tv.length?`<div class="pr-card"><h3>Alterações bloqueadas</h3>${tv.map(b=>`<div class="pr-al red">${fmtDH(b.em)}: ${E(b.motivo)}</div>`).join('')}</div>`:''}`; }

/* ---------- M5 · Publicação e dossiê ---------- */
function rM5(B,m){ const ex=(exercicios(m),P.ex); const canais=(m.contrato&&m.contrato.canais)||['pncp','sitio']; const pub=m.pub[ex]||{}; const f=faltasDossie(m,ex); const va=versaoAprovada(m,ex);
 B.innerHTML=selEx(m)+`<div class="pr-card"><h3>Checklist de publicação — PCA ${ex}${va?' (v'+va.v+' aprovada)':''}</h3>
 <table class="pr-tab"><tr><th>Canal</th><th>Comprovante</th><th>Registrar</th></tr>${canais.map(c=>{ const x=pub[c]; return `<tr><td><b>${E(CANAIS[c]||c)}</b></td><td>${x?`<span class="pr-ok">✔</span> ${E(x.link||x.arquivo_nome||'')}<div class="pr-note">${fmtDH(x.data)} · ${E(x.responsavel)}${x.arquivo_hash?' · SHA-256 '+E(x.arquivo_hash.slice(0,12))+'…':''}</div>`:'<span class="pr-no">faltando</span>'}</td><td><input id="pub-l-${c}" placeholder="link" style="width:220px;padding:5px;border:1px solid #CBD5E1;border-radius:6px"> <input id="pub-f-${c}" type="file" style="width:190px"> <button class="pr-btn sm" onclick="PRUMO.comprovante('${c}')">Anexar</button></td></tr>`; }).join('')}</table>
 <div class="pr-fg" style="margin-top:8px">${inp('pub-resp','Responsável pela publicação',autor())}${inp('pub-data','Data e hora da publicação',new Date().toISOString().slice(0,16),'datetime-local')}</div>
 ${f.length?`<div class="pr-al red"><b>Dossiê não fecha:</b> ${E(f.join(' · '))}. Sem dossiê completo, a medição da fase não libera.</div>`:'<div class="pr-al green">Comprovantes completos.</div>'}
 <button class="pr-btn amb" onclick="PRUMO.gerarDossie()">Gerar Dossiê de Evidências</button> ${m.dossie[ex]?'<span class="pr-ok">Dossiê gerado em '+fmtDH(m.dossie[ex].em)+'</span>':''}</div>`; }

/* ---------- M6 · Capacitação ---------- */
function rM6(B,m){ const cs=capacSaldo(m); const uns=Object.values(m.base.unidades);
 B.innerHTML=`<div class="pr-kpis">${kpi(cs.meta+' h','meta contratada')}${kpi(fmtN(cs.feita,1)+' h','executada','green')}${kpi(fmtN(cs.saldo,1)+' h','saldo restante',cs.saldo?'red':'green')}</div>
 <div class="pr-card"><h3>Registrar sessão</h3><div class="pr-fg">${inp('cp-data','Data',hoje(),'date')}${sel('cp-fmt','Formato','on-line ao vivo',['presencial','on-line ao vivo'])}${inp('cp-h','Carga horária (h)','4','number','step="0.5"')}${inp('cp-pauta','Pauta','Metodologia do PCA, DFD e PGC')}${inp('cp-mat','Material utilizado (arquivo/link)','')}</div>
 <div class="pr-f"><label>Lista de presença — um participante por linha: Nome | sigla da unidade (${uns.map(u=>E(u.sigla||u.nome)).join(', ')})</label><textarea id="cp-pres" rows="4"></textarea></div><button class="pr-btn" onclick="PRUMO.capacitacao()">Registrar sessão</button></div>
 <div class="pr-card"><h3>Sessões (${m.capac.length})</h3>${m.capac.map(s=>`<div class="pr-al blue">${fmtD(s.data)} · ${E(s.formato)} · ${fmtN(s.horas,1)} h · ${(s.presenca||[]).length} participantes · ${E(s.pauta||'')} <button class="pr-btn sec sm" onclick="PRUMO.gerarDoc('presenca','${s.id}')">Lista de presença (PDF)</button></div>`).join('')||'<p class="pr-note">Nenhuma.</p>'}</div>`; }

/* ---------- M7 · Medição e faturamento ---------- */
function rM7(B,m){ const c=m.contrato; if(!c){ B.innerHTML='<div class="pr-card">Parametrize o contrato (M0).</div>'; return; } const PA=parcelasDo(c); const libPct=soma(PA.filter(p=>m.med['_parc_'+p.id]),p=>p.pct);
 B.innerHTML=`<div class="pr-kpis">${kpi(fmtR(c.valor),'valor do contrato')}${kpi(fmtN(libPct,1)+'%','liberado','green')}${kpi(fmtR((+c.valor||0)*libPct/100),'valor liberado','green')}${kpi({fases:'por fase',unica:'parcela única',mensal:'mensal'}[c.modelo_pagamento],'modelo de pagamento')}</div>
 <div class="pr-card"><h3>Fases e produtos</h3><table class="pr-tab"><tr><th>Fase</th><th>Produto</th><th>Situação</th><th>Prazos</th><th>Ações</th></tr>${(c.fases||[]).map(f=>{ const e=estadoFase(m,f.k); const x=m.med[f.k]||{}; const prov=x.entregue?addDU(x.entregue,+c.aceite.prov_du||0):null; const def=x.provisorio?addDU(x.provisorio,+c.aceite.def_du||0):null;
  return `<tr><td><b>${E(f.k)}</b></td><td>${E(f.t)}${f.exercicio?'<div class="pr-note">exige dossiê do PCA '+f.exercicio+'</div>':''}</td><td>${chip(EST_FASE[e][0],EST_FASE[e][1])}${x.devolvido_motivo?'<div class="pr-no">'+E(x.devolvido_motivo)+' · corrigir até '+fmtD(x.prazo_correcao)+'</div>':''}</td><td class="pr-note">${x.entregue?'entregue '+fmtD(x.entregue)+'<br>provisório até '+fmtD(prov):''}${x.provisorio?'<br>definitivo até '+fmtD(def):''}${x.definitivo?'<br>definitivo em '+fmtD(x.definitivo):''}</td>
  <td style="white-space:nowrap">${e==='pendente'||e==='devolvido'?`<button class="pr-btn sm" onclick="PRUMO.produto('${f.k}','entregue')">Registrar entrega</button>`:''}${e==='entregue'?`<button class="pr-btn sm" onclick="PRUMO.produto('${f.k}','provisorio')">Recebimento provisório</button><button class="pr-btn red sm" onclick="PRUMO.devolverProduto('${f.k}')">Devolver</button>`:''}${e==='provisorio'?`<button class="pr-btn grn sm" onclick="PRUMO.produto('${f.k}','definitivo')">Recebimento definitivo</button><button class="pr-btn red sm" onclick="PRUMO.devolverProduto('${f.k}')">Devolver</button>`:''}</td></tr>`; }).join('')}</table></div>
 <div class="pr-card"><h3>Parcelas e faturamento</h3><table class="pr-tab"><tr><th>Parcela</th><th>%</th><th>Valor</th><th>Situação</th><th>Data-limite de pagamento</th><th></th></tr>${PA.map(p=>{ const lib=m.med['_parc_'+p.id]; const f=lib?[]:faltasMedicao(m,p); return `<tr><td>${E(p.t)}</td><td class="n">${fmtN(p.pct,1)}%</td><td class="n">${fmtR((+c.valor||0)*p.pct/100)}</td><td>${lib?chip('liberada '+fmtD(lib.data),'#16A34A')+(lib.nf?'<div class="pr-note">NF '+E(lib.nf)+'</div>':'')+(lib.pago_em?'<div class="pr-ok">pago '+fmtD(lib.pago_em)+'</div>':''):(f.length?'<div class="pr-no">'+f.map(E).join('<br>')+'</div>':'<span class="pr-ok">pronta para liberar</span>')}</td><td>${lib?fmtD(lib.data_limite):'—'}</td><td>${lib?(lib.pago_em?'':`<button class="pr-btn sec sm" onclick="PRUMO.pagamento('${p.id}')">Registrar NF / pagamento</button>`):`<button class="pr-btn amb sm" onclick="PRUMO.liberar('${p.id}')">Liberar medição</button>`}</td></tr>`; }).join('')}</table>
 <p class="pr-note">Regra: ${E((c.pagamento||{}).regra||'')}. Pagamento sempre condicionado à regularidade fiscal da contratada.</p><button class="pr-btn sec" onclick="PRUMO.gerarDoc('medicao')">Relatório de Medição (PDF)</button></div>`; }

/* ---------- M8 · Plano vivo ---------- */
function rM8(B,m){ const ex=(exercicios(m),P.ex); const L=planejadoExecutado(m,ex); const R=riscos(m,ex);
 B.innerHTML=selEx(m)+(versaoAprovada(m,ex)?'':'<div class="pr-al amber">Sem versão aprovada do PCA '+ex+'.</div>')+`<div class="pr-kpis">${kpi(fmtR(soma(L,x=>x.est)),'estimado no plano')}${kpi(fmtR(soma(L,x=>x.real)),'realizado (contratado)','green')}${kpi(L.filter(x=>['contratado','executado'].includes(x.sit)).length+' / '+L.length,'itens contratados')}${kpi(L.filter(x=>x.precisaJust).length,'saídas sem justificativa',L.some(x=>x.precisaJust)?'red':'')}</div>
 <div class="pr-card"><h3>Planejado × executado</h3><div class="pr-scroll"><table class="pr-tab"><tr><th>Item</th><th>Estimado</th><th>Situação</th><th>Processo</th><th>Valor contratado</th><th>Exceção justificada</th><th></th></tr>${L.map(x=>`<tr><td>${E(x.d.descricao)}<div class="pr-note">${E(nomeUn(m,x.d.unidade_id))}</div></td><td class="n">${fmtR(x.est)}</td><td><select class="pr-sel" id="x-s-${x.d.id}">${Object.entries(SIT_EXEC).map(([k,t])=>`<option value="${k}" ${x.sit===k?'selected':''}>${t}</option>`).join('')}</select></td><td><input id="x-p-${x.d.id}" value="${E(x.processo)}" style="width:120px;padding:4px;border:1px solid #CBD5E1;border-radius:6px"></td><td><input id="x-v-${x.d.id}" type="number" value="${x.real||''}" style="width:110px;padding:4px;border:1px solid #CBD5E1;border-radius:6px"></td><td>${x.exc?E(x.exc.justificativa):(x.precisaJust?'<span class="pr-no">falta justificativa</span>':'')}</td><td style="white-space:nowrap"><button class="pr-btn sm" onclick="PRUMO.execItem('${x.d.id}')">Salvar</button>${x.precisaJust||x.sit==='cancelado'?`<button class="pr-btn sm amb" onclick="PRUMO.excecao('${x.d.id}')">Justificar</button>`:''}</td></tr>`).join('')}</table></div></div>
 <div class="pr-grid2"><div class="pr-card"><h3>Contratação fora do plano</h3>${m.foraPlano.map(f=>`<div class="pr-al amber">${E(f.objeto)} · ${fmtR(f.valor)} — ${E(f.justificativa)}</div>`).join('')}<div class="pr-fg">${inp('fp-obj','Objeto','')}${inp('fp-val','Valor','','number')}${inp('fp-just','Justificativa (obrigatória)','')}</div><button class="pr-btn sec" onclick="PRUMO.foraPlano()">Registrar</button></div>
 <div class="pr-card"><h3>Riscos (${R.length})</h3>${R.map(r=>`<div class="pr-al ${r.nivel==='Alto'?'red':'amber'}">${E(r.nivel)}: ${E(r.txt)}</div>`).join('')||'<p class="pr-note">Nenhum.</p>'}<button class="pr-btn sec" onclick="PRUMO.gerarDoc('pxe')">Relatório Planejado × Executado (PDF)</button></div></div>`; }

/* ---------- Fábrica de documentos ---------- */
function rFabrica(B,m){ const ex=(exercicios(m),P.ex); const va=versaoAprovada(m,ex); const base=va?itensDaVersao(m,va):dfdsEx(m,ex).filter(d=>d.status==='validado'); const pk=Object.values(m.pacotes).filter(p=>!p.arquivado);
 B.innerHTML=selEx(m)+`<div class="pr-card"><h3>Fábrica de documentos — dispensa e pregão</h3><p class="pr-note">A partir do item aprovado do PCA e da matriz item × recurso, o sistema monta o pacote do processo: DFD, ETP, TR (ou projeto básico), pesquisa de preços, aviso de dispensa ou edital de pregão, minuta de contrato, minuta de ata SRP quando for registro de preços, e modelo de proposta com declarações. Tudo no timbrado da secretaria demandante. Antes de liberar, a conferência valida datas × vigência do recurso, valor × teto da modalidade, horários entre aviso, TR e minuta, objeto idêntico e campos obrigatórios. Inconsistência bloqueia o pacote.</p>${va?'':'<div class="pr-al amber">Sem versão aprovada do PCA '+ex+': usando os DFDs validados.</div>'}</div>
 <div class="pr-card"><h3>Pacotes (${pk.length})</h3>${pk.length?`<table class="pr-tab"><tr><th>Objeto</th><th>Modalidade</th><th>Valor</th><th>Sessão</th><th>Conferência</th><th></th></tr>${pk.map(p=>{ const d=m.dfds[p.item]; const doc=docPacote(m,p); const mot=conferir(m,doc); const pc=pacoteCalc(m,p); return `<tr><td><b>${E(p.objeto)}</b><div class="pr-note">${E(d?nomeUn(m,d.unidade_id):'')}</div></td><td>${E(MODALIDADES[p.modalidade])}${p.srp?'<br>'+chip('SRP','#7C3AED'):''}</td><td class="n">${fmtR(pc.total)}</td><td>${fmtD(p.abertura)} ${E(p.hora)}</td><td>${mot.length?'<div class="pr-no">BLOQUEADO</div><div class="pr-note">'+mot.map(E).join('<br>')+'</div>':'<span class="pr-ok">consistente</span>'}</td><td style="min-width:320px;max-width:520px"><button class="pr-btn amb sm" onclick="PRUMO.gerarPacote('${p.id}')">Gerar pacote (PDF)</button><button class="pr-btn sec sm" onclick="PRUMO.pacote('${p.id}')">Editar</button><br>${pecasPacote(m,p).map(x=>`<button class="pr-btn sec sm" onclick="PRUMO.gerarPacote('${p.id}','${x[0]}')">${E(x[1])}</button>`).join('')}<button class="pr-btn sec sm" onclick="PRUMO.editavel('${p.id}')">Editável (HTML)</button></td></tr>`; }).join('')}</table>`:'<p class="pr-note">Nenhum pacote montado.</p>'}</div>
 <div class="pr-card"><h3>Itens do plano disponíveis (${base.length})</h3><div class="pr-scroll"><table class="pr-tab"><tr><th>Item</th><th>Unidade</th><th>Valor</th><th>Modalidade provável</th><th></th></tr>${base.map(d=>`<tr><td>${E(d.descricao)}</td><td>${E(nomeUn(m,d.unidade_id))}</td><td class="n">${fmtR(v$(d))}</td><td>${E({dispensa:'Dispensa',pregao:'Pregão',concorrencia:'Concorrência (ciclo seguinte)'}[modalidadeSug(d.categoria,v$(d))])}</td><td><button class="pr-btn sm" onclick="PRUMO.novoPacote('${d.id}')">Montar pacote</button></td></tr>`).join('')}</table></div></div>`; }

/* ---------- Documentos ---------- */
const DOCS10=[['dfd','DFD por unidade','M2'],['diagnostico','Relatório de Diagnóstico (com mapa de recursos)','M1'],['plano','Plano Consolidado (PDF + planilha)','M3'],['abc','Curva ABC','M3'],['calendario','Calendário de Contratações','M3'],['matriz','Matriz Item × Recurso','M3'],['dossie','Dossiê de Evidências da Publicação','M5'],['presenca','Ata / Lista de Presença de Capacitação','M6'],['medicao','Relatório de Medição por Fase','M7'],['pxe','Relatório Planejado × Executado (com riscos)','M8']];
function rDocs(B,m){ const ex=(exercicios(m),P.ex); const docs=P.st.docs.filter(d=>d.mun===m.id); const bl=P.st.bloq.filter(d=>d.mun===m.id);
 B.innerHTML=selEx(m)+`<div class="pr-card"><h3>Os 10 documentos da execução</h3><table class="pr-tab"><tr><th>Documento</th><th>Módulo</th><th>Emitidos</th><th>Último</th><th></th></tr>${DOCS10.map(([k,t,mod])=>{ const ds=docs.filter(d=>d.tipo===k); const u=ds[ds.length-1]; return `<tr><td><b>${E(t)}</b></td><td>${mod}</td><td class="n">${ds.length}</td><td>${u?fmtDH(u.em)+' · <span class="pr-hash">'+E(u.hash.slice(0,12))+'…</span>':'<span class="pr-no">não emitido</span>'}</td><td>${k==='dfd'?Object.values(m.base.unidades).map(un=>`<button class="pr-btn sec sm" onclick="PRUMO.gerarDoc('dfd','${un.id}')">${E(un.sigla||un.nome)}</button>`).join(''):(k==='presenca'?m.capac.map(s=>`<button class="pr-btn sec sm" onclick="PRUMO.gerarDoc('presenca','${s.id}')">${fmtD(s.data)}</button>`).join(''):(k==='dossie'?`<button class="pr-btn sec sm" onclick="PRUMO.gerarDossie()">Gerar</button>`:`<button class="pr-btn sec sm" onclick="PRUMO.gerarDoc('${k}')">Gerar</button>`))}</td></tr>`; }).join('')}</table></div>
 <div class="pr-card"><h3>Emitidos (${docs.length})</h3><div class="pr-scroll"><table class="pr-tab"><tr><th>Quando</th><th>Documento</th><th>Unidade</th><th>Pág.</th><th>Por</th><th>Hash SHA-256 do PDF</th></tr>${docs.slice().reverse().map(d=>`<tr><td>${fmtDH(d.em)}</td><td>${E(d.titulo)}</td><td>${E(d.unidade_id?nomeUn(m,d.unidade_id):'Prefeitura')}</td><td class="n">${d.paginas}</td><td>${E(d.por)}</td><td class="pr-hash">${E(d.hash)}</td></tr>`).join('')}</table></div></div>
 <div class="pr-card"><h3>Gerações bloqueadas pela conferência (${bl.length})</h3>${bl.slice(-12).reverse().map(b=>`<div class="pr-al red">${fmtDH(b.em)} · <b>${E(b.titulo)}</b>: ${E(b.motivos.join(' · '))}</div>`).join('')||'<p class="pr-note">Nenhuma.</p>'}</div>`; }

/* ---------- Auditoria ---------- */
function rAuditoria(B){ const L=P.ev.slice(-400).reverse();
 B.innerHTML=`<div class="pr-card"><h3>Trilha de auditoria (${P.ev.length} registros)</h3><p class="pr-note">Registro somente-inserção: cada evento carrega o hash do anterior. Qualquer alteração posterior quebra a cadeia.</p><button class="pr-btn" onclick="PRUMO.verificar()">Verificar a cadeia agora</button> <span id="pr-verif"></span>
 <div class="pr-scroll" style="margin-top:10px"><table class="pr-tab"><tr><th>#</th><th>Quando</th><th>Evento</th><th>Município</th><th>Autor</th><th>Hash</th></tr>${L.map(e=>`<tr><td>${e.seq}</td><td>${fmtDH(e.criado_em||e.carimbo)}</td><td>${E(e.tipo)}${e.dados&&e.dados.sintetico?' <span class="pr-note">(demo)</span>':''}</td><td>${E(((P.st.mun[e.municipio_id]||{}).nome)||'')}</td><td>${E(e.autor_nome)}</td><td class="pr-hash">${E(String(e.hash).slice(0,16))}…</td></tr>`).join('')}</table></div></div>`; }

/* =====================================================================
   AVISOS, DIÁLOGOS E AÇÕES (sem alert/confirm/prompt do navegador)
   ===================================================================== */
function aviso(msg,tipo){ let b=$e('pr-msg'); const body=$e('pr-body'); if(!b&&body){ b=document.createElement('div'); b.id='pr-msg'; body.parentNode.insertBefore(b,body); }
 if(!b){ console.warn('PRUMO:',msg); return; } const cor=tipo==='erro'?'#FEE2E2;color:#991B1B':tipo==='ok'?'#DCFCE7;color:#166534':'#FEF3C7;color:#92400E';
 b.setAttribute('style','position:sticky;top:46px;z-index:6;margin:10px 20px 0;padding:10px 14px;border-radius:10px;font-size:13.5px;display:flex;gap:10px;align-items:flex-start;background:'+cor);
 b.innerHTML='<div style="flex:1;white-space:pre-line">'+E(msg)+'</div><button style="border:0;background:none;font-size:18px;cursor:pointer;line-height:1" aria-label="fechar">×</button>'; b.querySelector('button').onclick=()=>b.remove(); P._ultimoAviso={msg,tipo};
 if(tipo!=='erro'){ clearTimeout(aviso._t); aviso._t=setTimeout(()=>{ if(b.isConnected) b.remove(); },14000); } }
function dialogo(msg,{input=false,ok='Confirmar',valor='',area=false}={}){ if(P._auto) return Promise.resolve(input?(P._autoResp!=null?P._autoResp:valor):true); return new Promise(res=>{ const old=$e('pr-dlg'); if(old) old.remove(); const m=document.createElement('div'); m.className='pr-modal'; m.id='pr-dlg'; m.style.zIndex='6000';
 m.innerHTML='<div style="max-width:520px"><p style="margin:0 0 12px;white-space:pre-line;font-size:14px">'+E(msg)+'</p>'+(input?(area?'<textarea id="pr-dlg-in" rows="3" style="font:inherit;padding:8px;border:1px solid #CBD5E1;border-radius:8px;width:100%;margin-bottom:12px">'+E(valor)+'</textarea>':'<input id="pr-dlg-in" value="'+E(valor)+'" style="font:inherit;padding:8px;border:1px solid #CBD5E1;border-radius:8px;width:100%;margin-bottom:12px">'):'')+'<div style="display:flex;gap:8px;justify-content:flex-end"><button class="pr-btn sec" data-r="0">Cancelar</button><button class="pr-btn amb" data-r="1">'+E(ok)+'</button></div></div>';
 const fim=v=>{ m.remove(); res(v); }; m.querySelector('[data-r="0"]').onclick=()=>fim(input?null:false); m.querySelector('[data-r="1"]').onclick=()=>fim(input?(($e('pr-dlg-in')||{}).value||''):true); document.body.appendChild(m); const i=$e('pr-dlg-in'); if(i) i.focus(); }); }
const confirmar=(msg,ok)=>dialogo(msg,{ok:ok||'Confirmar'});
function modal(html){ fecharModal(); const m=document.createElement('div'); m.className='pr-modal'; m.id='pr-modal'; m.innerHTML='<div>'+html+'</div>'; m.addEventListener('click',e=>{ if(e.target===m) fecharModal(); }); document.body.appendChild(m); return m; }
function fecharModal(){ const m=$e('pr-modal'); if(m) m.remove(); }
const exigeMun=()=>{ const m=munAtual(); if(!m) aviso('Selecione ou indique um município.','erro'); return m; };
async function travaBase(m,acao){ const f=[...faltasBase(m),...unidadesIncompletas(m).map(u=>'dados completos de '+u.nome)]; if(!f.length) return false; await registrar('trava_base',{mun:m.id,acao,faltas:f},{mun:m.id}); aviso('BLOQUEADO pela base documental incompleta ('+acao+'). Falta:\n• '+f.join('\n• '),'erro'); render(); return true; }

/* ---------- Município e base ---------- */
async function criarMun(d){ d=d||{nome:val('pr-n-nome'),cnpj:val('pr-n-cnpj'),uf:val('pr-n-uf').toUpperCase(),ibge:val('pr-n-ibge')}; if(!d.nome){ aviso('Informe o nome do município.','erro'); return null; }
 const dup=munsAtivos().find(x=>norm(x.nome)===norm(d.nome)&&(x.uf||'')===(d.uf||'')); if(dup){ aviso('Esse município já está indicado.','erro'); P.mun=dup.id; render(); return dup; }
 const id=d.id||uid('MUN-'); await registrar('municipio_criado',{id,nome:d.nome,cnpj:d.cnpj||'',uf:d.uf||'',ibge:d.ibge||'',sintetico:!!d.sintetico},{mun:id}); P.mun=id; P.aba='municipio'; render(); return P.st.mun[id]; }
async function salvarDados(){ const m=exigeMun(); if(!m) return; const c={razao:val('pr-d-razao'),cnpj:val('pr-d-cnpj'),endereco:val('pr-d-endereco'),cep:val('pr-d-cep'),autoridade:val('pr-d-autoridade'),cargo_autoridade:val('pr-d-cargo'),ordenadores:val('pr-d-ordenadores'),site:val('pr-d-site'),diario:val('pr-d-diario'),contato:val('pr-d-tel')};
 if(c.cnpj&&!/^\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}$/.test(c.cnpj)){ aviso('CNPJ em formato inválido (use 00.000.000/0000-00).','erro'); return; }
 await registrar('base_dados',{mun:m.id,campos:c},{mun:m.id}); aviso('Dados do cliente salvos.','ok'); render(); }
async function timbrado(input){ const m=exigeMun(); if(!m||!input.files||!input.files[0]) return; try{ const j=await imgParaJPEG(input.files[0]); if(j.img.length>900000){ aviso('Imagem muito grande mesmo depois de reduzida. Envie só o cabeçalho.','erro'); return; } await registrar('base_timbrado',{mun:m.id,...j,origem:val('pr-tb-orig')||('arquivo '+input.files[0].name)},{mun:m.id}); aviso('Timbrado registrado.','ok'); render(); }catch(e){ aviso('Não foi possível ler a imagem: '+e.message,'erro'); } }
async function timbradoSint(){ const m=exigeMun(); if(!m) return; if(!m.sintetico){ aviso('Timbrado sintético só para o município de demonstração.','erro'); return; } const j=timbradoSintetico(m.nome,m.uf||'EX'); await registrar('base_timbrado',{mun:m.id,...j,origem:'timbrado sintético de demonstração'},{mun:m.id}); aviso('Timbrado sintético gerado.','ok'); render(); }
function unidade(id){ const m=exigeMun(); if(!m) return; const u=id?m.base.unidades[id]:{}; modal(`<h3 style="margin-top:0">${id?'Editar':'Nova'} secretaria / órgão</h3><div class="pr-fg">${inp('u-nome','Nome oficial',u.nome)}${inp('u-sigla','Sigla',u.sigla)}${sel('u-tipo','Tipo',u.tipo||'secretaria',['secretaria','órgão','fundo municipal','autarquia','unidade gestora'])}${inp('u-cnpj','CNPJ próprio (fundo/autarquia)',u.cnpj)}${inp('u-end','Endereço',u.endereco)}${inp('u-resp','Responsável',u.responsavel)}${inp('u-cargo','Cargo do responsável',u.cargo)}${inp('u-email','E-mail',u.email)}${inp('u-ato','Ato de nomeação',u.ato)}</div><button class="pr-btn" onclick="PRUMO._salvarUn('${id||''}')">Salvar</button> <button class="pr-btn sec" onclick="PRUMO._fechar()">Cancelar</button>`); }
async function salvarUn(id,campos){ const m=exigeMun(); if(!m) return; campos=campos||{nome:val('u-nome'),sigla:val('u-sigla'),tipo:val('u-tipo'),cnpj:val('u-cnpj'),endereco:val('u-end'),responsavel:val('u-resp'),cargo:val('u-cargo'),email:val('u-email'),ato:val('u-ato')};
 if(!campos.nome){ aviso('Informe o nome oficial.','erro'); return; } if(Object.values(m.base.unidades).some(x=>x.id!==id&&norm(x.nome)===norm(campos.nome))){ aviso('Já existe unidade com esse nome.','erro'); return; }
 await registrar('base_unidade',{mun:m.id,id:id||uid('UN-'),campos},{mun:m.id}); fecharModal(); render(); }
async function norma(){ const m=exigeMun(); if(!m) return; const d={mun:m.id,id:uid('NO-'),tipo:val('pr-no-tipo'),numero:val('pr-no-num'),data:val('pr-no-data'),ementa:val('pr-no-ementa'),link:val('pr-no-link')}; if(!d.numero){ aviso('Informe o número (ou "inexistente").','erro'); return; } await registrar('base_norma',d,{mun:m.id}); render(); }
async function modelo(){ const m=exigeMun(); if(!m) return; const d={mun:m.id,id:uid('MO-'),tipo:val('pr-mo-tipo'),titulo:val('pr-mo-tit'),origem:val('pr-mo-orig'),link:val('pr-mo-link')}; if(!d.titulo){ aviso('Informe o título.','erro'); return; } await registrar('base_modelo',d,{mun:m.id}); render(); }
async function arquivarMun(){ const m=exigeMun(); if(!m) return; if(!await confirmar('Arquivar '+m.nome+'? Os registros continuam na auditoria.')) return; await registrar('municipio_arquivado',{mun:m.id,sintetico:m.sintetico},{mun:m.id}); P.mun=null; render(); }

/* ---------- PCA ---------- */
async function tentarImportar(){ const m=exigeMun(); if(!m) return; if(await travaBase(m,'importação do PCA')) return; render(); }
async function importarItens(m,itens,ano,fonte,plano,extra){ if(await travaBase(m,'importação do PCA')) return false; const L=(itens||[]).map((x,i)=>({numeroItem:x.numeroItem||i+1,categoriaItemPcaNome:x.categoriaItemPcaNome||x.categoria||'',codigoItem:x.codigoItem||x.catmat||'',descricao:x.descricao||x.descricaoItem||'',unidadeFornecimento:x.unidadeFornecimento||x.unidade||'',quantidade:+x.quantidade||0,valorUnitario:+x.valorUnitario||0,valorTotal:+x.valorTotal||((+x.quantidade||0)*(+x.valorUnitario||0)),unidadeRequisitante:x.unidadeRequisitante||x.nomeUnidade||'',dataDesejada:(x.dataDesejada||'').slice(0,10),grupoContratacaoCodigo:x.grupoContratacaoCodigo||'',grupoContratacaoNome:x.grupoContratacaoNome||''})).filter(x=>x.descricao);
 if(!L.length){ aviso('Nenhum item válido no arquivo.','erro'); return false; }
 await registrar('pca_importado',{mun:m.id,ano:+ano,fonte,plano:plano||{},itens:L,...(extra||{})},{mun:m.id}); aviso('PCA '+ano+' importado: '+L.length+' itens.','ok'); P.aba='pca'; render(); return true; }
async function importarArquivo(input){ const m=exigeMun(); if(!m||!input.files||!input.files[0]) return; const txt=await input.files[0].text(); let itens=[], plano={};
 try{ if(/^\s*[\[{]/.test(txt)){ const j=JSON.parse(txt); itens=Array.isArray(j)?j:(j.itens||j.data||j.content||[]); plano=Array.isArray(j)?{}:(j.plano||{}); }
  else { const ls=txt.split(/\r?\n/).filter(Boolean); const sep=ls[0].includes(';')?';':','; const cab=ls[0].split(sep).map(s=>s.trim().replace(/^"|"$/g,'')); itens=ls.slice(1).map(l=>{ const c=l.split(sep).map(s=>s.trim().replace(/^"|"$/g,'')); const o={}; cab.forEach((k,i)=>{ o[k]=c[i]; }); ['quantidade','valorUnitario','valorTotal'].forEach(k=>{ if(o[k]!=null) o[k]=+String(o[k]).replace(/\./g,'').replace(',','.'); }); return o; }); } }
 catch(e){ aviso('Arquivo ilegível: '+e.message,'erro'); return; }
 await importarItens(m,itens,val('pr-pca-ano')||new Date().getFullYear(),(val('pr-pca-fonte')||'PNCP')+' — arquivo '+input.files[0].name,plano); }
async function semPCA(){ const m=exigeMun(); if(!m) return; if(await travaBase(m,'registro de PCA ausente')) return; await registrar('pca_ausente',{mun:m.id,ano:+(val('pr-pca-ano')||new Date().getFullYear()),fonte:val('pr-pca-fonte')||'PNCP',verificado:hojeISO()},{mun:m.id}); render(); }
async function registrarTriagem(){ const m=exigeMun(); if(!m||!m.pca) return; const t=triar(m); await registrar('triagem_registrada',{mun:m.id,resumo:{itens:t.itens.length,total:t.total,nObras:t.nObras,vObras:t.vObras,nDup:t.nDup,nInc:t.nInc,nGrupo:t.nGrupo,porUnidade:t.porUnidade,porCat:t.porCat,porFaixa:t.porFaixa,porTri:t.porTri,fraco:planoFraco(m,t)}},{mun:m.id}); aviso('Triagem registrada.','ok'); render(); }

/* ---------- Documentos ---------- */
function montarDoc(m,k,arg){ const ex=P.ex||exercicios(m)[0]; return ({triagem:()=>docTriagem(m),diagnostico:()=>docDiagnostico(m),dfd:()=>docDFD(m,ex,arg),plano:()=>docPlano(m,ex),abc:()=>docABC(m,ex),calendario:()=>docCalendario(m,ex),matriz:()=>docMatriz(m,ex),presenca:()=>docPresenca(m,m.capac.find(s=>s.id===arg)),medicao:()=>docMedicao(m),pxe:()=>docPxE(m,ex),dossie:()=>docDossie(m,ex)})[k](); }
async function gerarDoc(k,arg,opts){ const m=exigeMun(); if(!m) return; return emitir(m,montarDoc(m,k,arg),opts||{}); }
async function csv(k){ const m=exigeMun(); if(!m) return; const d=montarDoc(m,k); const mot=conferir(m,d); if(mot.length){ await registrar('doc_bloqueado',{mun:m.id,tipo:k+'_csv',titulo:d.titulo+' (planilha)',motivos:mot},{mun:m.id}); aviso('Planilha BLOQUEADA:\n• '+mot.join('\n• '),'erro'); render(); return; } baixar(new Blob(['\ufeff'+d.csv],{type:'text/csv;charset=utf-8'}),nomeArq(d.titulo)+'.csv'); await registrar('doc_emitido',{mun:m.id,tipo:k+'_csv',titulo:d.titulo+' (planilha editável)',hash:await sha256(d.csv),paginas:0,exercicio:d.exercicio||null},{mun:m.id}); render(); }

/* ---------- Ofertas, proposta e radar ---------- */
async function oferta(chave,k,on){ const m=exigeMun(); if(!m) return; const s=sugestoesOferta(m).find(x=>x.chave===chave); if(!s) return; const o=m.ofertas[chave]; let servs=o?(o.servicos||s.servicos.map(x=>x.k)).slice():[]; if(on&&!servs.includes(k)) servs.push(k); if(!on) servs=servs.filter(x=>x!==k);
 if(!servs.length) await registrar('oferta_definida',{mun:m.id,chave,remover:true},{mun:m.id}); else await registrar('oferta_definida',{mun:m.id,chave,servicos:servs,precos:(o&&o.precos)||{},titulo:s.titulo},{mun:m.id}); render(); }
async function ofertaPreco(chave,k,v){ const m=exigeMun(); if(!m) return; const o=m.ofertas[chave]; if(!o) return; const precos={...(o.precos||{}),[k]:Math.max(0,+v||0)}; await registrar('oferta_definida',{mun:m.id,chave,servicos:o.servicos,precos,titulo:o.titulo},{mun:m.id}); render(); }
async function gerarProposta(num,opts){ const m=exigeMun(); if(!m) return; num=num||val('pr-prop-num')||('001/'+new Date().getFullYear()); return emitir(m,docProposta(m,num),opts||{}); }
async function fecharProposta(numero){ const m=exigeMun(); if(!m) return; const props=P.st.docs.filter(d=>d.mun===m.id&&d.tipo==='proposta'); if(!props.length){ aviso('Gere a proposta antes de fechar.','erro'); return; } const ult=props[props.length-1];
 if(!await confirmar('Registrar que a proposta '+ult.ref+' foi aceita pelo município e abrir a execução? (O envio da proposta continua dependendo da aprovação do Lucas.)','Proposta fechada')) return;
 const L=linhasProposta(m); const vPCA=soma(L.filter(l=>l.k==='pca'),l=>l.preco)||soma(L,l=>l.preco);
 await registrar('proposta_fechada',{mun:m.id,numero:numero||ult.ref,total:soma(L,l=>l.preco),linhas:L.map(l=>({servico:l.servico,ref:l.ref,preco:l.preco}))},{mun:m.id});
 const c=contratoModelo(m,vPCA); await registrar('contrato_parametrizado',{mun:m.id,contrato:c,origem:'migracao'},{mun:m.id});
 // lacunas → recursos no mapa (degrau da melhor rota)
 for(const l of Object.values(m.lacunas)){ const best=(l.rotas||[]).slice().sort((a,b)=>degrau(b.degrau).n-degrau(a.degrau).n)[0]; await registrar('recurso_registrado',{mun:m.id,id:uid('RC-'),tipo:'convenio',numero:'Captação — '+l.titulo.split('(')[0].trim(),concedente:best?best.r.split(':')[0]:'a definir',objeto:l.titulo,valor:+l.valor_ref||0,saldo:0,vigencia_fim:'',degrau:best?best.degrau:'intencao',proxima_acao:best?best.acao:'',origem:'lacuna'},{mun:m.id}); }
 // itens do PCA → DFDs do próximo exercício (sem redigitação)
 const exAlvo=c.exercicios[0]; const mapa=mapaUnidades(m);
 if(m.pca&&m.pca.status==='importado') for(const x of m.pca.itens){ const dd=x.dataDesejada?String(Math.max(+x.dataDesejada.slice(0,4),exAlvo-1)+1)+x.dataDesejada.slice(4):''; const ddA=dd&&+dd.slice(0,4)>exAlvo?exAlvo+dd.slice(4):dd;
  await registrar('dfd_lancado',{mun:m.id,id:'DFD-'+x._i+'-'+exAlvo,exercicio:exAlvo,origem:'migracao',pca_item:x._i,unidade_id:mapa[x.unidadeRequisitante]||Object.keys(m.base.unidades)[0],descricao:x.descricao,categoria:catItem(x),catmat:x.codigoItem||'',qtd:+x.quantidade||1,unidade_medida:x.unidadeFornecimento||'un',valor_unit:+x.valorUnitario||((+x.valorTotal||0)/(+x.quantidade||1)),data_desejada:ddA,grupo:x.grupoContratacaoCodigo||'',grupo_nome:x.grupoContratacaoNome||'',justificativa:'Demanda prevista no PCA '+m.pca.ano+' (item '+x.numeroItem+'), mantida para '+exAlvo+'.',prioridade:3,status:'rascunho'},{mun:m.id}); }
 if(m.sintetico) await prepararExecucaoDemo(m.id);
 P.aba='m0'; aviso('Município migrado para a execução: contrato-modelo, '+Object.keys(P.st.mun[m.id].dfds).length+' DFDs e '+Object.keys(P.st.mun[m.id].recursos).length+' recursos carregados sem redigitação.','ok'); render(); }
function mapaUnidades(m){ const o={}; const uns=Object.values(m.base.unidades); ((m.pca&&m.pca.itens)||[]).forEach(x=>{ const n=x.unidadeRequisitante; if(o[n]!=null) return; let best=null,bs=0; uns.forEach(u=>{ const s=Math.max(similar(n,u.nome),norm(n).includes(norm(u.sigla||'#'))?0.9:0,norm(u.nome).includes(norm(n))?0.95:0); if(s>bs){ bs=s; best=u; } }); o[n]=best?best.id:(uns[0]||{}).id; }); return o; }
async function registrarLacuna(k,unidadeId){ const m=exigeMun(); if(!m) return; const L=LACUNAS.find(x=>x.k===k); if(!L) return; if(Object.values(m.lacunas).some(l=>l.k===k)){ aviso('Lacuna já registrada.','erro'); return; }
 const un=unidadeId||val('pr-lac-un-'+k)||Object.keys(m.base.unidades)[0]; await registrar('lacuna_registrada',{mun:m.id,id:uid('LA-'),k,titulo:L.t,descricao:L.desc,unidade_id:un,valor_ref:L.valor_ref,rotas:L.rotas.map(r=>({...r,degrau:'intencao'})),vira_oferta:false},{mun:m.id}); aviso('Lacuna registrada com '+L.rotas.length+' rotas de recurso.','ok'); render(); }
async function lacunaOferta(id,on){ const m=exigeMun(); if(!m) return; await registrar('lacuna_atualizada',{mun:m.id,id,campos:{vira_oferta:!!on}},{mun:m.id}); render(); }
async function lacunaRota(id,i,campo,v){ const m=exigeMun(); if(!m||!m.lacunas[id]) return; const rotas=clone(m.lacunas[id].rotas); rotas[i][campo]=v; await registrar('lacuna_atualizada',{mun:m.id,id,campos:{rotas}},{mun:m.id}); render(); }

/* ---------- M0 ---------- */
async function salvarContrato(cobj){ const m=exigeMun(); if(!m) return; let c=cobj;
 if(!c){ const base=m.contrato||contratoModelo(m); c=clone(base); Object.assign(c,{numero:val('c-numero'),valor:+val('c-valor')||0,vigencia_ini:val('c-ini'),vigencia_fim:val('c-fim'),exercicios:val('c-ex').split(/[,;\s]+/).filter(Boolean).map(Number),modelo_pagamento:val('c-modelo'),norma_local:val('c-norma'),portal:val('c-portal'),processo:val('c-processo'),execucao:val('c-exec'),fiscal:val('c-fiscal'),gestor:val('c-gestor'),meta_capac_h:+val('c-meta')||0,cofre_ref:val('c-cofre'),canais:val('c-canais').split(/[,;\s]+/).filter(x=>CANAIS[x])});
  c.aceite={prov_du:+val('c-prov')||0,def_du:+val('c-def')||0,correcao_du:+val('c-cor')||0}; c.pagamento={...c.pagamento,dias:+val('c-pagd')||0,uteis:val('c-pagu')==='1',regra:val('c-pagr')};
  c.fases=(c.fases||[]).map((f,i)=>({...f,k:val('c-fk-'+i)||f.k,t:val('c-ft-'+i)||f.t,prazo:val('c-fp-'+i),exercicio:val('c-fe-'+i)?+val('c-fe-'+i):null}));
  c.parcelas=(c.parcelas||[]).map((p,i)=>({...p,t:val('c-pt-'+i)||p.t,pct:+val('c-pp-'+i)||0,fases:val('c-pf-'+i).split(/[,;\s]+/).filter(Boolean)}));
  c.pontos_focais=Object.fromEntries(Object.values(m.base.unidades).map(u=>[u.id,val('c-pf-'+u.id)])); }
 if(/senha|password/i.test(c.cofre_ref||'')){ aviso('Registre só a referência ao cofre, nunca a credencial.','erro'); return; }
 if(c.vigencia_ini&&c.vigencia_fim&&c.vigencia_fim<c.vigencia_ini){ aviso('Fim da vigência antes do início.','erro'); return; }
 await registrar('contrato_parametrizado',{mun:m.id,contrato:c},{mun:m.id}); const f=paramFaltando(P.st.mun[m.id]); aviso(f.length?'Salvo. Ainda falta: '+f.join(' · '):'Contrato parametrizado: nenhum parâmetro faltando.',f.length?'':'ok'); render(); }
async function modeloDomEliseu(){ const m=exigeMun(); if(!m) return; const c=contratoModelo(m,(m.contrato&&m.contrato.valor)||37297); if(m.contrato) ['numero','fiscal','gestor','pontos_focais','norma_local','portal','processo','cofre_ref'].forEach(k=>{ if(m.contrato[k]) c[k]=m.contrato[k]; }); await registrar('contrato_parametrizado',{mun:m.id,contrato:c},{mun:m.id}); render(); }

/* ---------- M1 ---------- */
async function salvarDiag(d){ const m=exigeMun(); if(!m) return; d=d||{pca_anterior:val('dg-pca'),pca_anterior_link:val('dg-link'),decreto:val('dg-dec'),decreto_adequado:val('dg-adeq'),achados:val('dg-ach').split('\n').map(s=>s.trim()).filter(Boolean)}; if(!d.pca_anterior){ aviso('Informe a situação do PCA anterior.','erro'); return; } await registrar('diag_registrado',{mun:m.id,diag:d},{mun:m.id}); aviso('Diagnóstico registrado.'+(alertasRecursos(P.st.mun[m.id]).length?' Há alertas de vigência no mapa de recursos.':''),'ok'); render(); }
async function historico(){ const m=exigeMun(); if(!m) return; const d={mun:m.id,id:uid('HI-'),objeto:val('h-obj'),unidade_id:val('h-un'),ano:+val('h-ano'),qtd:+val('h-qtd')||0}; if(!d.objeto){ aviso('Informe o objeto.','erro'); return; } await registrar('historico_registrado',d,{mun:m.id}); render(); }
function recurso(id){ const m=exigeMun(); if(!m) return; const r=id?m.recursos[id]:{}; modal(`<h3 style="margin-top:0">${id?'Editar':'Novo'} recurso / instrumento</h3><div class="pr-fg">${sel('r-tipo','Tipo',r.tipo||'convenio',Object.entries(TIPO_REC))}${inp('r-num','Nº do instrumento',r.numero)}${inp('r-conc','Concedente',r.concedente)}${inp('r-obj','Objeto',r.objeto)}${inp('r-val','Valor',r.valor,'number')}${inp('r-saldo','Saldo',r.saldo,'number')}${inp('r-vig','Fim da vigência',r.vigencia_fim,'date')}${sel('r-deg','Degrau de certeza',r.degrau||'intencao',DEGRAUS.map(d=>[d.k,d.t]))}${inp('r-acao','Próxima ação',r.proxima_acao)}</div><button class="pr-btn" onclick="PRUMO._salvarRec('${id||''}')">Salvar</button> <button class="pr-btn sec" onclick="PRUMO._fechar()">Cancelar</button>`); }
async function salvarRec(id,d){ const m=exigeMun(); if(!m) return; d=d||{tipo:val('r-tipo'),numero:val('r-num'),concedente:val('r-conc'),objeto:val('r-obj'),valor:+val('r-val')||0,saldo:+val('r-saldo')||0,vigencia_fim:val('r-vig'),degrau:val('r-deg'),proxima_acao:val('r-acao')}; if(!d.numero){ aviso('Informe o nº do instrumento.','erro'); return; }
 if(Object.values(m.recursos).some(x=>x.id!==id&&norm(x.numero)===norm(d.numero))){ aviso('Instrumento já cadastrado.','erro'); return; } if(d.saldo>d.valor&&d.valor){ aviso('Saldo maior que o valor do instrumento.','erro'); return; }
 await registrar('recurso_registrado',{mun:m.id,id:id||uid('RC-'),...d},{mun:m.id}); fecharModal(); render(); }

/* ---------- M2 ---------- */
function dfd(id){ const m=exigeMun(); if(!m) return; const d=id?m.dfds[id]:{exercicio:P.ex,categoria:'material',prioridade:3}; const ex=d.exercicio||P.ex; const hist=m.historico.filter(h=>String(h.ano)===String(ex));
 modal(`<h3 style="margin-top:0">${id?'Editar':'Novo'} DFD — PCA ${ex}</h3><p class="pr-note">Campos do PGC/PNCP. ${String(ex)===String(new Date().getFullYear())?'Exercício em curso: informe o já contratado e o sistema coleta só o remanescente.':''}</p><div class="pr-fg">${sel('f-un','Unidade requisitante',d.unidade_id,Object.values(m.base.unidades).map(u=>[u.id,u.nome]))}${inp('f-desc','Descrição do objeto',d.descricao)}${sel('f-cat','Categoria',d.categoria,Object.entries(CAT_T))}${inp('f-catmat','CATMAT/CATSER',d.catmat)}${inp('f-pdm','PDM',d.pdm)}${inp('f-qn','Quantidade necessária',d.qtd_necessaria||d.qtd,'number')}${inp('f-qc','Já contratado no exercício (remanescente)',d.qtd_contratada||0,'number')}${inp('f-um','Unidade de medida',d.unidade_medida||'un')}${inp('f-vu','Valor unitário estimado',d.valor_unit,'number','step="0.01"')}${inp('f-dd','Data desejada',d.data_desejada,'date')}${inp('f-gr','Grupo de contratação (código)',d.grupo)}${inp('f-grn','Grupo de contratação (nome)',d.grupo_nome)}${sel('f-pri','Prioridade indicada',d.prioridade||3,[[1,'1 — alta'],[2,'2'],[3,'3 — média'],[4,'4'],[5,'5 — baixa']])}${sel('f-rec','Recurso previsto (M1)',d.recurso_id||'',[['','— sem instrumento —'],...Object.values(m.recursos).map(r=>[r.id,r.numero+' · '+degrau(r.degrau).t])])}${inp('f-dot','Dotação orçamentária',d.dotacao)}${inp('f-histref','Contratação anterior correspondente',d.historico_ref)}</div>
 ${hist.length?'<div class="pr-al blue">Já contratado em '+ex+': '+hist.map(h=>E(h.objeto)+' ('+fmtN(h.qtd)+', '+E(nomeUn(m,h.unidade_id))+')').join('; ')+'</div>':''}
 <div class="pr-f"><label>Justificativa da necessidade</label><textarea id="f-just" rows="3">${E(d.justificativa||'')}</textarea></div><button class="pr-btn" onclick="PRUMO._salvarDFD('${id||''}')">Salvar DFD</button> <button class="pr-btn sec" onclick="PRUMO._fechar()">Cancelar</button>`); }
async function exigirJustAlteracao(m,ex,descr,just){ const va=versaoAprovada(m,ex); if(!va) return {ok:true};
 if(!String(just||'').trim()){ await registrar('alteracao_bloqueada',{mun:m.id,exercicio:ex,motivo:'Alteração no PCA '+ex+' aprovado (v'+va.v+') sem justificativa: '+descr},{mun:m.id}); aviso('BLOQUEADO: o PCA '+ex+' já foi aprovado (v'+va.v+'). Alteração só com justificativa registrada.','erro'); render(); return {ok:false}; }
 return {ok:true,aprovado:va}; }
async function salvarDFD(id,dados,just){ const m=exigeMun(); if(!m) return; const ex=id?m.dfds[id].exercicio:P.ex;
 const d=dados||{unidade_id:val('f-un'),descricao:val('f-desc'),categoria:val('f-cat'),catmat:val('f-catmat'),pdm:val('f-pdm'),qtd_necessaria:+val('f-qn')||0,qtd_contratada:+val('f-qc')||0,unidade_medida:val('f-um'),valor_unit:+val('f-vu')||0,data_desejada:val('f-dd'),grupo:val('f-gr'),grupo_nome:val('f-grn'),prioridade:+val('f-pri')||3,recurso_id:val('f-rec'),dotacao:val('f-dot'),historico_ref:val('f-histref'),justificativa:val('f-just')};
 if(!d.descricao||!d.unidade_id){ aviso('Descrição e unidade são obrigatórias.','erro'); return; } if(d.qtd_necessaria!=null&&d.qtd==null){ d.qtd=Math.max(0,(d.qtd_necessaria||0)-(d.qtd_contratada||0)); d.remanescente=(d.qtd_contratada||0)>0; }
 if(!(+d.qtd>0)){ aviso('Quantidade a contratar precisa ser maior que zero (necessária menos já contratada).','erro'); return; }
 const va=versaoAprovada(m,ex); if(va){ if(just===undefined&&!P._auto){ fecharModal(); just=await dialogo('O PCA '+ex+' já está aprovado (v'+va.v+'). Esta alteração gera nova versão e exige justificativa registrada:',{input:true,area:true,ok:'Registrar alteração'}); if(just===null) return; } const r=await exigirJustAlteracao(m,ex,d.descricao,just); if(!r.ok) return; }
 if(id) await registrar('dfd_editado',{mun:m.id,id,campos:d,justificativa:just||''},{mun:m.id}); else await registrar('dfd_lancado',{mun:m.id,id:uid('DFD-'),exercicio:+ex,...d,status:'rascunho'},{mun:m.id});
 fecharModal(); if(va){ await fecharConsolidacao({motivo:'Alteração pós-aprovação justificada: '+just,silencioso:true}); const vv=versaoAtual(P.st.mun[m.id],ex); await registrar('plano_estado',{mun:m.id,exercicio:+ex,v:vv.v,estado:'submetido',apontamentos:'Revisão justificada: '+just},{mun:m.id}); aviso('Alteração registrada com justificativa. Nova versão v'+vv.v+' gerada e submetida à autoridade.','ok'); }
 render(); }
async function statusDFD(id,status,motivo){ const m=exigeMun(); if(!m) return; await registrar('dfd_status',{mun:m.id,id,status,motivo:motivo||''},{mun:m.id}); render(); }
async function devolverDFD(id){ const mo=await dialogo('Motivo da devolução:',{input:true,ok:'Devolver'}); if(!mo) return; await statusDFD(id,'devolvido',mo); }
async function validarTodos(){ const m=exigeMun(); if(!m) return; for(const d of dfdsEx(m,P.ex).filter(x=>x.status==='em_revisao'||x.status==='rascunho')) await registrar('dfd_status',{mun:m.id,id:d.id,status:'validado'},{mun:m.id}); render(); }
async function agrupar(a,b){ const m=exigeMun(); if(!m) return; const A=m.dfds[a],B2=m.dfds[b]; const g=A.grupo||B2.grupo||('GC-'+uid().slice(0,5).toUpperCase()); await registrar('dfd_agrupado',{mun:m.id,ids:[a,b],grupo:g,grupo_nome:'Contratação conjunta — '+A.descricao},{mun:m.id}); aviso('Duplicidade resolvida: os dois DFDs formam o grupo de contratação '+g+' (contratação conjunta).','ok'); render(); }

/* ---------- M3 e M4 ---------- */
async function fecharConsolidacao(o={}){ const m=exigeMun(); if(!m) return; const ex=P.ex; const A=avaliarConsolidacao(m,ex);
 for(const b of A.bloq) await registrar('item_bloqueado',{mun:m.id,exercicio:+ex,item:b.d.id,descricao:b.d.descricao,motivos:b.mot,destino:b.destino},{mun:m.id});
 const vs=versoes(m,ex); const v=(vs.length?vs[vs.length-1].v:0)+1; const itens=A.ok.map(d=>d.id); const total=Math.round(soma(A.ok,v$)*100)/100; const hash=await sha256(canon({ex,itens:A.ok.map(d=>[d.id,d.qtd,d.valor_unit,d.data_desejada,d.recurso_id||'',d.dotacao||''])}));
 await registrar('consolidacao_fechada',{mun:m.id,exercicio:+ex,v,itens,captacao:A.capt.map(d=>d.id),fora:A.bloq.map(b=>b.d.id),total,hash,motivo:o.motivo||''},{mun:m.id});
 if(!o.silencioso) aviso('Consolidação fechada: versão v'+v+' com '+itens.length+' itens ('+fmtR(total)+'). '+(A.bloq.length?A.bloq.length+' item(ns) barrado(s) pela trava do PCA, com motivo registrado.':'Nenhum item barrado.'),A.bloq.length?'':'ok'); render(); }
async function estadoPlano(estado,o={}){ const m=exigeMun(); if(!m) return; const ex=P.ex; const vv=versaoAtual(m,ex); if(!vv) return; const aut=o.autoridade||val('ap-aut'); const ap=o.apontamentos!=null?o.apontamentos:val('ap-apont');
 if(estado==='devolvido'&&!ap){ aviso('Registre os apontamentos da devolução.','erro'); return; } if(estado==='aprovado'&&!aut){ aviso('Informe a autoridade competente que aprovou.','erro'); return; }
 await registrar('plano_estado',{mun:m.id,exercicio:+ex,v:vv.v,estado,autoridade:estado==='aprovado'||estado==='devolvido'?aut:'',apontamentos:ap,data:o.data||val('ap-data')||hoje()},{mun:m.id}); render(); }
function alterarAprovado(){ const m=exigeMun(); if(!m) return; const va=versaoAprovada(m,P.ex); const it=itensDaVersao(m,va); modal(`<h3 style="margin-top:0">Alterar item do PCA ${P.ex} aprovado (v${va.v})</h3><div class="pr-fg">${sel('al-it','Item','',it.map(d=>[d.id,d.descricao]))}${inp('al-q','Nova quantidade','','number')}${inp('al-v','Novo valor unitário','','number')}${inp('al-d','Nova data desejada','','date')}</div><div class="pr-f"><label>Justificativa (obrigatória)</label><textarea id="al-j" rows="3"></textarea></div><button class="pr-btn" onclick="PRUMO._salvarAlt()">Registrar alteração</button> <button class="pr-btn sec" onclick="PRUMO._fechar()">Cancelar</button>`); }
async function salvarAlt(id,campos,just){ const m=exigeMun(); if(!m) return; id=id||val('al-it'); const d=m.dfds[id]; campos=campos||{}; if(!Object.keys(campos).length){ if(val('al-q')) campos.qtd=+val('al-q'); if(val('al-v')) campos.valor_unit=+val('al-v'); if(val('al-d')) campos.data_desejada=val('al-d'); }
 just=just!=null?just:val('al-j'); fecharModal(); await salvarDFD(id,{...d,...campos,qtd:campos.qtd!=null?campos.qtd:d.qtd},just); }

/* ---------- M5 ---------- */
async function comprovante(canal,o){ const m=exigeMun(); if(!m) return; const ex=P.ex; const va=versaoAprovada(m,ex); o=o||{}; let link=o.link!=null?o.link:val('pub-l-'+canal); let fh='',fn='';
 const fi=$e('pub-f-'+canal); if(!o.link&&fi&&fi.files&&fi.files[0]){ fh=await sha256(await fi.files[0].arrayBuffer()); fn=fi.files[0].name; }
 if(!link&&!fh){ aviso('Informe o link ou anexe o arquivo do comprovante.','erro'); return; } if(link&&!/^https?:\/\//i.test(link)){ aviso('Link precisa começar com http:// ou https://','erro'); return; }
 await registrar('publicacao_comprovante',{mun:m.id,exercicio:+ex,canal,link,arquivo_hash:fh,arquivo_nome:fn,data:o.data||val('pub-data')||hojeISO(),responsavel:o.responsavel||val('pub-resp')||autor(),versao:va?va.v:null},{mun:m.id}); render(); }
async function gerarDossie(o={}){ const m=exigeMun(); if(!m) return; const ex=P.ex; const f=faltasDossie(m,ex);
 if(f.length){ await registrar('dossie_bloqueado',{mun:m.id,exercicio:+ex,motivos:f},{mun:m.id}); if(!o.silencioso) aviso('DOSSIÊ BLOQUEADO — a fase não libera medição:\n• '+f.join('\n• '),'erro'); render(); return {ok:false,motivos:f}; }
 const r=await emitir(m,docDossie(m,ex),o); if(r.ok) await registrar('dossie_gerado',{mun:m.id,exercicio:+ex,hash:r.hash,versao:versaoAprovada(m,ex).v},{mun:m.id}); render(); return r; }

/* ---------- M6 ---------- */
async function capacitacao(o){ const m=exigeMun(); if(!m) return; const uns=Object.values(m.base.unidades);
 o=o||{data:val('cp-data'),formato:val('cp-fmt'),horas:+val('cp-h')||0,pauta:val('cp-pauta'),material:val('cp-mat'),presenca:val('cp-pres').split('\n').map(l=>l.trim()).filter(Boolean).map(l=>{ const [n,s]=l.split('|').map(x=>(x||'').trim()); const u=uns.find(x=>norm(x.sigla)===norm(s)||norm(x.nome)===norm(s)); return {nome:n,unidade_id:u?u.id:''}; })};
 if(!(o.horas>0)){ aviso('Informe a carga horária.','erro'); return; } if(!o.presenca.length){ aviso('Sessão sem lista de presença não conta para a meta.','erro'); return; } if(o.presenca.some(p=>!p.unidade_id)){ aviso('Há participante com sigla de unidade não reconhecida.','erro'); return; }
 await registrar('capacitacao_sessao',{mun:m.id,id:uid('CP-'),...o},{mun:m.id}); const cs=capacSaldo(P.st.mun[m.id]); aviso('Sessão registrada. Saldo da meta: '+fmtN(cs.saldo,1)+' h de '+cs.meta+' h.','ok'); render(); }

/* ---------- M7 ---------- */
async function produto(fase,evento,data){ const m=exigeMun(); if(!m) return; await registrar('produto_evento',{mun:m.id,fase,evento,data:data||hoje()},{mun:m.id}); render(); }
async function devolverProduto(fase,motivo){ const m=exigeMun(); if(!m) return; motivo=motivo||await dialogo('Motivo da devolução (desconformidade):',{input:true,ok:'Devolver'}); if(!motivo) return; const prazo=addDU(hoje(),+((m.contrato.aceite||{}).correcao_du||5)); await registrar('produto_evento',{mun:m.id,fase,evento:'devolvido',motivo,prazo,data:hoje()},{mun:m.id}); render(); }
async function liberar(pid,o={}){ const m=exigeMun(); if(!m) return; const c=m.contrato; const p=parcelasDo(c).find(x=>x.id===pid); if(!p) return; const f=faltasMedicao(m,p);
 if(f.length){ await registrar('medicao_bloqueada',{mun:m.id,parcela:pid,motivos:f},{mun:m.id}); if(!o.silencioso) aviso('MEDIÇÃO BLOQUEADA — '+p.t+':\n• '+f.join('\n• '),'erro'); render(); return {ok:false,motivos:f}; }
 const baseD=c.modelo_pagamento==='mensal'?((p.mes||hoje().slice(0,7))+'-28'):(p.fases||[]).map(k=>(m.med[k]||{}).definitivo).filter(Boolean).sort().pop()||hoje();
 await registrar('medicao_liberada',{mun:m.id,parcela:pid,pct:p.pct,valor:Math.round((+c.valor||0)*p.pct)/100,data:hoje(),base:baseD,data_limite:dataLimitePag(c,baseD)},{mun:m.id}); if(!o.silencioso) aviso(p.t+' liberada: '+fmtR((+c.valor||0)*p.pct/100)+'. Pagamento até '+fmtD(dataLimitePag(c,baseD))+'.','ok'); render(); return {ok:true}; }
async function pagamento(pid){ const m=exigeMun(); if(!m) return; const nf=await dialogo('Nº da NF-e (deixe em branco se só registrar o pagamento):',{input:true,ok:'Continuar'}); if(nf===null) return; const pago=await confirmar('O pagamento já foi confirmado pelo município?','Sim, pago'); await registrar('pagamento_registrado',{mun:m.id,parcela:pid,nf,pago_em:pago?hoje():null},{mun:m.id}); render(); }

/* ---------- M8 ---------- */
async function execItem(id,o){ const m=exigeMun(); if(!m) return; o=o||{situacao:val('x-s-'+id),processo:val('x-p-'+id),valor_contratado:+val('x-v-'+id)||0}; if(['contratado','executado'].includes(o.situacao)&&!(o.valor_contratado>0)){ aviso('Informe o valor contratado.','erro'); return; } await registrar('execucao_item',{mun:m.id,item:id,...o},{mun:m.id}); render(); }
async function excecao(id,just){ const m=exigeMun(); if(!m) return; just=just||await dialogo('Justificativa da exceção (item que sai do plano ou contratação acima do estimado):',{input:true,area:true,ok:'Registrar'}); if(!just) return; await registrar('excecao_justificada',{mun:m.id,item:id,justificativa:just},{mun:m.id}); render(); }
async function foraPlano(){ const m=exigeMun(); if(!m) return; const d={mun:m.id,id:uid('FP-'),objeto:val('fp-obj'),valor:+val('fp-val')||0,justificativa:val('fp-just'),exercicio:+P.ex}; if(!d.objeto||!d.justificativa){ aviso('Objeto e justificativa são obrigatórios.','erro'); return; } await registrar('fora_do_plano',d,{mun:m.id}); render(); }

/* ---------- Fábrica ---------- */
async function novoPacote(itemId,over){ const m=exigeMun(); if(!m) return; const d=m.dfds[itemId]; if(!d) return; const pk={...pacoteBase(m,d),...(over||{})}; await registrar('pacote_definido',{mun:m.id,...pk},{mun:m.id}); if(!over) pacote(pk.id); else render(); return pk.id; }
function pacote(id){ const m=exigeMun(); if(!m) return; const p=m.pacotes[id]; modal(`<h3 style="margin-top:0">Pacote do processo</h3><div class="pr-fg">${sel('pk-mod','Modalidade',p.modalidade,Object.entries(MODALIDADES))}${sel('pk-srp','Registro de preços (SRP)',p.srp?'1':'0',[['0','Não'],['1','Sim — gera ata']])}${inp('pk-obj','Objeto (igual em todas as peças)',p.objeto)}${inp('pk-pub','Publicação do aviso/edital',p.publicacao,'date')}${inp('pk-pa','Propostas até (data)',p.propostas_ate,'date')}${inp('pk-ph','Propostas até (hora)',p.hora_propostas,'time')}${inp('pk-ab','Abertura da sessão (data)',p.abertura,'date')}${inp('pk-h','Abertura (hora)',p.hora,'time')}${inp('pk-pe','Prazo de execução/entrega (dias)',p.prazo_execucao,'number')}${inp('pk-vg','Vigência do contrato (meses)',p.vigencia_meses,'number')}${inp('pk-loc','Local de entrega/execução',p.local)}${sel('pk-cri','Critério de julgamento',p.criterio,['menor preço','maior desconto'])}${sel('pk-md','Modo de disputa (pregão)',p.modo_disputa,['aberto','aberto e fechado'])}${inp('pk-va','Validade da ata (meses)',p.validade_ata,'number')}${inp('pk-qm','Quantidade mínima a cotar (SRP)',p.qtd_minima,'number')}${inp('pk-ga','Garantia contratual (%)',p.garantia,'number')}${inp('pk-pg','Pagamento (dias após NF atestada)',p.pagamento_dias,'number')}${inp('pk-jp','Justificativa do pregão presencial (se for o caso)',p.just_presencial||'')}</div>
 <h4>Pesquisa de preços (art. 23)</h4>${(p.pesquisa||[]).map((x,i)=>`<div class="pr-fg">${inp('pk-pf-'+i,'Fonte',x.fonte)}${inp('pk-pn-'+i,'Referência',x.fornecedor)}${inp('pk-pv-'+i,'Valor unitário',x.valor,'number','step="0.01"')}</div>`).join('')}${inp('pk-jpq','Justificativa (se menos de 3 preços)',p.just_pesquisa||'')}
 <button class="pr-btn" onclick="PRUMO._salvarPacote('${id}')">Salvar pacote</button> <button class="pr-btn sec" onclick="PRUMO._fechar()">Cancelar</button>`); }
async function salvarPacote(id,o){ const m=exigeMun(); if(!m) return; const p=m.pacotes[id]; o=o||{modalidade:val('pk-mod'),srp:val('pk-srp')==='1',objeto:val('pk-obj'),publicacao:val('pk-pub'),propostas_ate:val('pk-pa'),hora_propostas:val('pk-ph'),abertura:val('pk-ab'),hora:val('pk-h'),prazo_execucao:+val('pk-pe')||0,vigencia_meses:+val('pk-vg')||0,local:val('pk-loc'),criterio:val('pk-cri'),modo_disputa:val('pk-md'),validade_ata:+val('pk-va')||0,qtd_minima:+val('pk-qm')||0,garantia:+val('pk-ga')||0,pagamento_dias:+val('pk-pg')||0,just_presencial:val('pk-jp'),just_pesquisa:val('pk-jpq'),pesquisa:(p.pesquisa||[]).map((x,i)=>({fonte:val('pk-pf-'+i),fornecedor:val('pk-pn-'+i),valor:+val('pk-pv-'+i)||0}))};
 await registrar('pacote_definido',{mun:m.id,id,...o},{mun:m.id}); fecharModal(); render(); }
async function gerarPacote(id,peca,opts){ const m=exigeMun(); if(!m) return; const p=m.pacotes[id]; if(!p) return; return emitir(m,docPacote(m,p,peca||null),opts||{}); }
async function editavel(id){ const m=exigeMun(); if(!m) return; const p=m.pacotes[id]; const doc=docPacote(m,p); const mot=conferir(m,doc); if(mot.length){ await registrar('doc_bloqueado',{mun:m.id,tipo:'pacote_editavel',titulo:doc.titulo+' (editável)',motivos:mot,pacote:id},{mun:m.id}); aviso('Versão editável BLOQUEADA:\n• '+mot.join('\n• '),'erro'); render(); return; }
 const c=cabUnidade(m,doc.unidade_id); const html='<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>'+E(doc.titulo)+'</title><style>body{font-family:Arial,sans-serif;font-size:11pt;max-width:800px;margin:20px auto;line-height:1.4}table{border-collapse:collapse;width:100%;margin:8px 0}td,th{border:1px solid #999;padding:4px;font-size:9.5pt}h2{text-align:center;font-size:13pt}.c{text-align:center}</style></head><body>'+doc.pags.map(pg=>'<div style="page-break-after:always">'+(c.img?'<img src="'+c.img+'" style="width:100%">':'')+'<p class="c"><b>'+E(c.linhas[0].t)+'</b><br><small>'+E(c.linhas[1].t)+'</small></p>'+pg.filter(Boolean).map(x=>x.tab?'<table>'+x.tab.rows.map((r,i)=>'<tr>'+r.map(v=>(x.tab.head&&i===0?'<th>':'<td>')+E(v)+(x.tab.head&&i===0?'</th>':'</td>')).join('')+'</tr>').join('')+'</table>':(x.assin?'<p class="c" style="margin-top:40px">______________________________<br><b>'+E(x.assin[0])+'</b><br>'+E(x.assin[1]||'')+'</p>':(x.pb?'':(x.b?'<p'+(x.al==='c'?' class="c"':'')+'><b>'+E(x.t)+'</b></p>':'<p'+(x.al==='c'?' class="c"':(x.al==='r'?' style="text-align:right"':''))+'>'+E(x.t)+'</p>')))).join('')+'</div>').join('')+'</body></html>';
 baixar(new Blob([html],{type:'text/html;charset=utf-8'}),nomeArq('editavel-'+p.objeto)+'.html'); await registrar('doc_emitido',{mun:m.id,tipo:'pacote_editavel',titulo:doc.titulo+' (editável HTML)',unidade_id:doc.unidade_id,hash:await sha256(html),paginas:doc.pags.length,pacote:id},{mun:m.id}); render(); }

async function verificar(){ const r=await verificarCadeia(); P._verificado=r; const el=$e('pr-verif'); if(el) el.innerHTML=r.falhas.length?'<span class="pr-no">'+r.falhas.length+' falha(s): '+E(r.falhas.slice(0,3).map(f=>'#'+f.seq+' '+f.motivo).join('; '))+'</span>':'<span class="pr-ok">Cadeia íntegra: '+r.ok+' de '+r.total+' registros conferidos.</span>'; return r; }
async function salvarCfg(){ const c={teto_dispensa:+val('cf-teto')||CFG_PADRAO.teto_dispensa,teto_eng:+val('cf-teng')||CFG_PADRAO.teto_eng,valor_hora:+val('cf-vh')||CFG_PADRAO.valor_hora,dup_limiar:Math.min(0.95,Math.max(0.2,+val('cf-dup')||CFG_PADRAO.dup_limiar))}; await registrar('config',{cfg:c}); aviso('Parâmetros da empresa salvos (registro na auditoria).','ok'); render(); }

/* =====================================================================
   DEMONSTRAÇÃO "VALE DO EXEMPLO" (dados fictícios) E ROTEIROS P0–P8, T1–T10, F1–F3, D1
   ===================================================================== */
const VALE='Vale do Exemplo';
// Espelho com a estrutura do PCA da API transacional do PNCP (campos reais; valores e nomes fictícios)
const ESPELHO=[
 ['Medicamentos da atenção básica','Material','lote',1,420000,'Secretaria Municipal de Saúde','2026-03-15','G01','Medicamentos'],
 ['Material de limpeza e higiene','Material','unidade',1200,18.5,'Secretaria Municipal de Saúde','2026-02-10','',''],
 ['Reforma e ampliação da UBS Centro','Obras','serviço',1,480000,'Secretaria Municipal de Saúde','2026-07-01','',''],
 ['Aquisição de ambulância de simples remoção (tipo A)','Material','unidade',1,285000,'Secretaria Municipal de Saúde','2026-05-20','',''],
 ['Equipamentos odontológicos para as UBS','Material','unidade',4,18000,'Secretaria Municipal de Saúde','2026-06-15','',''],
 ['Coleta e destinação de resíduos de serviços de saúde','Serviço','mês',12,3500,'Secretaria Municipal de Saúde','2026-01-20','',''],
 ['Exames laboratoriais (credenciamento)','Serviço','serviço',1,180000,'Secretaria Municipal de Saúde','2026-02-01','G02','Exames'],
 ['Oxigênio medicinal','Material','m³',400,45,'Secretaria Municipal de Saúde','2026-03-01','',''],
 ['Uniformes para agentes comunitários de saúde','Material','unidade',120,95,'Secretaria Municipal de Saúde','2026-04-10','',''],
 ['Sistema de prontuário eletrônico (licença de uso)','Soluções de TIC','mês',12,4200,'Secretaria Municipal de Saúde','2026-02-01','',''],
 ['Gêneros alimentícios para a merenda escolar','Material','lote',1,650000,'Secretaria Municipal de Educação','2026-02-01','G03','Merenda escolar'],
 ['Material de limpeza e higiene para as escolas','Material','unidade',1500,18.5,'Secretaria Municipal de Educação','2026-02-15','',''],
 ['Transporte escolar — locação de veículos com motorista','Serviço','mês',10,52000,'Secretaria Municipal de Educação','2026-02-01','',''],
 ['Construção de quadra poliesportiva coberta na EMEF São José','Obras','serviço',1,890000,'Secretaria Municipal de Educação','2026-08-10','',''],
 ['Kits de material escolar','Material','kit',2200,38,'Secretaria Municipal de Educação','2026-01-15','',''],
 ['Mobiliário escolar (conjunto aluno)','Material','conjunto',600,290,'Secretaria Municipal de Educação','2026-03-01','',''],
 ['Notebooks para professores','Soluções de TIC','unidade',80,3900,'Secretaria Municipal de Educação','2026-04-01','',''],
 ['Reforma da Escola Municipal Rui Barbosa','Obras','serviço',1,260000,'Secretaria Municipal de Educação','2026-09-01','',''],
 ['Formação continuada de professores','Serviço','serviço',1,45000,'Secretaria Municipal de Educação','2026-03-10','',''],
 ['Uniformes escolares','Material','unidade',2200,75,'Secretaria Municipal de Educação','2027-01-20','',''],
 ['Pavimentação em paralelepípedo no Bairro Novo Horizonte','Obras','serviço',1,1250000,'Secretaria Municipal de Obras e Infraestrutura','2026-06-01','G04','Pavimentação'],
 ['Combustível (gasolina comum) para a frota municipal','Material','litro',30000,6.2,'Secretaria Municipal de Obras e Infraestrutura','2026-01-10','',''],
 ['Recapeamento asfáltico da Avenida Central','Obras','serviço',1,640000,'Secretaria Municipal de Obras e Infraestrutura','2026-09-15','G04','Pavimentação'],
 ['Drenagem superficial da Rua do Comércio','Obras','serviço',1,210000,'Secretaria Municipal de Obras e Infraestrutura','2026-10-01','',''],
 ['Manutenção da iluminação pública','Serviço','mês',12,15000,'Secretaria Municipal de Obras e Infraestrutura','2026-01-05','',''],
 ['Locação de retroescavadeira com operador','Serviço','mês',12,14000,'Secretaria Municipal de Obras e Infraestrutura','2026-02-01','',''],
 ['Material elétrico para iluminação pública','Material','lote',1,95000,'Secretaria Municipal de Obras e Infraestrutura','2026-03-20','','',98000],
 ['Material de construção para manutenção de prédios','Material','lote',1,120000,'Secretaria Municipal de Obras e Infraestrutura','2026-04-01','',''],
 ['Projeto executivo da ponte do Riacho Fundo','Serviços de Engenharia','serviço',1,85000,'Secretaria Municipal de Obras e Infraestrutura','2026-05-01','',''],
 ['Sinalização viária horizontal e vertical','Serviço','serviço',1,76000,'Secretaria Municipal de Obras e Infraestrutura','','',''],
 ['Combustível (gasolina comum) para veículos administrativos','Material','litro',12000,6.2,'Secretaria Municipal de Administração e Finanças','2026-01-10','',''],
 ['Material de expediente','Material','lote',1,48000,'Secretaria Municipal de Administração e Finanças','2026-02-20','',''],
 ['Locação de impressoras multifuncionais (outsourcing)','Serviço','mês',12,3800,'Secretaria Municipal de Administração e Finanças','2026-03-01','',''],
 ['Limpeza predial terceirizada','Serviço','mês',12,28000,'Secretaria Municipal de Administração e Finanças','2026-02-01','G05','Serviços contínuos'],
 ['Licenciamento de sistema integrado de gestão pública','Soluções de TIC','mês',12,9500,'Secretaria Municipal de Administração e Finanças','2026-01-02','',''],
 ['Assessoria contábil','Serviço','mês',12,6000,'Secretaria Municipal de Administração e Finanças','2026-01-15','',''],
 ['Seguro da frota municipal','Serviço','serviço',1,38000,'Secretaria Municipal de Administração e Finanças','2026-05-01','',''],
 ['Gêneros de copa e cozinha (café, açúcar, água mineral)','Material','lote',1,36000,'Secretaria Municipal de Administração e Finanças','2026-02-01','',''],
 ['Link de internet dedicado','Soluções de TIC','mês',12,4200,'Secretaria Municipal de Administração e Finanças','2026-01-02','',''],
 ['Manutenção preventiva e corretiva da frota','Serviço','mês',12,22000,'Secretaria Municipal de Administração e Finanças','2026-03-01','G06','Frota']
].map((x,i)=>({numeroItem:i+1,descricao:x[0],categoriaItemPcaNome:x[1],unidadeFornecimento:x[2],quantidade:x[3],valorUnitario:x[4],valorTotal:x[9]||Math.round(x[3]*x[4]*100)/100,unidadeRequisitante:x[5],dataDesejada:x[6],grupoContratacaoCodigo:x[7],grupoContratacaoNome:x[8],codigoItem:''}));
const S={sintetico:true};
const vale=()=>munsAtivos().find(m=>m.sintetico&&m.nome===VALE);
async function carregarDemo(){ let m=vale(); if(m){ P.mun=m.id; P.aba='municipio'; render(); aviso('O Vale do Exemplo já está carregado.','ok'); return m; }
 const id=uid('MUN-'); await registrar('municipio_criado',{id,nome:VALE,cnpj:'99.999.999/0001-91',uf:'EX',ibge:'9999999',...S},{mun:id});
 await registrar('base_dados',{mun:id,campos:{razao:'Prefeitura Municipal de Vale do Exemplo (fictícia)',cnpj:'99.999.999/0001-91',endereco:'Praça da Matriz, 100, Centro, Vale do Exemplo/EX',cep:'99999-000',autoridade:'Maria Fictícia da Silva',cargo_autoridade:'Prefeita Municipal',ordenadores:'Secretários(as) municipais, por pasta',site:'(fictício)',diario:'(fictício)',contato:'(fictício)'},...S},{mun:id});
 const U=[['UN-SMS',{nome:'Secretaria Municipal de Saúde',sigla:'SMS',tipo:'fundo municipal',cnpj:'99.111.111/0001-11',endereco:'Rua da Saúde, 10, Centro',responsavel:'Ana Fictícia Souza',cargo:'Secretária Municipal de Saúde'}],
  ['UN-SME',{nome:'Secretaria Municipal de Educação',sigla:'SME',tipo:'fundo municipal',cnpj:'99.222.222/0001-22',endereco:'Av. do Saber, 200, Centro',responsavel:'Bruno Fictício Lima',cargo:'Secretário Municipal de Educação'}],
  ['UN-SEMOBI',{nome:'Secretaria Municipal de Obras e Infraestrutura',sigla:'SEMOBI',tipo:'secretaria',cnpj:'',endereco:'Rua das Obras, 300, Distrito Industrial',responsavel:'',cargo:''}],
  ['UN-SEMAF',{nome:'Secretaria Municipal de Administração e Finanças',sigla:'SEMAF',tipo:'secretaria',cnpj:'',endereco:'Praça da Matriz, 100, Centro',responsavel:'Carla Fictícia Rocha',cargo:'Secretária Municipal de Administração e Finanças'}]];
 for(const [uidU,c] of U) await registrar('base_unidade',{mun:id,id:uidU+'-'+id.slice(4),campos:c,...S},{mun:id});
 await registrar('base_norma',{mun:id,id:uid('NO-'),tipo:'Decreto de regulamentação da Lei 14.133',numero:'Decreto nº 001/2023 (fictício)',data:'2023-02-01',ementa:'Regulamenta a Lei 14.133/2021 no âmbito municipal',link:'',...S},{mun:id});
 await registrar('base_norma',{mun:id,id:uid('NO-'),tipo:'Decreto/portaria do PCA',numero:'inexistente',data:'',ementa:'O município não tem norma própria do PCA',link:'',...S},{mun:id});
 await registrar('base_modelo',{mun:id,id:uid('MO-'),tipo:'Aviso de dispensa',titulo:'Aviso de dispensa eletrônica 004/2026 (fictício)',origem:'portal oficial (fictício)',link:'',...S},{mun:id});
 P.mun=id; P.aba='municipio'; render(); aviso('Vale do Exemplo carregado (dados fictícios). A base documental está de propósito incompleta: sem timbrado e sem o responsável da Secretaria de Obras. Siga o roteiro na aba "Testes e parâmetros" (P0 primeiro).','ok'); return P.st.mun[id]; }
async function importarEspelho(){ const m=exigeMun(); if(!m) return; if(!m.sintetico){ aviso('O espelho sintético é só para o município de demonstração.','erro'); return; } return importarItens(m,ESPELHO,2026,'Espelho sintético na estrutura do PNCP (plano consolidado + itens)',{totalPlanejado:soma(ESPELHO,x=>x.valorTotal),ano:2026}); }
async function prepararExecucaoDemo(id){ const m=P.st.mun[id]; const ex=m.contrato.exercicios[0], ex0=m.contrato.exercicios[1]; const k=id.slice(4);
 const R=[['RC-LOA-'+k,{tipo:'dotacao',numero:'LOA '+ex+' — dotação própria',concedente:'Tesouro municipal',objeto:'Despesas previstas na proposta orçamentária',valor:0,saldo:0,vigencia_fim:ex+'-12-31',degrau:'instrumento_celebrado',proxima_acao:'Confirmar dotações na LOA aprovada'}],
  ['RC-CONV-'+k,{tipo:'convenio',numero:'Convênio 912.345/2025 (fictício)',concedente:'Ministério da Saúde (fictício)',objeto:'Equipamentos para a atenção básica',valor:300000,saldo:300000,vigencia_fim:ex+'-03-31',degrau:'instrumento_celebrado',proxima_acao:'Pedir prorrogação de ofício antes de 31/03 ou antecipar a compra'}],
  ['RC-EMD-'+k,{tipo:'emenda',numero:'Emenda '+ex+'.0042 (fictícia)',concedente:'Bancada federal (fictícia)',objeto:'Aquisição de ambulância',valor:300000,saldo:300000,vigencia_fim:ex+'-12-31',degrau:'proposta_habilitada',proxima_acao:'Acompanhar empenho no Transferegov'}],
  ['RC-REP-'+k,{tipo:'contrato_repasse',numero:'Contrato de repasse 1.088.888/2026 (fictício)',concedente:'Ministério das Cidades (fictício)',objeto:'Pavimentação urbana',valor:1300000,saldo:1300000,vigencia_fim:(ex+1)+'-06-30',degrau:'instrumento_celebrado',proxima_acao:'Aprovar projeto na mandatária'}]];
 for(const [rid,r] of R) await registrar('recurso_registrado',{mun:id,id:rid,...r,...S},{mun:id});
 const dot={'Secretaria Municipal de Saúde':'10.301.0005 — Fundo Municipal de Saúde','Secretaria Municipal de Educação':'12.361.0003 — Fundo Municipal de Educação','Secretaria Municipal de Obras e Infraestrutura':'15.451.0012 — Infraestrutura urbana','Secretaria Municipal de Administração e Finanças':'04.122.0001 — Administração geral'};
 for(const d of dfdsEx(P.st.mun[id],ex)){ const n=norm(d.descricao); const un=nomeUn(P.st.mun[id],d.unidade_id); const c={};
  if(/odontol/.test(n)) Object.assign(c,{recurso_id:'RC-CONV-'+k,dotacao:''}); else if(/ambulancia/.test(n)) Object.assign(c,{recurso_id:'RC-EMD-'+k,dotacao:''}); else if(/pavimenta/.test(n)) Object.assign(c,{recurso_id:'RC-REP-'+k,dotacao:''}); else if(/retroescav/.test(n)) Object.assign(c,{recurso_id:'',dotacao:''}); else Object.assign(c,{recurso_id:'RC-LOA-'+k,dotacao:dot[un]||'04.122.0001'});
  if(!d.data_desejada) c.data_desejada=ex+'-04-01';
  if(/combustivel/.test(n)) c.justificativa='Abastecimento da frota da unidade ao longo do exercício.';
  await registrar('dfd_editado',{mun:id,id:d.id,campos:c,...S},{mun:id}); await registrar('dfd_status',{mun:id,id:d.id,status:'validado',...S},{mun:id}); }
 // exercício em curso: regra do remanescente (já contratado carregado, coleta só o que falta)
 const H=[['Material de limpeza e higiene','UN-SMS',1200,800,18.5],['Kits de material escolar','UN-SME',2200,1500,38],['Material de expediente','UN-SEMAF',10,6,4800]];
 for(const [o,u,nec,cont,vu] of H){ await registrar('historico_registrado',{mun:id,id:uid('HI-'),objeto:o,unidade_id:u+'-'+k,ano:ex0,qtd:cont,...S},{mun:id});
  await registrar('dfd_lancado',{mun:id,id:uid('DFD-'),exercicio:ex0,origem:'remanescente',unidade_id:u+'-'+k,descricao:o+' (remanescente '+ex0+')',categoria:'material',qtd_necessaria:nec,qtd_contratada:cont,qtd:nec-cont,remanescente:true,unidade_medida:'un',valor_unit:vu,data_desejada:ex0+'-12-15',recurso_id:'RC-LOA-'+k,dotacao:'LOA '+ex0,justificativa:'Saldo remanescente da demanda do exercício em curso.',prioridade:2,status:'validado',...S},{mun:id}); } }

/* ---------- Roteiro com verificação automática ---------- */
const meus=(tipo,f)=>P.ev.filter(e=>e.tipo===tipo&&!(e.dados&&e.dados.sintetico)&&(!f||f(e.dados||{},e)));
const tem=(tipo,f)=>meus(tipo,f).length>0;
function noVale(fn){ return async()=>{ let m=vale(); if(!m) m=await carregarDemo(); P.mun=m.id; if(m.contrato) P.ex=m.contrato.exercicios[0]; await fn(()=>P.st.mun[m.id]); }; }
function testes(){ const m=vale(); const ex=m&&m.contrato?m.contrato.exercicios[0]:null; const doc=(t,f)=>P.st.docs.some(d=>d.tipo===t&&(!m||d.mun===m.id)&&(!f||f(d)));
 const pkMod=(d,rx)=>{ const p=m&&m.pacotes[d.pacote]; return p&&rx.test(p.modalidade); };
 return [
 {id:'P0',g:'Frente PRUMO',t:'Base documental obrigatória: trava dispara com base incompleta; depois timbrado + secretarias com dados próprios',como:'Aba 2: tentar importar com a base incompleta (bloqueia). Aba 1: gerar/enviar timbrado e completar o responsável da Secretaria de Obras.',ok:tem('trava_base')&&!!m&&baseCompleta(m)&&Object.values(m.base.unidades).filter(u=>u.cnpj).length>=2,
  fazer:noVale(async g=>{ if(!tem('trava_base')) await tentarImportar(); if(!g().base.timbrado) await timbradoSint(); const u=Object.values(g().base.unidades).find(x=>!x.responsavel); if(u) await salvarUn(u.id,{...u,responsavel:'Diego Fictício Alves',cargo:'Secretário Municipal de Obras e Infraestrutura'}); })},
 {id:'P1',g:'Frente PRUMO',t:'Indicar o município e importar o PCA (espelho do PNCP)',como:'Aba 2 → "Importar espelho sintético".',ok:tem('pca_importado'),fazer:noVale(async()=>{ await importarEspelho(); })},
 {id:'P2',g:'Frente PRUMO',t:'Município sem PCA publicado aparece no estado E0',como:'Indicar outro município e "Registrar: município sem PCA publicado".',ok:tem('pca_ausente'),
  fazer:async()=>{ const volta=(vale()||{}).id; let s=munsAtivos().find(x=>x.sintetico&&x.nome==='Serra do Exemplo'); if(!s){ const id=uid('MUN-'); await registrar('municipio_criado',{id,nome:'Serra do Exemplo',cnpj:'99.888.888/0001-81',uf:'EX',...S},{mun:id}); await registrar('base_dados',{mun:id,campos:{razao:'Prefeitura Municipal de Serra do Exemplo (fictícia)',cnpj:'99.888.888/0001-81',endereco:'Rua Principal, 1',autoridade:'Prefeito Fictício',cargo_autoridade:'Prefeito Municipal'},...S},{mun:id}); await registrar('base_unidade',{mun:id,id:'UN-ADM-'+id.slice(4),campos:{nome:'Secretaria de Administração',sigla:'SA',endereco:'Rua Principal, 1',responsavel:'Secretário Fictício',cargo:'Secretário'},...S},{mun:id}); const j=timbradoSintetico('Serra do Exemplo','EX'); await registrar('base_timbrado',{mun:id,...j,origem:'timbrado sintético',...S},{mun:id}); s=P.st.mun[id]; }
   P.mun=s.id; await registrar('pca_ausente',{mun:s.id,ano:2026,fonte:'PNCP — consulta ao plano consolidado (simulada na demonstração)',verificado:hojeISO()},{mun:s.id}); if(volta) P.mun=volta; render(); }},
 {id:'P3',g:'Frente PRUMO',t:'Triagem: secretaria, categoria, faixa, período, maturidade; obras destacadas; duplicidades e inconsistências',como:'Aba 2 → "Registrar triagem".',ok:tem('triagem_registrada',d=>d.resumo&&d.resumo.nObras>0&&d.resumo.nDup>0&&d.resumo.nInc>0),fazer:noVale(async()=>{ await registrarTriagem(); })},
 {id:'P4',g:'Frente PRUMO',t:'Mapa de ofertas: projeto de obra, documentos de licitação e PCA selecionados',como:'Aba 3 → marcar serviços.',ok:!!m&&Object.keys(m.ofertas).some(k=>k.startsWith('item:'))&&Object.keys(m.ofertas).some(k=>k==='pca'||k.startsWith('grupo:')),
  fazer:noVale(async g=>{ const S2=sugestoesOferta(g()); const pc=S2.find(s=>s.chave==='pca'); if(pc&&!g().ofertas.pca) await oferta('pca','pca',true); const ob=S2.find(s=>s.tipo==='item'&&/ubs/i.test(s.titulo))||S2.find(s=>s.tipo==='item'); if(ob&&!g().ofertas[ob.chave]) for(const sv of ob.servicos) await oferta(ob.chave,sv.k,true); const gr=S2.find(s=>s.tipo==='grupo'&&/merenda/i.test(s.titulo))||S2.find(s=>s.tipo==='grupo'); if(gr&&!g().ofertas[gr.chave]) await oferta(gr.chave,'docs_lic',true); })},
 {id:'P5',g:'Frente PRUMO',t:'Proposta comercial gerada a partir das ofertas (PDF, conferida)',como:'Aba 3 → "Gerar proposta comercial".',ok:tem('doc_emitido',d=>d.tipo==='proposta'),fazer:noVale(async()=>{ await gerarProposta('001/2026-PRUMO'); })},
 {id:'P6',g:'Frente PRUMO',t:'Trava da proposta: objeto acima do teto da dispensa é bloqueado',como:'Aba 3 → subir o preço do PCA acima de R$ 65.492,11 e gerar.',ok:tem('doc_bloqueado',d=>d.tipo==='proposta'&&(d.motivos||[]).some(x=>/teto/.test(x))),
  fazer:noVale(async g=>{ const o=g().ofertas.pca; if(!o){ aviso('Faça o P4 antes.','erro'); return; } const antes=(o.precos||{}).pca; await ofertaPreco('pca','pca',70000); await gerarProposta('TESTE-TETO'); const s=sugestoesOferta(g()).find(x=>x.chave==='pca'); await ofertaPreco('pca','pca',antes!=null?antes:s.servicos[0].preco); })},
 {id:'P7',g:'Frente PRUMO',t:'Lacuna Defesa Civil registrada com rotas de recurso, degrau e próxima ação',como:'Aba 4 → "Registrar lacuna" em Defesa Civil.',ok:!!m&&Object.values(m.lacunas).some(l=>l.k==='defesa_civil'&&(l.rotas||[]).length>=3&&(l.rotas||[]).every(r=>r.acao))&&tem('lacuna_registrada',d=>d.k==='defesa_civil'),
  fazer:noVale(async g=>{ if(!Object.values(g().lacunas).some(l=>l.k==='defesa_civil')){ const un=Object.values(g().base.unidades).find(u=>/administra/i.test(u.nome)); await registrarLacuna('defesa_civil',un&&un.id); } const l=Object.values(g().lacunas).find(x=>x.k==='defesa_civil'); await lacunaRota(l.id,0,'degrau','programa_aberto'); })},
 {id:'P8',g:'Frente PRUMO',t:'Lacuna vira oferta; proposta fechada; município migra para a execução sem redigitação',como:'Aba 4 → "vira oferta"; aba 3 → nova proposta → "Proposta fechada".',ok:tem('proposta_fechada')&&!!m&&m.status==='execucao'&&Object.values(m.dfds).some(d=>d.origem==='migracao'),
  fazer:noVale(async g=>{ const l=Object.values(g().lacunas).find(x=>x.k==='defesa_civil'); if(l&&!l.vira_oferta) await lacunaOferta(l.id,true); const lc=sugestoesOferta(g()).find(s=>s.tipo==='lacuna'); if(lc&&!g().ofertas[lc.chave]) for(const sv of lc.servicos) await oferta(lc.chave,sv.k,true); const r=await gerarProposta('002/2026-PRUMO'); if(r&&r.ok&&g().status!=='execucao') await fecharProposta('002/2026-PRUMO'); })},
 {id:'T1',g:'Execução',t:'Cadastro e parametrização: contrato, fases, prazos, pontos focais, meta de 8 h — sem parâmetro faltando',como:'M0 → preencher nº, fiscal, gestor, norma local e pontos focais → salvar.',ok:!!m&&m.status==='execucao'&&tem('contrato_parametrizado',d=>!d.origem)&&!paramFaltando(m).length,
  fazer:noVale(async g=>{ const c=clone(g().contrato); Object.assign(c,{numero:'CT-DEMO-001/2026',fiscal:'Servidor Fictício A (fiscal)',gestor:'Servidor Fictício B (gestor)',norma_local:'inexistente (a propor no diagnóstico)',portal:'Portal fictício de compras',processo:'PA 0001/2026 (fictício)',cofre_ref:'cofre: credencial PNCP do município (referência)',meta_capac_h:8}); c.pontos_focais=Object.fromEntries(Object.values(g().base.unidades).map(u=>[u.id,'Ponto focal fictício — '+(u.sigla||u.nome)])); await salvarContrato(c); })},
 {id:'T2',g:'Execução',t:'Diagnóstico: PCA anterior inexistente; convênio vencendo antes da data desejada gera alerta',como:'M1 → PCA anterior "Inexistente" → registrar; ver o alerta do convênio.',ok:tem('diag_registrado',d=>d.diag&&d.diag.pca_anterior==='inexistente')&&!!m&&alertasRecursos(m).some(a=>a.d),
  fazer:noVale(async()=>{ await salvarDiag({pca_anterior:'inexistente',pca_anterior_link:'',decreto:'inexistente',decreto_adequado:'inexistente',achados:['Não há PCA do exercício anterior.','Não há decreto municipal do PCA: propor minuta.','Convênio da saúde vence antes da compra dos equipamentos odontológicos.']}); })},
 {id:'T3',g:'Execução',t:'Coleta: duplicidade entre duas secretarias apontada e agrupada em grupo de contratação único',como:'M2 → painel de duplicidades → "Agrupar".',ok:tem('dfd_agrupado'),fazer:noVale(async g=>{ for(const p of duplicidades(g(),P.ex)) await agrupar(p.a.id,p.b.id); })},
 {id:'T4',g:'Execução',t:'TRAVA: item sem recurso/dotação bloqueado na consolidação, com motivo registrado',como:'M3 → "Fechar consolidação".',ok:tem('item_bloqueado',d=>(d.motivos||[]).some(x=>/sem fonte de recurso/.test(x))),fazer:noVale(async()=>{ await fecharConsolidacao(); })},
 {id:'T5',g:'Execução',t:'Consolidação: curva ABC e calendário gerados; soma por fonte confere com os saldos',como:'M3 → Curva ABC (PDF) e Calendário (PDF).',ok:!!m&&!!ex&&!!versaoAtual(m,ex)&&doc('abc')&&doc('calendario')&&Object.entries(m.recursos).every(([id,r])=>{ const vv=versaoAtual(m,ex); const t=soma(itensDaVersao(m,vv).filter(d=>d.recurso_id===id),v$); return r.tipo==='dotacao'||!(+r.saldo)||t<=+r.saldo; }),
  fazer:noVale(async g=>{ if(!versaoAtual(g(),P.ex)) await fecharConsolidacao(); await gerarDoc('abc'); await gerarDoc('calendario'); })},
 {id:'T6',g:'Execução',t:'Matriz item × recurso: item de emenda em "proposta habilitada" vai para a fila de captação',como:'M3 → Matriz (PDF).',ok:!!m&&!!ex&&!!versaoAtual(m,ex)&&(versaoAtual(m,ex).captacao||[]).some(id=>m.dfds[id]&&/ambul/i.test(m.dfds[id].descricao))&&doc('matriz'),fazer:noVale(async()=>{ await gerarDoc('matriz'); })},
 {id:'T7',g:'Execução',t:'TRAVA: aprovação com duas versões (devolvida e aprovada) e alteração pós-aprovação sem justificativa bloqueada',como:'M4 → submeter, devolver, corrigir (M2/M3), submeter, aprovar; depois alterar sem justificativa.',ok:!!m&&!!ex&&versoes(m,ex).length>=2&&versoes(m,ex).some(v=>v.hist.some(h=>h.estado==='devolvido'))&&!!versaoAprovada(m,ex)&&tem('alteracao_bloqueada'),
  fazer:noVale(async g=>{ const ex2=P.ex; let vv=versaoAtual(g(),ex2); if(!vv){ await fecharConsolidacao(); vv=versaoAtual(g(),ex2); }
   if(!versoes(g(),ex2).some(v=>v.hist.some(h=>h.estado==='devolvido'))){ if(vv.estado==='em_consolidacao') await estadoPlano('submetido',{autoridade:'',apontamentos:''}); await estadoPlano('devolvido',{autoridade:g().base.dados.autoridade,apontamentos:'Rever a quantidade de combustível da frota administrativa'}); const cb=dfdsEx(g(),ex2).find(d=>/combustivel/i.test(d.descricao)&&/administrativ/i.test(d.descricao)); if(cb) await salvarDFD(cb.id,{...cb,qtd:10000},''); await fecharConsolidacao({motivo:'Correção após devolução da autoridade'}); }
   vv=versaoAtual(g(),ex2); if(vv.estado==='em_consolidacao') await estadoPlano('submetido',{autoridade:'',apontamentos:''}); if(!versaoAprovada(g(),ex2)) await estadoPlano('aprovado',{autoridade:g().base.dados.autoridade+' (Prefeita, fictícia)',apontamentos:'Aprovado pelo despacho nº 01 (fictício)'});
   const it=itensDaVersao(g(),versaoAprovada(g(),ex2))[0]; P._autoResp=''; await salvarAlt(it.id,{qtd:(+it.qtd||1)+1},''); P._autoResp=null; })},
 {id:'T8',g:'Execução',t:'TRAVA: sem o comprovante do sítio oficial o dossiê não fecha e a fase não libera medição; depois o dossiê sai',como:'M5 → anexar só o PNCP → gerar dossiê (bloqueia); M7 → liberar (bloqueia); anexar o sítio → gerar dossiê.',ok:tem('dossie_bloqueado')&&tem('medicao_bloqueada')&&tem('dossie_gerado'),
  fazer:noVale(async g=>{ const ex2=P.ex; if(!(g().pub[ex2]||{}).pncp) await comprovante('pncp',{link:'https://pncp.gov.br/app/pca/99999999000191/'+ex2+' (demonstração)'.split(' ')[0],data:hojeISO(),responsavel:'Consultoria (demonstração)'}); if(!tem('dossie_bloqueado')) await gerarDossie({silencioso:false}); if(!tem('medicao_bloqueada')) await liberar('P1'); await comprovante('sitio',{link:'https://vale-do-exemplo.example/pca-'+ex2,data:hojeISO(),responsavel:'Comunicação (demonstração)'}); await gerarDossie(); })},
 {id:'T9',g:'Execução',t:'Capacitação on-line ao vivo de 4 h com lista de presença: saldo de 4 h contra a meta de 8 h',como:'M6 → registrar sessão de 4 h com participantes.',ok:!!m&&m.capac.some(s=>+s.horas===4&&(s.presenca||[]).length)&&capacSaldo(m).meta===8,
  fazer:noVale(async g=>{ const u=Object.values(g().base.unidades); await capacitacao({data:hoje(),formato:'on-line ao vivo',horas:4,pauta:'Metodologia do PCA, DFD e PGC',material:'Apostila PRUMO (demonstração)',presenca:[{nome:'Participante Fictício 1',unidade_id:u[0].id},{nome:'Participante Fictício 2',unidade_id:u[1].id},{nome:'Participante Fictício 3',unidade_id:u[3].id}]}); })},
 {id:'T10',g:'Execução',t:'Medição e plano vivo: aceite da Fase 2 libera 50% com data-limite; planejado × executado com exceção justificada',como:'M7 → entrega, provisório, definitivo da F2 → liberar; M8 → contratado e cancelado com justificativa → relatório.',ok:!!m&&!!(m.med._parc_P1&&m.med._parc_P1.data_limite)&&Object.values(m.exec).some(x=>x.situacao==='contratado'&&+x.valor_contratado>0)&&Object.values(m.excecoes).length>0&&doc('pxe'),
  fazer:noVale(async g=>{ const e=estadoFase(g(),'F2'); if(e==='pendente'||e==='devolvido') await produto('F2','entregue'); if(estadoFase(g(),'F2')==='entregue') await produto('F2','provisorio'); if(estadoFase(g(),'F2')==='provisorio') await produto('F2','definitivo'); if(!g().med._parc_P1) await liberar('P1');
   const L=planejadoExecutado(g(),P.ex); const a=L.find(x=>/merenda/i.test(x.d.descricao))||L[0]; const b=L.find(x=>/seguro/i.test(x.d.descricao))||L[1]; await execItem(a.d.id,{situacao:'contratado',processo:'PE 001/'+P.ex+' (fictício)',valor_contratado:Math.round(a.est*0.94)}); await execItem(b.d.id,{situacao:'cancelado',processo:'',valor_contratado:0}); await excecao(b.d.id,'Seguro absorvido por contrato estadual de frota (exceção fictícia de demonstração)'); await gerarDoc('pxe'); })},
 {id:'F1',g:'Fábrica',t:'Pacote de DISPENSA gerado a partir do item aprovado (DFD, ETP, TR, pesquisa, aviso, minuta e declarações)',como:'Fábrica → "Montar pacote" num item até o teto → gerar.',ok:tem('doc_emitido',d=>d.tipo==='pacote'&&pkMod(d,/^dispensa/)),
  fazer:noVale(async g=>{ const va=versaoAprovada(g(),P.ex); const it=itensDaVersao(g(),va).find(d=>d.categoria!=='obra'&&v$(d)<=P.st.cfg.teto_dispensa&&d.recurso_id); const id=await novoPacote(it.id,{modalidade:'dispensa'}); await gerarPacote(id); })},
 {id:'F2',g:'Fábrica',t:'Pacote de PREGÃO eletrônico com registro de preços (inclui a ata SRP)',como:'Fábrica → item de material acima do teto → pregão + SRP → gerar.',ok:tem('doc_emitido',d=>d.tipo==='pacote'&&pkMod(d,/^pregao/)&&m.pacotes[d.pacote].srp),
  fazer:noVale(async g=>{ const va=versaoAprovada(g(),P.ex); const it=itensDaVersao(g(),va).find(d=>/mobili/i.test(d.descricao))||itensDaVersao(g(),va).find(d=>d.categoria==='material'&&v$(d)>P.st.cfg.teto_dispensa); const id=await novoPacote(it.id,{modalidade:'pregao_eletronico',srp:true}); await gerarPacote(id); })},
 {id:'F3',g:'Fábrica',t:'TRAVA: pacote incoerente (dispensa acima do teto e sessão antes do prazo mínimo) bloqueado com apontamento',como:'Fábrica → montar dispensa num item acima do teto → gerar.',ok:tem('doc_bloqueado',d=>/^pacote|^peca_/.test(d.tipo)),
  fazer:noVale(async g=>{ const va=versaoAprovada(g(),P.ex); const it=itensDaVersao(g(),va).find(d=>/kits de material/i.test(d.descricao))||itensDaVersao(g(),va).find(d=>d.categoria==='material'&&v$(d)>P.st.cfg.teto_dispensa); const pub=addDU(hoje(),2); const id=await novoPacote(it.id,{modalidade:'dispensa',objeto:it.descricao,publicacao:pub,abertura:addDU(pub,1),propostas_ate:addDU(pub,1)}); await gerarPacote(id); })},
 {id:'D1',g:'Documentos',t:'Os 10 documentos da execução gerados a partir dos dados lançados',como:'Aba Documentos → gerar os que faltam.',ok:!!m&&DOCS10.every(([k])=>doc(k)),
  fazer:noVale(async g=>{ for(const [k] of DOCS10){ if(doc(k)) continue; if(k==='dfd'){ for(const u of Object.values(g().base.unidades).slice(0,2)) await gerarDoc('dfd',u.id); } else if(k==='presenca'){ const s=g().capac[0]; if(s) await gerarDoc('presenca',s.id); } else if(k==='dossie'){ await gerarDossie(); } else await gerarDoc(k); } })}
 ]; }
async function fazer(id){ const t=testes().find(x=>x.id===id); if(!t) return; P._auto=true; try{ await t.fazer(); }catch(e){ console.error(e); aviso('Falhou no passo '+id+': '+e.message,'erro'); } finally{ P._auto=false; P._autoResp=null; } const t2=testes().find(x=>x.id===id); render(); if(t2&&t2.ok) aviso('Passo '+id+' conferido: ok.','ok'); return t2&&t2.ok; }
async function roteiroCompleto(){ if(!await confirmar('Executar o roteiro inteiro (P0–P8, T1–T10, F1–F3, D1) no Vale do Exemplo? Os documentos são gerados e registrados na auditoria, sem baixar um por um; baixe qualquer um pelos botões depois.','Executar')) return; window._prumoSemDownload=true; const res=[];
 try{ for(const t of testes()){ if(t.ok){ res.push(t.id+' ok'); continue; } const ok=await fazer(t.id); res.push(t.id+(ok?' ok':' FALHOU')); } } finally{ window._prumoSemDownload=false; }
 P.aba='testes'; render(); const f=res.filter(x=>/FALHOU/.test(x)); aviso(f.length?('Roteiro terminou com falhas: '+f.join(', ')):'Roteiro completo: '+res.length+' passos conferidos.',f.length?'erro':'ok'); return res; }
function rTestes(B){ const T2=testes(); const nOk=T2.filter(t=>t.ok).length; const cfg=P.st.cfg;
 B.innerHTML=`<div class="pr-card"><h3>Roteiro de testes — ${nOk} de ${T2.length} conferidos</h3><p class="pr-note">Cada passo é conferido pelo próprio sistema a partir dos registros (os da carga de demonstração não contam). Faça na tela, ou use "Fazer agora", que executa o passo pelas mesmas funções da tela, com as travas valendo.</p>
 <div style="margin-bottom:10px">${vale()?'':'<button class="pr-btn amb" onclick="PRUMO.carregarDemo()">Carregar Vale do Exemplo</button> '}<button class="pr-btn" onclick="PRUMO.roteiroCompleto()">Executar roteiro completo</button></div>
 <table class="pr-tab"><tr><th>#</th><th>Passo</th><th>Como fazer na tela</th><th>Situação</th><th></th></tr>${T2.map(x=>`<tr><td><b>${x.id}</b><div class="pr-note">${x.g}</div></td><td>${E(x.t)}</td><td class="pr-note">${E(x.como)}</td><td class="${x.ok?'pr-ok':'pr-no'}">${x.ok?'✔ ok':'pendente'}</td><td>${x.ok?'':`<button class="pr-btn sec sm" onclick="PRUMO.fazer('${x.id}')">Fazer agora</button>`}</td></tr>`).join('')}</table></div>
 <div class="pr-card"><h3>Parâmetros da empresa (${E(P.empNome)})</h3><div class="pr-fg">${inp('cf-teto','Teto da dispensa — serviços/compras (art. 75, II)',cfg.teto_dispensa,'number','step="0.01"')}${inp('cf-teng','Teto da dispensa — engenharia (art. 75, I)',cfg.teto_eng,'number','step="0.01"')}${inp('cf-vh','Valor-hora de referência (R$)',cfg.valor_hora,'number')}${inp('cf-dup','Limiar de semelhança para duplicidade (0,2 a 0,95)',cfg.dup_limiar,'number','step="0.05"')}</div><button class="pr-btn" onclick="PRUMO.salvarCfg()">Salvar parâmetros</button><p class="pr-note">Fonte dos tetos: ${E(cfg.teto_norma)}.</p></div>
 <div class="pr-card"><h3>Sequência dos ciclos</h3><ol class="pr-note" style="margin:0;padding-left:18px"><li><b>Ciclo 1 (esta versão):</b> frente PRUMO completa (base documental com trava, importação do PCA por espelho/arquivo, triagem, ofertas e proposta, radar com Defesa Civil), execução M0–M8, os 10 documentos, fábrica de dispensa e pregão (com ata SRP) e conferência de consistência.</li><li><b>Ciclo 2:</b> concorrência para obras, biblioteca de modelos do município aplicada às peças, minutas de decreto do PCA e portarias, editor de cláusulas.</li><li><b>Ciclo 3:</b> API do PNCP ao vivo (PCA, histórico e apoio à publicação), coleta automática da base documental (site, diário, PNCP), exportação PGC direta.</li><li><b>Ciclo 4:</b> alertas automáticos de vigência por bases públicas (Transferegov/Portal da Transparência), painel multi-município com segregação, portal do cliente.</li></ol></div>
 <div class="pr-card"><h3>Armazenamento</h3><p class="pr-note">${P.modo==='servidor'?'Gravando na tabela prumo_eventos do banco do Portal, só de inserção, com isolamento por empresa.':'A tabela prumo_eventos ainda não existe no banco: o módulo roda em demonstração local e os registros ficam só neste navegador. Depois do SQL de criação (supabase/prumo_v1.sql), passa a gravar no servidor sozinho.'}</p><p class="pr-hash">${VERSAO}</p></div>`; }

/* =====================================================================
   ABRIR, FECHAR E ENTRADA
   ===================================================================== */
function empresaPrumo(){ const R=(typeof D!=='undefined'&&D&&D.raw)?D.raw:{}; const es=R.empresas||[]; const c=es.find(e=>String(e.tipo||'').toLowerCase()==='certame360')||es.find(e=>/certame/i.test((e.codigo||'')+' '+(e.nome||'')));
 if(c) return {id:c.id,nome:c.nome||c.codigo||'CERTAME360'}; if(typeof PERFIL!=='undefined'&&PERFIL&&PERFIL.empresa_id) return {id:PERFIL.empresa_id,nome:'Certame360'}; return {id:'00000000-0000-0000-0000-000000000360',nome:'Certame360 (local)'}; }
async function abrir(empId,empNome){ if(!empId){ const e=empresaPrumo(); empId=e.id; empNome=e.nome; } P.emp=empId; P.empNome=empNome||'Certame360'; montar(); $e('pr-body').innerHTML='<p class="pr-note">Carregando…</p>'; P.modo=await detectarModo(); await carregarEventos(); render(); try{ history.replaceState(null,'','#prumo'); }catch(e){} }
function fechar(){ const v=$e('view-prumo'); if(v) v.style.display='none'; fecharModal(); try{ if(location.hash==='#prumo') history.replaceState(null,'',location.pathname+location.search); }catch(e){} }
const tentarHash=setInterval(()=>{ if(location.hash!=='#prumo') return; const pronto=(typeof D!=='undefined'&&D&&D.raw&&D.raw.empresas)||(typeof sbToken==='undefined'); if(pronto){ clearInterval(tentarHash); if(!$e('view-prumo')||$e('view-prumo').style.display==='none') abrir(); } },1000); setTimeout(()=>clearInterval(tentarHash),60000);

window.PRUMO={abrir,fechar,aba:k=>{ P.aba=k; render(); try{ $e('view-prumo').scrollTop=0; }catch(e){} },mun:id=>{ P.mun=id; P.filtro={}; render(); },ex:v=>{ P.ex=+v; render(); },novoMun:()=>{ P.mun=null; P.aba='municipio'; render(); },filtro:(k,v)=>{ P.filtro=P.filtro||{}; P.filtro[k]=v; render(); },
 criarMun:()=>criarMun(),timbrado,timbradoSint,salvarDados,unidade,_salvarUn:id=>salvarUn(id||null),norma,modelo,arquivarMun,_fechar:fecharModal,
 tentarImportar,importarEspelho,importarArquivo,semPCA,registrarTriagem,gerarDoc,csv,oferta,ofertaPreco,gerarProposta:()=>gerarProposta(),fecharProposta:()=>fecharProposta(),registrarLacuna:k=>registrarLacuna(k),lacunaOferta,lacunaRota,
 salvarContrato:()=>salvarContrato(),modeloDomEliseu,salvarDiag:()=>salvarDiag(),historico,recurso,_salvarRec:id=>salvarRec(id||null),dfd,_salvarDFD:id=>salvarDFD(id||null),statusDFD,devolverDFD,validarTodos,agrupar,
 fecharConsolidacao:()=>fecharConsolidacao(),estadoPlano:s=>estadoPlano(s),alterarAprovado,_salvarAlt:()=>salvarAlt(),comprovante:c=>comprovante(c),gerarDossie:()=>gerarDossie(),capacitacao:()=>capacitacao(),produto:(f,e)=>produto(f,e),devolverProduto:f=>devolverProduto(f),liberar:p=>liberar(p),pagamento,
 execItem:id=>execItem(id),excecao:id=>excecao(id),foraPlano,novoPacote:id=>novoPacote(id),pacote,_salvarPacote:id=>salvarPacote(id),gerarPacote:(id,pc)=>gerarPacote(id,pc),editavel,verificar,salvarCfg,carregarDemo,fazer,roteiroCompleto,
 estado:()=>P,_interno:{derivar,triar,sugestoesOferta,linhasProposta,avaliarConsolidacao,curvaABC,calendario,conferir,conferirPacote,faltasBase,faltasDossie,faltasMedicao,paramFaltando,alertasRecursos,duplicidades,testes,gerarPDF,docPacote,verificarCadeia,canon,sha256,addDU}};
})();
