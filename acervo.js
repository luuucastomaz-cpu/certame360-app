/* Acervo técnico, documentos das pastas e leitura dos módulos — 21/12/2026 (pedido do Lucas).
   1. Painel "Acervo técnico": confere a exigência do edital contra as CATs/CAOs; lista certidões, serviços e profissionais.
   2. Ficha da licitação › Triagem e acervo: itens técnicos exigidos × certidão que comprova (grava em licitacoes.triagem.itens_tecnicos).
   3. Documentos das pastas da empresa e da equipe, dentro do setor de cada um.
   4. Módulos e cartões dos setores no mesmo padrão. Vale a regra do Lucas de 07/12: planilha onde é denso, card onde é resumo.
   Este arquivo NÃO tem dado de ninguém: as certidões vêm do banco (modulos.acervo); serviços e documentos, de arquivos privados do Storage. */
(function(){
'use strict';

/* ================= utilidades ================= */
const $i=i=>document.getElementById(i);
const E=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const sem=s=>String(s==null?'':s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/m²/g,'m2').replace(/m³/g,'m3');
const N=(v,d)=>v==null||v===''||isNaN(+v)?'—':(+v).toLocaleString('pt-BR',{maximumFractionDigits:d==null?2:d});
const D8=v=>/^\d{4}-\d{2}-\d{2}/.test(String(v||''))?String(v).slice(8,10)+'/'+String(v).slice(5,7)+'/'+String(v).slice(0,4):(v||'');
const corta=(s,n)=>{ s=String(s||''); return s.length>n?s.slice(0,n-1).trimEnd()+'…':s; };
const plural=(n,um,mais)=>N(n)+' '+(n===1?um:mais);
const quemSou=()=>{ try{ return quem(); }catch(e){ return (typeof PERFIL!=='undefined'&&PERFIL&&(PERFIL.nome||PERFIL.email))||'Portal'; } };
const diasAte=v=>{ if(!/^\d{4}-\d{2}-\d{2}/.test(String(v||''))) return null; const a=new Date(String(v).slice(0,10)+'T00:00:00'), h=new Date(); h.setHours(0,0,0,0); return Math.round((a-h)/864e5); };

/* ================= tipos de serviço: nome e como o edital costuma escrever ================= */
const G={
 cbuq:['CBUQ e concreto asfáltico',/cbuq|cauq|concreto (betuminoso|asfaltico)|paviment\w* \(?(asfaltic|flexivel)|recapeament|(capa|massa|revestimento) asfaltic|\bbinder\b/],
 tratamento_superficial:['Tratamento superficial e microrrevestimento',/tratamento superficial|\bts[dst]\b|micror?revestimento|lama asfaltica/],
 imprimacao_ligacao:['Imprimação e pintura de ligação',/imprimac|pintura de ligac|\bcm-?30\b|\brr-?[12]c\b|emuls\w* asfalt/],
 base_subbase:['Base e sub-base',/sub-?base|\bbase\b.{0,30}(granul|brita|solo|estabiliz|graduad|picarra|cascalho|laterit)|brita graduada|\bbgs\b|macadame|reforco d\w* sub|geogrelha/],
 estabilizacao_solo:['Estabilização de solo',/estabilizac|solo.?cimento|solo.?cal\b|jet grout|\bdsm\b|reciclagem d\w+ pavim|melhorado com .{0,8}cimento/],
 regularizacao_subleito:['Regularização de subleito',/regularizac.{0,30}sub-?leito|sub-?leito/],
 revestimento_primario:['Revestimento primário',/revestimento primario|vicina(l|is)|encascalhament/],
 pavimento_concreto:['Pavimento de concreto',/paviment\w* (rigid|(de|em) concreto(?! (betum|asfalt)))|placas? de concreto.{0,20}pavim|\bpisos? (de|em) concreto|pavimento de placas|barras? de transferencia|juntas? (de dilatac|serrad|de retrac)|\bselante/],
 piso_intertravado:['Piso intertravado e bloquete',/intertravad|bloquete|blokret|sextavad|\bpaver|paralelepiped/],
 meio_fio_sarjeta:['Meio-fio e sarjeta',/meio.?fio|\bguias?\b|sarjet/],
 calcada_passeio:['Calçada e passeio',/calcada|passeio|piso cimentado|(podo)?tatil|ciclovia|pedra portugues|mosaico portugues/],
 terraplenagem_escavacao:['Escavação e terraplenagem',/escavac|terraplen|terraplan|corte (de|em) (solo|material)|bota-?fora|dragagem|bacias? de (captac|contenc|infiltr)/],
 terraplenagem_aterro:['Aterro e compactação',/aterro|compactac/],
 transporte:['Transporte de material',/\btransporte\b(?! (coletivo|publico|escolar|de passag|de bagag))|m3 ?x ?km|\bt ?x ?km|\bdmt\b|carga.{0,12}descarga/],
 supressao_limpeza:['Limpeza e supressão vegetal',/supress|destocam|desmatam|limpeza (do |de |da )?(terreno|area|camada)|roc(ada|agem)|capina/],
 drenagem_tubo:['Drenagem: tubos',/(tub(o|os|ulac\w*)|manilhas?).{0,45}(concreto|drenag|pead|pluvia|corrugad)|\bb[sdt]tc\b|bueiros?.{0,15}tubular|rede (de )?drenagem|drenagem (pluvial|profunda)/],
 drenagem_dispositivo:['Drenagem: caixas, bocas e valetas',/bocas? de lobo|pocos? de visita|\bpvs?\b|caixas? (coletora|de passagem|com grelha|de ligacao|de captacao)|descidas? d|\bdrenos?\b|valeta|canaleta|\bgrelha|dissipador|geotext|\bbidim/],
 drenagem_galeria:['Drenagem: galeria e canal',/galeria|celular|\bb[sdt]cc\b|\bcanal\b/],
 contencao:['Contenção, gabião e arrimo',/gabiao|gabioes|muros? de (arrimo|contenc)|solo grampeado|enrocament|contencao|contencoes|pedra argamassada|atirantament/],
 ponte_oae:['Ponte e obra de arte',/\bpontes?\b|viaduto|passarela|superestrutura|\boae\b|obras? de arte/],
 fundacao_estaca:['Estacas e tubulões',/\bestacas?\b|\btubul(ao|oes)\b|helice continua|fundac\w* profunda/],
 fundacao_rasa:['Fundação rasa',/sapata|radier|baldrame|fundac\w* (rasa|direta|superficial)/],
 concreto_estrutural:['Concreto estrutural',/concreto (armado|estrutural|usinado|simples|protendido|ciclopico)|concreto.{0,25}\bfck\b|\bfck\b|estruturas? (de|em) concreto|(recuperac\w*|reparo|reforco) estrutur|concreto bombead|\bconcretagem|encamisament|lancamento de concreto|protensao|\bfissura|(execucao|aplicacao|lancamento|fornecimento|usina)( e \w+)? de concreto\b(?! (betum|asfalt|magro|intertrav))/],
 concreto_magro_lastro:['Concreto magro e lastro',/concreto magro|\blastro/],
 armacao_aco:['Armação de aço',/armac(ao|oes)\b|armadura|\bca-?[56]0\b|telas? (de aco )?soldada|malha pop|\bvergalh|aco (ca|para concreto)|corte,? (e )?dobra|\btelas? q-?\d/],
 forma_escoramento:['Fôrma e escoramento',/\bformas?\b|escorament|cimbrament/],
 laje:['Lajes',/\blajes?\b|steel deck/],
 estrutura_metalica:['Estrutura metálica',/estruturas? (\w+ )?metalic|estruturas? (de|em) aco|\btrelicas?\b|perfi[ls]\w* (metalic|\w+ em aco)|galp(ao|oes) metalic|steel frame|perfi(l|s) de aco|pilar(es)? metalic|vigas? metalic|aco naval|estruturas? (trelicad|em perfi)|\bastm\b/],
 alvenaria:['Alvenaria',/alvenaria|blocos? ceramic|tijolo|vedac|cobogo|elementos? vazad|blocos? de concreto(?!.{0,18}(intertrav|sextav))/],
 drywall_forro_divisoria:['Drywall, forro e divisória',/drywall|gesso|\bforros?\b|divisoria|acustic|isopain|paredes? de madeira|glassroc/],
 cobertura:['Cobertura e telhado',/cobertura(?! (aero|vegetal))|telha|madeirament|\bcalha|\brufo|\bripas?\b|\bcaibros?\b|\btercas?\b/],
 impermeabilizacao:['Impermeabilização',/impermeab|manta asfaltica|poliureia/],
 revestimento_argamassa:['Reboco, emboço e contrapiso',/chapisco|emboco|reboco|massa unica|contrapiso/],
 revestimento_ceramico:['Cerâmica, porcelanato e pedra',/porcelanato|revestimento\w* ceramic|piso ceramic|ceramica|azulejo|granito|marmore|\bpastilhas?\b|\bporcelana/],
 piso_industrial:['Piso industrial e granilite',/granilite|korodur|piso (industrial|vinilic|monolitic|epoxi)|alta resistencia|marmorite/],
 pintura:['Pintura predial',/pintura(?! de ligac)|jateament|lixament|verniz|caiac|\bmassa (latex|acrilic|corrida|pva)|emassament/],
 esquadria_vidro:['Esquadrias, vidro e gradil',/esquadria|\bportas?\b|janela|vidro|fachada|guarda.?corpo|corrimao|gradil|\bacm\b|\bbrises?\b/],
 instalacao_eletrica:['Instalações elétricas',/instalac\w* eletric|\beletric|cabeament\w* (de|em) cobre|\bcabos?\b|cordoalha de cobre|eletroduto|eletrocalha|\bqgbt\b|quadros? (geral|de (distrib|energia|comando))|baixa tensao|disjuntor|tomadas?\b|aterramento|nobreak|bancos? de dutos?|rede de dutos|\bdutos? de pead/],
 iluminacao:['Iluminação',/iluminac|luminaria|\bled\b|\bpostes?\b/],
 media_tensao_subestacao:['Média tensão e subestação',/subestac|transformador|(media|alta) tensao|\bkva\b|grupo gerador|(13[.,]8|15|34[.,]5) ?kv|linha de (transmiss|distrib)|rede de distribuicao de energia/],
 fotovoltaica:['Energia solar fotovoltaica',/fotovolt|energia solar|\bkwp\b|paine(l|is) solar|inversor/],
 instalacao_hidrossanitaria:['Instalações hidrossanitárias',/hidrossanit|hidraulic|agua fria|sanitari|loucas|reservatorio|caixa d.?agua|cisterna|fossa|biodigestor|\bcubas?\b|pontos? de agua|lavatorio|\bvasos? sanit/],
 rede_agua_esgoto:['Rede de água e esgoto',/rede (de |coletora de |coletora )?(agua|esgoto|abastec)|\bete\b|\beta\b|adutora|esgotament|ligac\w* domicil|abastecimento de agua|estac(ao|oes) (elevatoria|de tratamento)|elevatoria|tub\w* .{0,14}(esgoto|agua)\b|coletor tronco|interceptor|emissario/],
 incendio_spda:['Incêndio e SPDA',/incendio|\bspda\b|para.?raio|hidrante|sprinkler|chuveiros? auto|\balarme|\bsirene|extintor|descargas atmosf/],
 climatizacao:['Climatização',/climatiza|ar.?condicionado|\bhvac\b|\bvr[fv]\b|exaust|\bchiller|fan.?coil|frigorific/],
 logica_cftv:['Lógica, CFTV e telefonia',/cftv|\blogic[ao]s?\b|patch ?panel|\bswitch|\brj-?45|\bdio\b|cabeamento estrut|rede estruturada|telefon|videomonit|controle de acesso|\bracks?\b|fibra optica|\butp\b|\bcat\.? ?6|\bautomac|\bsensore?s?\b|rede de dados/],
 balizamento_auxilios:['Balizamento e auxílios à navegação',/balizam|\bpapi\b|biruta|farol rotativo|\brcc\b|auxilios? (a |visua)|luminarias?.{0,30}(pista|taxi|elevad|embutid)|regulador(es)? de corrente|auxilios luminos|\bsicom\b/],
 sinalizacao_aeroportuaria:['Sinalização de pista e pátio',/sinalizac\w*.{0,35}(aeroport|pista|aerod|patio)|pintura.{0,25}pista/],
 sinalizacao_viaria:['Sinalização viária',/sinalizac|tachao|tachinha/],
 cerca_alambrado:['Cerca, alambrado e muro',/\bcercas?\b|cercament|alambrado|concertina|\bmuros?\b(?! de arrimo)|gradil|portao|telas? de (aco|arame) galvaniz/],
 paisagismo_grama:['Grama e paisagismo',/\bgrama|paisag|hidrossemead|revestimento vegetal|\bplantio|herbace|\bmudas\b/],
 poco_tubular:['Poço tubular',/pocos? (tubular|artesian|profund)|perfurac\w*.{0,20}poco/],
 demolicao:['Demolição e remoção',/demolic|remoc|retirada|\bfresagem/],
 manutencao_predial:['Manutenção predial',/manutenc\w*.{0,24}(predi|preventiva|corretiva|edific)/],
 edificacao_area:['Edificação (área construída ou reformada)',/\bedific(ac|io)|area construida|\bpredi(o|al|ais)\b|reforma|constru\w* d[aeo]s? (\w+ ){0,3}(escola|creche|ubs|unidade|hospital|casa|habitac|galp|quadra|ginasio|terminal|hangar|centro|sede|quartel)|construcao modular|terminal de passageiros/],
 projeto_aeroportuario:['Projeto aeroportuário e PBZPA',/projet.{0,60}(aeroport|aerod|aeronave|pista(?! (simples|dupla))|balizam|helipont|\bpapi\b)|\bpbzp|\bpzp|\bpbzp?r\b|zona de protec|zoneament\w* .{0,20}protec|\bpdir\b|plano diretor aero|\bpcn\b|\bpcr\b|projet.{0,90}auxilios? (visua|luminos|a navegac)/],
 projeto_infra:['Projeto de infraestrutura e pavimentação',/projet.{0,70}(paviment|drenag|terrapl|geometric|urban|rodov|viari|infraestrut|abastecimento|saneament|adutora|esgotament|barragem|sinalizac|viciona)|\bevtea\b|estudos? (de viabil|hidrolog|hidraul)|projet.{0,60}(ferrovi|hidric|hidrolog)|projet.{0,70}(bombeament|sistemas? adutor|elevatoria|captac\w* de agua|aducao)/],
 projeto_arquitetura:['Projeto de arquitetura',/projet.{0,70}(arquitet|paisagis|terminal|edific|museu|bibliotec|creche|galp|predi|escola|hospital|modular|reforma)|projet.{0,40}(\bbim\b|acustic|impermeab|interiores|comunicacao visual|mobiliari)|projet.{0,70}(unidades? habitac|habitacional|lazer|comercio|comercial|\bloja)/],
 projeto_estrutural:['Projeto estrutural',/projet.{0,70}((\b|super|meso)estrutura(s|l|is)?\b|fundac|obras? de arte|\bpontes?\b|viaduto|passarela|contenc|arrimo)/],
 projeto_eletrico:['Projeto elétrico e lógica',/projet.{0,70}(\beletric|luminotec|\blogica|telecom|subestac|(alta|media) tensao|\bspda\b|descargas atmosf|cabeament|estruturada|fotovolt|gerador|telefon|cftv)|projet.{0,60}(conectividade|salas? segura|sonoriz|cenic|entrada de energia|automac|dados e voz)/],
 projeto_hidrossanitario:['Projeto hidrossanitário',/projet.{0,60}(hidro|sanitar|hidraul)|projet.{0,60}(\bgase?s?\b|\bglp\b|reaproveit|\breuso)/],
 projeto_incendio:['Projeto de incêndio',/projet.{0,60}(incendio|ppci|combate)|\bppci\b|\bpscip\b/],
 projeto_climatizacao:['Projeto de climatização',/projet.{0,70}(climatiz|ar.?cond|hvac|ventilac)|projet.{0,60}(fumaca|exaust|insuflament)/],
 orcamento_planejamento:['Orçamento e planejamento',/orcament|cronograma|planejament/],
 topografia:['Topografia',/topograf|georrefer|planialtim|batimetr|aerofoto|aerolevant|\bdrone|nivelament|coordenadas|\bgnss\b|\bgps\b|poligonal|cadastr|imove(l|is) rura(l|is)|laser (movel|scan|aereo)|levantamento.{0,12}laser|\blidar\b/],
 sondagem_ensaio:['Sondagem e ensaios',/sondag|\bspt\b|ensaios?|controle tecnologico|geotecn|medic\w* de (atrito|macrotext|irregular)|\bgpr\b|\bfwd\b|\bhwd\b/],
 geologia_geofisica:['Geologia e geofísica',/geolog|geofisic/],
 ambiental:['Estudos ambientais',/ambienta|licenciament|\beia\b|\brima\b|fauna|arqueolog/],
 fiscalizacao_gerenciamento:['Fiscalização e gerenciamento',/fiscaliza|supervis|gerenciament|consultoria|assessoria/],
 laudo_avaliacao:['Laudos e vistorias',/laudo|pericia|vistoria/],
 operacao_aeroporto:['Operação de aeroporto',/operac\w*.{0,25}(aeroport|aerod)|\bepta\b|\bsgso\b/],
 locacao_mao_de_obra:['Mão de obra e locação',/locacao de|mao de obra|terceirizac/],
 equipamento_predial:['Elevador, esteira e equipamento de terminal',/elevador|escadas? rolante|\besteiras?\b(?! (de|com)? ?\d)|bagage|pontes? de embarque|plataformas? (elevat|de acessib)|raio.?x|porticos? detector/],
 canteiro_mobilizacao:['Canteiro e mobilização',/canteiro|mobilizac|administracao local/],
 outros:['Outros',null]};
const temG=g=>Object.prototype.hasOwnProperty.call(G,g);
const nomeG=g=>temG(g)?G[g][0]:String(g||'Outros');
/* grupos em que se elabora ou estuda, não se executa obra */
const ESTUDO=/^projeto_|^orcamento|^topografia|^sondagem|^geologia|^ambiental|^laudo|^fiscaliz|^operacao/;
/* quando os dois aparecem no mesmo texto, o da esquerda manda */
const VENCE={
 drenagem_tubo:['concreto_estrutural','drenagem_galeria','terraplenagem_escavacao'],piso_intertravado:['calcada_passeio','concreto_estrutural','pavimento_concreto','edificacao_area'],
 balizamento_auxilios:['iluminacao','instalacao_eletrica','sinalizacao_viaria'],sinalizacao_aeroportuaria:['sinalizacao_viaria','pintura'],sinalizacao_viaria:['pintura'],imprimacao_ligacao:['pintura','cbuq'],pavimento_concreto:['concreto_estrutural'],
 concreto_magro_lastro:['concreto_estrutural'],laje:['concreto_estrutural','estrutura_metalica'],fundacao_estaca:['concreto_estrutural','edificacao_area'],fundacao_rasa:['concreto_estrutural'],alvenaria:['concreto_estrutural'],cobertura:['revestimento_ceramico'],estrutura_metalica:['cobertura'],media_tensao_subestacao:['instalacao_eletrica','edificacao_area'],
 fotovoltaica:['instalacao_eletrica'],iluminacao:['instalacao_eletrica'],base_subbase:['terraplenagem_aterro','estabilizacao_solo'],regularizacao_subleito:['terraplenagem_aterro'],rede_agua_esgoto:['instalacao_hidrossanitaria'],poco_tubular:['edificacao_area'],
 contencao:['concreto_estrutural','cerca_alambrado'],armacao_aco:['concreto_estrutural'],forma_escoramento:['concreto_estrutural'],revestimento_primario:['base_subbase'],meio_fio_sarjeta:['concreto_estrutural'],calcada_passeio:['concreto_estrutural'],
 drenagem_dispositivo:['concreto_estrutural','alvenaria'],incendio_spda:['instalacao_eletrica'],climatizacao:['instalacao_eletrica'],manutencao_predial:['edificacao_area'],tratamento_superficial:['cbuq'],logica_cftv:['instalacao_eletrica','esquadria_vidro'],equipamento_predial:['transporte','edificacao_area','ponte_oae','instalacao_eletrica'],instalacao_eletrica:['edificacao_area'],instalacao_hidrossanitaria:['edificacao_area'],cbuq:['edificacao_area','pavimento_concreto'],
 projeto_eletrico:['projeto_arquitetura','projeto_infra'],projeto_estrutural:['projeto_arquitetura','projeto_infra'],projeto_hidrossanitario:['projeto_arquitetura','projeto_infra'],projeto_climatizacao:['projeto_arquitetura','projeto_eletrico'],projeto_incendio:['projeto_arquitetura']};
const FRENTE=['fiscalizacao_gerenciamento','demolicao','manutencao_predial'];
const ABRE={instalacao_eletrica:/^(\S+ ){0,6}instalac\w* eletric/,concreto_estrutural:/^(concretagem|concreto )/,edificacao_area:/^(construc|reform|ampliac|edificac)\w* /};
/* trechos que enganam a classificação: andares do prédio, 'de forma contínua', aterro sanitário, 'mão de obra e materiais' */
const limpo=t=>t.replace(/\b(\d+|um|dois|tres|quatro|cinco|seis|mais|varios|multiplos|demais) (\([a-z]+\) )?(ou mais )?pavimentos?\b(?! (rigid|flexiv|asfalt|de concreto|intertrav))|\bmultipavimentos?\b|\bpavimentos? (terreo|superior|inferior|tipo)\b|\b(primeiro|segundo|terceiro) pavimento\b/g,' andares ')
 .replace(/\bde forma (?=(a|que|continu|adequad|satisfat|simultan|concomit|ininterrupt|parcel|diret|indiret|integr|independent))/g,' ').replace(/aterros? sanitari\w*/g,' residuos solidos ')
 .replace(/(com |inclui\w* |inclus\w* )?(o )?(fornecimento de )?mao de obra,? (e |com )?(fornecimento de )?(materia\w*|equipament\w*|ferrament\w*)/g,' ');
/* em projeto, vale a primeira disciplina citada: procura a mais próxima e marca onde ela aparece */
Object.keys(G).filter(k=>/^projeto_/.test(k)).forEach(k=>{ G[k][1]=new RegExp(G[k][1].source.replace(/\{0,(\d+)\}/g,'{0,$1}?')); });
function gruposDe(txt){
 const t=limpo(sem(txt)), proj=/\bprojet|\bpbzp|\bpzp|zona de protec|zoneament\w* .{0,20}protec|\bpdir\b|plano diretor|anteprojet|\bppci\b|\bpscip\b|\bevtea\b|estudos? (de viabil|hidrolog|hidraul)/.test(t), achou=[];
 for(const k in G){ const rx=G[k][1]; if(!rx||(proj?!ESTUDO.test(k):/^projeto_/.test(k))) continue; const m=t.match(rx); if(m) achou.push([k,/^projeto_/.test(k)?m.index+m[0].length:m.index]); }
 const tem=new Set(achou.map(x=>x[0])); achou.forEach(([k])=>(VENCE[k]||[]).forEach(p=>{ const P=achou.find(x=>x[0]===p), K=achou.find(x=>x[0]===k); if(/^projeto_/.test(p)&&P&&P[1]<K[1]) return; if(!(ABRE[p]&&ABRE[p].test(t)&&achou.find(x=>x[0]===p)&&achou.find(x=>x[0]===p)[1]<=achou.find(x=>x[0]===k)[1])) tem.delete(p); }));
 const peso=x=>FRENTE.includes(x[0])&&(x[0]!=='demolicao'||x[1]<16)?-1:0;
 return achou.filter(x=>tem.has(x[0])).sort((a,b)=>peso(a)-peso(b)||a[1]-b[1]).map(x=>x[0]); }
/* dentro do mesmo tipo, o que diferencia um serviço do outro: granilite não é korodur, boca de lobo não é poço de visita */
const C={
 concreto:['concreto',/concreto|\bb[sdt][tc]c\b/],pead:['PEAD',/pead|corrugad/],pvc:['PVC',/\bpvc\b/],metalico:['metálico',/metalic|\baco\b|galvaniz/],
 intertravado:['intertravado',/intertravad|bloquete|blokret|sextavad|\bpaver/],paralelo:['paralelepípedo',/paralelepiped|pedra tosca/],meiofio:['meio-fio',/meio.?fio|\bguias?\b/],sarjeta:['sarjeta',/sarjet/],
 calcada:['calçada',/calcada|passeio/],cimentado:['cimentado',/cimentad/],tatil:['piso tátil',/tatil/],ciclovia:['ciclovia',/ciclovia/],imprimacao:['imprimação',/imprimac|\bcm-?30\b/],ligacao:['pintura de ligação',/pintura de ligac|\brr-?[12]c\b/],
 ts:['tratamento superficial',/tratamento superficial|\bts[dst]\b/],micro:['microrrevestimento',/micror?revestimento|lama asfaltica/],brita:['brita',/brita|\bbgs\b|macadame/],solo:['solo ou piçarra',/picarra|cascalho|laterit|\bsolo/],areia:['areia',/areia/],
 solocimento:['solo-cimento',/solo.?cimento/],solocal:['solo-cal',/solo.?cal\b/],bocalobo:['boca de lobo',/bocas? de lobo/],pv:['poço de visita',/pocos? de visita|\bpvs?\b/],caixa:['caixa',/\bcaixas?\b/],descida:['descida d’água',/descidas? d/],dreno:['dreno',/\bdrenos?\b/],
 valeta:['valeta ou canaleta',/valeta|canaleta/],grelha:['grelha',/\bgrelha/],geot:['manta geotêxtil',/geotext|\bbidim/],geog:['geogrelha',/geogrelha/],horiz:['sinalização horizontal',/horizontal|\bfaixas?\b|demarcac|pintura.{0,30}(pista|sinaliz|eixo|borda)/],hidrol:['hidrologia',/hidrolog/],auxvis:['auxílios visuais',/auxilio|balizam|\bpapi\b|farol|biruta/],dissipador:['dissipador',/dissipador/],galeria:['galeria',/galeria|celular|\bb[sdt]cc\b/],canal:['canal',/\bcanal\b/],gabiao:['gabião',/gabiao|gabioes/],arrimo:['muro de arrimo',/arrimo|cortina|muros? de contenc/],
 enroc:['enrocamento',/enrocament/],grampeado:['solo grampeado',/grampead|tirante/],ponte:['ponte',/\bpontes?\b/],viaduto:['viaduto',/viaduto/],passarela:['passarela',/passarela/],estaca:['estaca',/\bestacas?\b/],tubulao:['tubulão',/tubulao|tubuloes/],helice:['hélice contínua',/helice/],
 premoldada:['pré-moldada',/pre-?\s?(mold|fabric)/],trilho:['trilho',/trilho|\btr-?\s?\d{2}\b/],sapata:['sapata',/sapata/],radier:['radier',/radier/],baldrame:['baldrame',/baldrame/],concmagro:['concreto magro',/concreto magro/],tela:['tela soldada',/\btelas?\b/],
 forma:['fôrma',/\bformas?\b/],escora:['escoramento',/escorament|cimbrament/],steeldeck:['steel deck',/steel deck/],trelicada:['treliçada',/trelicad/],protendida:['protendida',/protend|protens/],estrutural:['estrutural',/estrutural/],drywall:['drywall',/drywall/],gesso:['gesso',/gesso|drywall/],
 forro:['forro',/\bforros?\b/],divisoria:['divisória',/divisoria/],madeiramento:['madeiramento',/madeira/],calha:['calha',/\bcalha/],rufo:['rufo',/\brufo/],termo:['telha termoacústica',/termo.?acust|sanduiche/],manta:['manta',/\bmanta/],poliureia:['poliureia',/poliureia/],
 chapisco:['chapisco',/chapisco/],reboco:['reboco ou emboço',/reboco|emboco|massa unica/],contrapiso:['contrapiso',/contrapiso/],porcelanato:['porcelanato',/porcelanato/],ceramica:['cerâmica',/ceramic|azulejo/],granito:['granito ou mármore',/granito|marmore/],
 granilite:['granilite',/granilite|marmorite/],korodur:['piso de alta resistência',/korodur|alta resistencia|monolitic|piso industrial/],vinilico:['vinílico',/vinilic/],epoxi:['epóxi',/epoxi/],porta:['porta',/\bportas?\b/],janela:['janela',/janela/],fachadav:['pele de vidro ou fachada',/pele de vidro|fachada|structural glaz|\bstick\b|unitizad/],vidro:['vidro',/vidro/],jateam:['jateamento',/jateament|granalha/],lixam:['lixamento',/lixament/],verniz:['verniz',/verniz/],
 policarb:['policarbonato',/policarbonat/],bomba:['bomba',/bombas?\b|motobomba|recalque/],fossa:['fossa ou biodigestor',/fossa|sumidouro|biodigestor|filtro anaerob/],cisterna:['cisterna',/cisterna/],bancodutos:['banco de dutos',/bancos? de dutos?|rede de dutos|\bdutos? de pead/],aterram:['aterramento',/aterrament/],broca:['estaca broca',/\bbrocas?\b/],raiz:['estaca raiz',/estacas? raiz|tipo raiz/],escavada:['estaca escavada',/escavada/],
 linhamt:['rede ou linha de distribuição',/(rede|linha)s? (aerea )?de (distrib|transmiss)/],eletrocentro:['eletrocentro',/eletrocentro/],bancada:['bancada',/bancada/],pisoconc:['piso de concreto',/pisos? (de|em) concreto|(piso|passeio|calcada).{0,40}concreto/],nervurada:['nervurada',/nervurad/],blococonc:['bloco de concreto',/blocos? .{0,24}concreto/],blococer:['bloco cerâmico ou tijolo',/ceramic|tijolo/],nobreak:['nobreak',/no-?break|\bups\b/],fibra:['fibra óptica',/fibras? optic/],patch:['patch panel',/patch/],sintet:['sintética',/sintetic/],chiller:['chiller ou água gelada',/chiller|agua gelada/],elevador:['elevador',/elevador|plataformas? (elevat|de acessib)/],esteira:['esteira',/esteira/],embarque:['ponte de embarque',/pontes? de embarque/],inspecao:['equipamento de inspeção',/raio.?x|porticos? detector/],barragem:['barragem',/barrag/],saneam:['saneamento ou abastecimento',/saneament|abastecim|adutora|esgot/],sinaliz:['sinalização',/sinalizac/],oae:['ponte ou viaduto',/obras? de arte|\bpontes?\b|viaduto|passarela|\boae\b/],fundproj:['fundação',/fundac/],
 paisag:['paisagismo',/paisagis/],terminal:['terminal',/terminal|\btps\b/],saude:['unidade de saúde',/hospital|saude|\bubs\b|\bupa\b/],escola:['escola ou creche',/escola|creche|\bcmei\b/],tratam:['estação de tratamento ou elevatória',/\bete\b|\beta\b|estac(ao|oes) (elevatoria|de tratamento)|elevatoria/],
 guardacorpo:['guarda-corpo',/guarda.?corpo|corrimao/],gradil:['gradil',/gradil|\bgrades?\b/],ilumpub:['iluminação pública',/iluminac\w* publica|luminarias? publica|(via|logradouro)s? publica/],poste:['poste',/\bpostes?\b/],led:['LED',/\bled\b/],subest:['subestação',/subestac/],transf:['transformador',/transformador/],gerador:['gerador',/gerador/],
 reservatorio:['reservatório',/reservatorio|caixa d.?agua/],agua:['água',/\bagua\b|abastecim|adutora/],esgoto:['esgoto',/esgot/],hidrante:['hidrante',/hidrante/],spda:['SPDA',/\bspda\b|para.?raio/],cftv:['CFTV',/cftv|videomonit|camera/],
 papi:['PAPI',/\bpapi\b|rampa de aproxim|indicador de (trajetoria|rampa)/],biruta:['biruta',/biruta|direcao do vento/],farol:['farol rotativo',/farol/],rcc:['regulador de corrente',/\brcc\b|regulador/],cerca:['cerca',/\bcercas?\b|cercament/],alambrado:['alambrado',/alambrado/],concertina:['concertina',/concertina/],muro:['muro',/\bmuros?\b/],portao:['portão',/portao|portoes/],
 grama:['grama',/\bgrama/],hidross:['hidrossemeadura',/hidrossemead/],reforma:['reforma',/reform|moderniz|ampliac|recupera/],pbzpa:['PBZPA',/\bpbzp|zona de protec|zoneament\w* .{0,20}protec/],balizamento:['balizamento',/balizam/],helipont:['heliponto',/helipont/],batimetria:['batimetria',/batimetr/],
 spt:['SPT',/\bspt\b|percuss/],rotativa:['sondagem rotativa',/rotativa/],placa:['placa',/\bplacas?\b/],tacha:['tacha',/tacha|tachinha/],
 recuper:['recuperação ou reparo',/recupera|\breparos?\b|\breforco|\btrinca|fissura|\bgrout|\bgraute/],projetado:['projetado',/projetado/],ciclopico:['ciclópico',/ciclopic/],portuguesa:['pedra portuguesa',/portugues/],
 telhacer:['telha cerâmica',/telha.{0,40}(ceramic|barro|colonial|canal)|(ceramic|colonial).{0,20}telha/],telhametal:['telha metálica',/telha.{0,60}(metalic|\baco|zinc|galvan|trapez|alumini)/],fibroc:['fibrocimento',/fibrocimento|amianto/],
 cabo:['cabo',/\bcabos?\b|fiacao|cabeament/],eletroduto:['eletroduto',/eletroduto/],quadro:['quadro',/\bquadros?\b|\bq[dgf]b?t?\b/],cat3:['3ª categoria ou rocha',/3\s*[ªa.]*\s*cat|terceira cat|\brocha/],rocada:['roçada',/\broc(ada|agem|o)\b/],destoca:['destocamento ou supressão',/destoca|desmat|supress/],
 split:['split',/split/],vrf:['VRF',/\bvr[fv]\b/],duto:['dutos',/\bdutos?\b/],exaust:['exaustão ou ventilação',/exaust|ventila/],cabeam:['cabeamento',/cabeament|cat\.? ?[56]|\butp\b/],cabproj:['cabeamento ou lógica',/cabeament|\blogic|telefon|rede de dados/],telefone:['telefonia',/telefon/],sprinkler:['sprinkler',/sprinkler|chuveiros? auto/],alarme:['alarme ou detecção',/alarme|detec/],extintor:['extintor',/extintor/],
 pavim:['pavimentação',/paviment/],drenag:['drenagem',/drenag|pluvia/],terrapl:['terraplenagem',/terrap/],geometr:['geométrico',/geometric/],urban:['urbanização ou loteamento',/urban|loteament/],rodov:['rodovia',/rodov/],pdir:['plano diretor',/\bpdir\b|plano diretor/],
 planialt:['planialtimétrico',/planialt/],georref:['georreferenciamento',/georrefer/],aerofoto:['aerofoto ou drone',/aerofoto|aerolevant|drone|fotogram|\bvant\b/],trado:['trado',/\btrado\b/],coberturam:['cobertura ou galpão',/cobertura|telhado|galp(ao|oes)|terca|hangar/],
 acril:['acrílica',/acrilic/],latexp:['látex ou PVA',/latex|\bpva\b/],esmalte:['esmalte',/esmalte/],textura:['textura',/textur/],membrana:['membrana',/membrana/],argpol:['argamassa polimérica',/argamassa polimer|cristaliz/]};
const PROPRIO={
 drenagem_tubo:['concreto','pead','pvc','metalico'],piso_intertravado:['intertravado','paralelo'],meio_fio_sarjeta:['meiofio','sarjeta'],calcada_passeio:['portuguesa','calcada','cimentado','tatil','ciclovia'],imprimacao_ligacao:['imprimacao','ligacao'],tratamento_superficial:['ts','micro'],
 pavimento_concreto:['pisoconc'],base_subbase:['geog','brita','solo'],estabilizacao_solo:['solocimento','solocal'],drenagem_dispositivo:['geot','bocalobo','pv','caixa','descida','dreno','valeta','grelha','dissipador'],drenagem_galeria:['galeria','canal'],contencao:['gabiao','arrimo','enroc','grampeado'],
 ponte_oae:['ponte','viaduto','passarela'],fundacao_estaca:['estaca','tubulao','helice','premoldada','trilho','broca','raiz','escavada'],fundacao_rasa:['sapata','radier','baldrame'],concreto_magro_lastro:['concmagro','brita','areia'],armacao_aco:['tela'],forma_escoramento:['forma','escora'],
 laje:['nervurada','steeldeck','trelicada','premoldada','protendida'],alvenaria:['blococonc','blococer','estrutural'],drywall_forro_divisoria:['drywall','gesso','forro','divisoria','pvc'],cobertura:['policarb','madeiramento','calha','rufo','termo','telhacer','telhametal','fibroc'],concreto_estrutural:['recuper','protendida','projetado','ciclopico','premoldada'],estrutura_metalica:['coberturam','passarela'],pintura:['jateam','lixam','verniz','acril','latexp','esmalte','epoxi','textura'],
 instalacao_eletrica:['nobreak','bancodutos','cabo','eletroduto','quadro','aterram'],terraplenagem_escavacao:['cat3'],supressao_limpeza:['rocada','destoca'],climatizacao:['chiller','split','vrf','duto','exaust'],impermeabilizacao:['manta','poliureia','membrana','argpol'],revestimento_argamassa:['chapisco','reboco','contrapiso'],
 revestimento_ceramico:['porcelanato','ceramica','granito','bancada'],piso_industrial:['granilite','korodur','vinilico','epoxi'],esquadria_vidro:['fachadav','porta','janela','vidro','guardacorpo','gradil'],iluminacao:['ilumpub','poste','led'],equipamento_predial:['elevador','esteira','embarque','inspecao'],media_tensao_subestacao:['nobreak','eletrocentro','subest','transf','gerador','linhamt'],
 instalacao_hidrossanitaria:['reservatorio','bomba','fossa','cisterna'],rede_agua_esgoto:['tratam','agua','esgoto'],incendio_spda:['bomba','hidrante','spda','sprinkler','alarme','extintor'],logica_cftv:['fibra','nobreak','patch','cftv','cabeam','telefone','alarme'],balizamento_auxilios:['papi','biruta','farol','rcc'],cerca_alambrado:['cerca','alambrado','concertina','muro','gradil','portao'],paisagismo_grama:['sintet','grama','hidross'],
 edificacao_area:['reforma'],projeto_aeroportuario:['pbzpa','auxvis','helipont','pdir'],projeto_infra:['hidrol','barragem','saneam','sinaliz','pavim','drenag','terrapl','geometr','urban','rodov'],projeto_estrutural:['oae','arrimo','fundproj'],projeto_arquitetura:['paisag','terminal','saude','escola'],projeto_eletrico:['subest','cabproj','spda'],topografia:['batimetria','planialt','georref','aerofoto'],sondagem_ensaio:['spt','rotativa','trado'],sinalizacao_viaria:['horiz','placa','tacha'],sinalizacao_aeroportuaria:['horiz','placa']};
/* serviço auxiliar classificado junto do principal: não prova o principal, a não ser que o edital peça exatamente ele */
const AUX={logica_cftv:/patch ?cord|conector|keystone|espelho|organizador|bandeja|abracadeira|certificac/,instalacao_hidrossanitaria:/^(curva|joelho|tes?\b|luva|registro|adaptador|tubo|bucha|uniao|cap\b|tampa|torneira|boia|conex|flange|escavac)/,media_tensao_subestacao:/protetor|isolador|\bbucha|para.?raio|\bchaves?\b|\bconector|\bterminal|mufla|cruzeta|\bhaste|elos? fus|grampo|\balca|parafuso|suporte|arruela|\bfita|\btampa|eletroduto|\bcabos?\b|\bposte/,base_subbase:/\blastro|\bareia\b|^(transporte|carga|escarific)/,pavimento_concreto:/camada separadora|\blona\b|\bbarras?\b|\bjuntas?\b|\bcura\b|\btelas?\b|serrag|selante/,revestimento_ceramico:/rejunt|rodape|soleira|peitoril|\btento/,balizamento_auxilios:/abrigo metalic|deep base|\bbases? (metalic|rasa)|paine(l|is) de (controle|comando)|\bcabos?\b|transformador(es)? de isol|\bconector|eletroduto|placa de base|\btampas?\b/,
 cbuq:/^(transporte|usinagem|carga)|cimento asfaltico|\bcap 50|aquisicao/,concreto_estrutural:/^(lancamento|transporte|carga|bombeament|adensament|cura\b)|cinta de|verga/,pintura:/^(?!(\S+ ){0,2}pintura\b).*(\bmassa\b|emassament|selador|lixament|fundo (selador|prepar))/,fundacao_estaca:/arrasament|^corte |^solda |prova de carga|mobilizac/,
 estrutura_metalica:/^(pintura|jateament|transporte|corte|solda)/,drenagem_tubo:/escorament|^escavac|^reaterro|^lastro/,alvenaria:/\bvergas?\b|encunha|fixacao de alv|^marcacao/,ponte_oae:/^(transporte|carga|dreno|cantoneira|furacao|ensecadeira|ancoragem)/,laje:/^(escorament|forma)/,cobertura:/^(remoc|retirad)/,poco_tubular:/^(transporte|mobilizac|bombeament|desenvolv|cimentac|analise|laje de)/};
const TIRAR=/^(\[[^\]]*\] )?(remoc|retirad|demolic|desmont|recolocac)/;
/* o que o atestado diz que não inclui não conta como citado */
const semNegado=n=>n.replace(/\b(exceto|exclusive|excluindo|excluid[oa]s?|sem presenca de|nao inclu\w+) (?:e |de |do |da |o |a )?\w+(?: (?:e|de|do|da|ou) \w+)?/g,' ');
const auxiliar=(n,g)=>!!((AUX[g]&&AUX[g].test(n.replace(/^\[[^\]]*\] /,'')))||(g!=='demolicao'&&g!=='supressao_limpeza'&&TIRAR.test(n)));
/* o mesmo serviço aparece em dois grupos conforme a obra */
/* sem isto não há nem semelhança */
const DECIDE=new Set(['sintet','fibra','chiller','jateam','patch','nobreak','elevador','esteira','embarque','inspecao','barragem','tratam']);
const JUNTO={esquadria_vidro:['cerca_alambrado'],cerca_alambrado:['esquadria_vidro','alvenaria'],pavimento_concreto:['calcada_passeio','piso_industrial'],iluminacao:['instalacao_eletrica'],drywall_forro_divisoria:['alvenaria'],media_tensao_subestacao:['instalacao_eletrica','logica_cftv'],equipamento_predial:['outros','instalacao_eletrica'],sinalizacao_viaria:['sinalizacao_aeroportuaria','pintura'],sinalizacao_aeroportuaria:['sinalizacao_viaria','pintura'],projeto_infra:['projeto_arquitetura','geologia_geofisica']};
const especificos=(t,g)=>(PROPRIO[g]||[]).map(k=>[k,t.search(C[k][1])]).filter(x=>x[1]>=0).sort((a,b)=>a[1]-b[1]).map(x=>x[0]);

/* ================= leitura da exigência: quantidade, unidade, diâmetro e palavras ================= */
const UN={'quilometro quadrado':'km²','quilometros quadrados':'km²','km2':'km²','m³xkm':'m³×km','conjunto':'cj','conjuntos':'cj','mes':'mês','meses':'mês','dias':'dia','litro':'L','litros':'L','l/s':'L/s','tr':'TR','tonelada de refrigeracao':'TR','btu':'BTU','btu/h':'BTU','mva':'MVA','mwp':'MWp','mw':'MW','vb':'vb','verba':'vb','m2':'m²','metro quadrado':'m²','metros quadrados':'m²','m3':'m³','metro cubico':'m³','metros cubicos':'m³','metro':'m','metros':'m','ton':'t','tonelada':'t','toneladas':'t','und':'un','unid':'un','unidade':'un','unidades':'un','m3xkm':'m³×km','txkm':'t×km','ponto':'pontos','hora':'h','horas':'h','kva':'kVA','kwp':'kWp','kw':'kW'};
const unid=u=>{ const c0=sem(u).trim(); if(/^(m|t|kg|km|un|cj|h|ha)$/.test(c0)) return c0; const c=c0, s=c.replace(/[.\s]/g,'').replace(/×/g,'x'); return UN[c]||UN[s]||String(u||'').trim(); };
const BASE_UN={L:['m³',.001],MVA:['kVA',1000],MWp:['kWp',1000],MW:['kW',1000],BTU:['TR',1/12000],cj:['un',1],t:['kg',1000],kg:['kg',1],km:['m',1000],m:['m',1],ha:['m²',1e4],'km²':['m²',1e6],'m²':['m²',1]};
const emBase=(q,u)=>{ const b=BASE_UN[u]; return b?[q*b[1],b[0]]:[q,u]; };
const voltar=(q,u)=>{ const b=BASE_UN[u]; return b?q/b[1]:q; };
const RXQ=/(\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+,\d+|\d+\.\d+|\d+)\s*(m[³3]\s*[x×]\s*km|t\s*[x×]\s*km|metros? quadrados?|metros? c[uú]bicos?|quil[oô]metros? quadrados?|km[²2]|m[³3]\/s|m[²2³3]|km|kg|toneladas?|ton|metros?|unidades?|unid|und?|conjuntos?|cj|kva|mva|kwp|mwp|kw|mw|tr|btu(?:\/h)?|l\/s|litros?|ha|horas?|m[eê]s(?:es)?|dias?|pontos?|m|t|h)(?![a-zA-Zà-ú0-9²³/])/gi;
const RXF=/\s(m[²2³3]\s*[x×]\s*km|t\s*[x×]\s*km|km[²2]|m[²2³3]|km|kg|ton|unid|und?|cj|kva|mva|kwp|mwp|kw|tr|l\/s|ha|m[eê]s|m|t|h)\.?\s+(\d[\d.]*(?:,\d+)?)\s*$/i;
const num=s=>{ s=String(s); if(s.includes(',')) return +s.replace(/\./g,'').replace(',','.'); return /^\d{1,3}(\.\d{3})+$/.test(s)?+s.replace(/\./g,''):+s; };
/* o que atrapalha a leitura do número: referência do SINAPI, número por extenso e o percentual depois da quantidade */
const LIMPA=l=>l.replace(/\bAF_ ?\d{2} ?\/ ?\d{4}(?:_\w+)?/gi,' ').replace(/(\d)\s*\([^()\d]{3,90}\)(?=\s*(?:metros?|m[²2³3]|km|kg|quil|tonel|unid|pontos?|litros?|conj|t\b|m\b))/gi,'$1').replace(/(\d)\s+\(?\d{1,3}(?:,\d+)?\s*%\)?(?=\s+\d|[\s.]*$)/g,'$1');
const RX2=/\s\(?(m[²2³3]|km|kg|ton|unid|und?|cj|kva|ha|m|t)\)?\.?\s+(\d[\d.]*,\d{2,4})\s+(\d[\d.]*,\d{2,4})(?:\s+\d{1,3}(?:,\d+)?)?\s*$/i;
function lerExigencia(linha){
 linha=LIMPA(linha); const par=linha.match(RX2); if(par&&num(par[3])>0&&num(par[3])<=num(par[2])) linha=linha.slice(0,par.index)+' '+par[1]+' '+par[3];
 let q=null,u='',a=-1,b=-1,m=linha.match(RXF); RXQ.lastIndex=0;
 if(m){ q=num(m[2]); u=unid(m[1]); a=m.index; b=linha.length; }
 else while((m=RXQ.exec(linha))){ const antes=linha.slice(Math.max(0,m.index-14),m.index); if(/(ø|\bdn|\bd\s*=|di[aâ]m\w*\.?( de)?|fck\s*[=≥>]*|\besp(?:\.|essura)?(?: de)?\s*[=:]?|\be\s*=|\d\s*[x×]|\bh\s*=|\bl\s*=|altura( de)?|largura( de)?)\s*$/i.test(antes)) continue; if(/caminh|bascul|ca[cç]amb/i.test(linha)&&/(basculante|ca[cç]amba|capacidade|caminh[aã]o)( de)?\s*$/i.test(antes)&&num(m[1])<=40&&/^(m³|t)$/.test(unid(m[2]))) continue; q=num(m[1]); u=unid(m[2]); a=m.index; b=RXQ.lastIndex; }
 const txt=(a<0?linha:linha.slice(0,a)+' '+linha.slice(b)).replace(/\b(m[ií]nim[oa]s?( de)?|no m[ií]nimo|pelo menos|quantidade( m[ií]nima)?|qtde?\.?)(?![a-zà-ú])/gi,' ').replace(/^[\s\-–—•*\d.)]+(?=[A-Za-zÀ-ú])/,'').replace(/^(de|do|da) /i,'').replace(/[\s,]*(mais de|acima de|igual ou superior a|superior(es)? a|maior(es)? (que|ou igual a))\s*$/i,'').replace(/[\s\-–—:;,|=≥>(]+$/,'').replace(/\s+/g,' ').trim();
 /* sobrou número no fim, com unidade que não conheço: a tela avisa em vez de responder */
 const fim=q==null&&linha.match(/(\d[\d.,]*)\s*([^\s\d,.;:()]{0,10})[\s.]*$/), duv=!!fim&&num(fim[1])>0&&!/(n[ºo°]|item|lote|nbr|classe|ca|tr|fck|mpa|dn|cat\.?|categoria|tipo|cm-?|rr-?)\s*$/i.test(linha.slice(0,fim.index))&&!/^(mm|cm|mpa|kv|v|anos?|%|ª|º)$/i.test(fim[2]);
 return {txt:txt||linha.trim(),q,u,duv}; }
function diametro(s){
 const m=String(s||'').match(/(?:ø|\bdn|\bd\s*=|di[aâ]m\w*\.?(?:\s*(?:interno|nominal|de|=))*)\s*(\d+(?:[.,]\d+)?)\s*(mm|cm|m\b)?/i); if(!m) return null;
 const v=+(/^\d\.\d{3}$/.test(m[1])?m[1].replace('.',''):m[1].replace(',','.')), u=(m[2]||'').toLowerCase(); return Math.round(u==='mm'?v:u==='cm'?v*10:u==='m'?v*1000:(v<10?v*1000:v)); }
const PARAR=new Set('execucao executado fornecimento instalacao assentamento aplicacao servico servicos construcao obra obras com sem para por das dos nas nos uma tipo inclusive incluindo material materiais area minimo minima quantidade projeto projetos elaboracao novo nova sobre entre conforme similar superior equivalente metro metros unidade'.split(' '));
const singular=w=>w.replace(/(oes|aes)$/,'ao').replace(/eis$/,'el').replace(/ais$/,'al').replace(/([rz])es$/,'$1').replace(/ns$/,'m').replace(/([aeiou])s$/,'$1');
/* nomes diferentes para a mesma coisa contam como a mesma palavra */
const SINO={estacao:'estcao',condicionado:'climat',cabeamento:'logica',bidim:'geotex',luminaria:'ilumin',predio:'edific',predial:'edific',aeroporto:'aerodr',aeroportuario:'aerodr',aeroportuaria:'aerodr'};
const raiz=w=>{ const s=singular(w); return SINO[s]||s.slice(0,6); };
const raizes=s=>[...new Set(sem(s).split(/[^a-z0-9]+/).filter(w=>w.length>3&&!PARAR.has(w)&&!/^\d+$/.test(w)).map(raiz))];
const COMUM=new Set('mais menos quando pontos acumulada acumulado acumulativa somatorio soma obtida obtido basico basicos executivo executivos elaborar gerenciamento coordenacao similares similaridade compativel vias publica publicas publico publicos diversos diversas demais qualquer acima abaixo comum geral gerais completo completa incluso inclusa inclui inclusas exclusive padrao modelo espessura espessuras dimensoes dimensao medidas demaos demao traco preparo manual mecanico mecanica mecanizada betoneira unico unica atestado atestados contrato engenharia tecnica tecnico tecnicos tecnicas profissional empresa capacidade comprovacao experiencia edital lote item itens alternativa aceita volume extensao comprimento largura altura diametro nominal total totais maior igual menor cada mesmo mesma empreendimento pelo pela pelos pelas aquisicao colocacao confeccao montagem utilizando uso perfil classe local regiao municipio cidade estado previsto prevista quantitativo planilha 50% principais demais outros outras ainda etc bem como'.split(' '));
/* 'granalha' em pintura, 'museu' em projeto de arquitetura: se o atestado não cita, não é prova direta */
/* palavras que não diferenciam serviço dentro de cada tipo */
const NEUTRO={cbuq:/^(usinad|quente|betumin|asfalt|capa|rolament|faixa|flexiv|massa|paviment|revestiment)/,drenagem_tubo:/^(armad|concret|pluvi|dren|rede|classe|junta|rigida|elastic|circular|agua|bueiro|simples|tubo|tubul)/,piso_intertravado:/^(bloco|concret|paviment|passeio|calcada|patio|retangul|holand|sextav)/,
 concreto_estrutural:/^(armad|usinad|estrutur|bombe|lancament|adensament|moldad|loco|virad|concret)/,alvenaria:/^(bloco|ceramic|tijolo|vedac|furad|horizont|argamass|assent)/,revestimento_ceramico:/^(placa|esmalt|retific|piso|parede|intern|extern|argamass|extra|revestiment|rejunt)/,
 pintura:/^(parede|intern|extern|tinta|resina|superfic|pintura|teto)/,paisagismo_grama:/^(plantio|muda|esmerald|batatai|fornec)/,drywall_forro_divisoria:/^(acartonad|placa|estrutur|gesso|parede)/,estrutura_metalica:/^(astm|perfil|perfis|soldad|parafus|estrutur|metalic|agua)/,
 balizamento_auxilios:/^(noturn|aerodrom|aeroport|sistema|luminos|icao|equipament|pista|homolog|navegac|auxilio)/,sinalizacao_viaria:/^(sinalizac|horizont|pintura|demarc|faixa|tinta|viari)/,sinalizacao_aeroportuaria:/^(sinalizac|horizont|pintura|demarc|faixa|tinta|pista|aeroport|aerodrom|patio|revitaliz)/,
 terraplenagem_escavacao:/^(material|solo|terra|carga|transport|campo|aberto|escavac|vala)/,terraplenagem_aterro:/^(material|solo|terra|aterro|compact|proctor|normal|modific|corpo|camada|fora|apiloa)/,base_subbase:/^(granul|estabiliz|graduad|camada|execuc|paviment|mistura)/,transporte:/^(caminh|bascul|rodovi|paviment|transport|carga|dmt|local)/,
 edificacao_area:/^(edific|predi|constru|reform|ampliac|publica|utilizac|area)/,topografia:/^(levantament|topograf|cadastr|planialt|terreno)/,meio_fio_sarjeta:/^(concret|moldad|loco|fabricad|guia|reto|trecho)/,armacao_aco:/^(armac|corte|dobra|aco|ferro|estrutur)/,forma_escoramento:/^(madeira|compensad|chapa|forma|estrutur|resinad|plastific)/,
 cobertura:/^(telha|telhament|cobertur|onda|aguas|telhad)/,impermeabilizacao:/^(superfic|impermeab|laje)/,laje:/^(laje|forro|piso|concret|pre|moldad|fabricad)/,cerca_alambrado:/^(tubo|galvaniz|arame|mourao|mouroes|concret|tela|malha)/};
const neutro=(w,g)=>(NEUTRO[g]&&NEUTRO[g].test(w))||(/^projeto_/.test(g)&&/^(edific|instal|predi|detalh|combat|comple|sistem|constru|obra)/.test(w))||(/^instalacao_|^climatiz|^incendio|^logica|^iluminac/.test(g)&&/^(instal|sistem|ponto|predi|edific|rede|equipament)/.test(w));
function qualificadores(txt,g,varios){
 const t=sem(txt), faixas=[], marca=rx=>{ const r=new RegExp(rx.source,'g'); let m; while((m=r.exec(t))){ if(!m[0]){ r.lastIndex++; continue; } const fim=m.index+m[0].length, w=m[0].split(' '); /* numa expressão longa, só as pontas são o nome do serviço; o meio qualifica */ if(w.length>2) faixas.push([m.index,m.index+w[0].length],[fim-w[w.length-1].length,fim]); else faixas.push([m.index,fim]); } }; [g,...(varios||[])].forEach(k=>{ if(temG(k)&&G[k][1]) marca(G[k][1]); }); (PROPRIO[g]||[]).forEach(k=>marca(C[k][1]));
 const orig={}; (String(txt||'').match(/[\p{L}\d]+/gu)||[]).forEach(w=>{ orig[sem(w)]=w.toLowerCase(); }); const vis=new Set();
 return [...t.matchAll(/[a-z0-9]+/g)].filter(m=>m[0].length>3&&!/\d/.test(m[0])&&!PARAR.has(m[0])&&!COMUM.has(m[0])&&!neutro(m[0],g)&&!faixas.some(([a,b])=>m.index<b&&m.index+m[0].length>a)).map(m=>[raiz(m[0]),orig[m[0]]||m[0]]).filter(x=>!vis.has(x[0])&&vis.add(x[0])); }
const secao=n=>{ const m=n.match(/(\d{1,3}(?:,\d+)?) ?mm2/); return m?num(m[1]):null; };
/* tipos que juntam coisas diferentes: sem nenhuma palavra em comum, não é o mesmo serviço */
/* manter, operar, recuperar ou reforçar não é o mesmo que fornecer e instalar */
const NATUREZA=/^(manutenc|operac|recuperac|reforc|restaurac|revitaliz|comissionam|telegest)/;
const MISTO=/^(balizamento|media_tensao|incendio|instalacao_|logica|sondagem|climatiz|drenagem_dispositivo|esquadria|cerca|demolicao|locacao|canteiro|manutencao|outros|operacao|laudo|iluminacao|rede_agua|cobertura|pintura|geologia|ambiental)/;
const linhasDe=t=>{ const L=[]; String(t||'').split(/\n|;(?=\s*[A-Za-zÀ-ú0-9])(?!\s*(?:m[²2³3]?|km|kg|t|ton|un|und|unid|cj|ha)\.?\s+\d[\d.,\s%()]*(?:\n|$))/i).map(x=>x.trim()).filter(Boolean).forEach(x=>{ if(L.length&&/^[^a-zà-ú]*\d[\d.,]*\s*[a-z²³×]{0,5}\.?$/i.test(x)&&x.length<18&&/[a-zà-ú]{4}/i.test(L[L.length-1])&&lerExigencia(L[L.length-1]).q==null) L[L.length-1]+=' '+x; else if(x.length>3) L.push(x); }); return L; };
const potencia=n=>{ const m=[...n.matchAll(/(\d[\d.]*(?:,\d+)?)\s*(kva|kwp|kw|va)\b/g)].map(x=>num(x[1])*(x[2]==='va'?.001:1)); return m.length?Math.max(...m):null; };
/* capacidade escrita na descrição: reservatório em m³ e ar-condicionado em TR */
const maiorDe=L=>L.length?Math.max(...L):null;
const volume=n=>/reservat|cisterna|caixas? d.?agua|tanque|fossa|\btaca\b/.test(n)?maiorDe([...n.matchAll(/(\d[\d.]*(?:,\d+)?)\s*(litros?|lts?|l|m3)\b/g)].map(x=>num(x[1])*(x[2]==='m3'?1:.001))):null;
const refrig=n=>maiorDe([...n.matchAll(/(\d[\d.]*(?:,\d+)?)\s*(btus?|tr)\b/g)].map(x=>num(x[1])/(x[2]==='tr'?1:12000)));
const watts=n=>{ const m=n.match(/(\d[\d.]*(?:,\d+)?)\s*wp?\b/); if(m) return num(m[1]); const k=potencia(n); return k==null?null:k*1000; };
const mpa=n=>{ const m=n.match(/(\d{2,3})\s*mpa/)||n.match(/\bfck\s*[=:>≥]*\s*(\d{2,3})(?![\d.,]*\s*(?:m|cm|kg|t|un)\b)/); return m?+m[1]:null; };

/* ================= dados: certidões no banco; serviços e documentos em arquivos privados do Storage ================= */
const AC={fichas:[],det:{},serv:{},linhas:[],porObra:{},porDoc:{},gerado:'',pronto:false,erro:''}; window.acervoDados=AC;
const empresaId=()=>{ const R=(typeof D!=='undefined'&&D&&D.raw)||{}; const n={}; (R.licitacoes||[]).forEach(l=>{ if(l&&l.empresa_id) n[l.empresa_id]=(n[l.empresa_id]||0)+1; }); return Object.keys(n).sort((a,b)=>n[b]-n[a])[0]||((R.obrigacoes||[])[0]||{}).empresa_id||(typeof PERFIL!=='undefined'&&PERFIL&&PERFIL.empresa_id)||''; };
const daEmpresa=()=>{ const e=empresaId(); return e?'&empresa_id=eq.'+encodeURIComponent(e):''; };
const cabecalho=x=>({apikey:SUPABASE_KEY,Authorization:'Bearer '+sbToken,...(x||{})});
const urlArq=(como,nome)=>SUPABASE_URL+'/storage/v1/object/'+(como?como+'/':'')+'documentos/'+(empresaId()+'/modulos/'+nome).split('/').map(encodeURIComponent).join('/');
async function lerArquivo(nome){ const r=await fetch(urlArq('authenticated',nome)+'?v='+Date.now(),{headers:cabecalho()}); if(!r.ok){ const c=await r.text().catch(()=>''), e=new Error('erro '+r.status); e.falta=r.status===404||/not[ _]?found|does not exist/i.test(c); throw e; } return r.json(); }
async function gravarArquivo(nome,obj){
 const corpo=JSON.stringify(obj); let st='';
 for(const tipo of ['application/json','application/octet-stream','text/plain']){ const r=await fetch(urlArq('',nome),{method:'POST',headers:cabecalho({'x-upsert':'true','Content-Type':tipo}),body:new Blob([corpo],{type:tipo})}); if(r.ok) return true; st=r.status; if(st!==400&&st!==415) break; }
 throw new Error('o arquivo não subiu (erro '+st+')'); }
let carga=null;
async function carregarAcervo(force){
 if(AC.pronto&&!force) return AC; if(carga) return carga;
 carga=(async()=>{
  AC.erro=''; AC.falhou=''; if(force||AC.tentou) MODS_CACHE=null; AC.tentou=true;
  const mods=await carregarMods(); if(!MODS_CACHE) throw new Error('o banco não respondeu');
  const F=((mods.acervo||{}).rows||[]).filter(r=>r&&r.id&&r.obra_id); let j={};
  if(F.length){ try{ j=await lerArquivo('acervo/servicos.json'); }catch(e){ throw new Error(e.falta?'a lista de serviços não está no DASH; use “Atualizar acervo”':'a lista de serviços não carregou ('+e.message+')'); } }
  AC.fichas=F; AC.det=j.detalhes||{}; AC.serv=j.servicos||{}; AC.gerado=j.gerado||'';
  try{ indexar(); }catch(e){ AC.erro='A lista de serviços veio fora do formato ('+e.message+'). Use “Atualizar acervo” e grave o arquivo de novo.'; AC.serv={}; AC.det={}; indexar(); }
  AC.pronto=true; return AC; })();
 try{ return await carga; } finally{ carga=null; } }
function indexar(){
 AC.porObra={}; AC.porDoc={}; AC.linhas=[];
 AC.fichas.forEach(f=>{ (AC.porObra[f.obra_id]=AC.porObra[f.obra_id]||[]).push(f); AC.porDoc[f.doc||f.id]=AC.porDoc[f.doc||f.id]||f; });
 Object.entries(AC.serv).forEach(([o,L])=>L.forEach(s=>{ const m=s[7]||{}, q=s[3]; const nx=semNegado(sem(s[1])); AC.linhas.push({o,g:s[0],d:s[1],n:nx,u:unid(s[2]),q,doc:s[4],p:s[5],i:s[6]||'',m,qe:q==null?null:(m.pct!=null?q*m.pct/100:q),r:new Set(raizes(nx)),dm:diametro(s[1]),kva:potencia(sem(s[1])),vol:volume(sem(s[1])),tr:refrig(sem(s[1])),w:s[0]==='fotovoltaica'?watts(sem(s[1])):null,fck:mpa(sem(s[1])),aux:auxiliar(sem(s[1]),s[0])}); })); }
/* a certidão f comprova o serviço s? devolve [vale, motivo] */
function comprova(f,s,comoFiscal){
 if(f.usar==='nao') return [false,f.motivo||'certidão fora de uso'];
 if(s.m.at&&s.doc!==(f.doc||f.id)) return [false,'registrado em outra certidão'];
 if(!AC.det[f.id]) return [false,'sem os dados de restrição desta certidão'];
 const r=AC.det[f.id].regra||{}, papel=r.papel||[], it=r.itens||[], casa=it.some(x=>s.i===x||s.i.startsWith(x+'.'));
 if(comoFiscal){ if(!papel.includes('fiscalizacao')) return [false,'não atuou como fiscal']; }
 else if(papel.length){
  if(!ESTUDO.test(s.g)&&!papel.includes('execucao')) return [false,papel.includes('fiscalizacao')?'atuou na fiscalização, não na execução':'não atuou na execução'];
  if(/^projeto_/.test(s.g)&&!papel.some(p=>p==='projeto'||p==='coordenacao'||p==='estudo')) return [false,'atuou só na execução']; }
 if(s.m.at) return [true,''];
 if((s.m.x||[]).includes(f.doc||f.id)) return [false,'fora do que o responsável declarou'];
 if(r.alcance==='exceto'&&casa) return [false,'item '+s.i+' excluído desta certidão'];
 if(r.alcance==='somente'&&!casa) return [false,'esta certidão só vale para outros itens'];
 if((r.alcance==='disciplina'||r.alcance==='atividades')&&(r.grupos||[]).length&&!r.grupos.includes(s.g)) return [false,'fora do que a certidão registra'];
 return [true,'']; }
const pagina=(f,s)=>{ if(!s.p) return ''; const d=f.doc||f.id; if(s.doc===d) return 'pág. '+s.p; const o=AC.porDoc[s.doc]; return 'pág. '+s.p+(o?' do arquivo da '+o.tipo+' '+o.numero:''); };

/* ================= conferência de uma exigência ================= */
const SEL={ok:['Atende','ac-ok'],soma:['Atende somando','ac-at'],par:['Só por semelhança','ac-at'],conf:['Conferir no original','ac-at'],nid:['Escolha o tipo de serviço','ac-at'],nao:['Não atende','ac-ru']};
const ORDEM=['ok','soma','conf','par','nid','nao'];
/* formato da peça (80x80), quando o edital o fixa */
const formato=n=>{ const m=n.match(/(\d+(?:[.,]\d+)?) ?(?:cm|m)? ?x ?(\d+(?:[.,]\d+)?)(?! ?\d* ?km)/); if(!m) return ''; return [m[1],m[2]].map(v=>{ v=+v.replace(',','.'); return Math.round(v<3?v*100:v); }).sort((a,b)=>a-b).join('x'); };
const massa=(x,g,ub)=>{ if(g!=='cbuq') return null; const [q,u]=emBase(x.s.qe,x.s.u); return ub==='kg'&&u==='m³'?q*2400:ub==='m³'&&u==='kg'?q/2400:null; };
/* unidades que dá para converter pelo projeto; em projeto e estudo, a contagem também serve de indício */
const CABE={'m²':{'m³':20,m:30,kg:.2},'m³':{'m²':1,m:10,kg:.001},m:{'m²':3.5,'m³':50,kg:.5},kg:{'m³':8000,'m²':100,m:500}};
const cabe=(x,qb,ub)=>{ const [q,u]=emBase(x.s.qe,x.s.u), f=(CABE[ub]||{})[u]; return f==null||q*f>=qb; };
const mede=(u,g)=>/^(m|m²|m³|kg|t|km|ha|km²)$/.test(u)||(ESTUDO.test(g)&&/^(un|cj)$/.test(u));
/* 'tubo de concreto ou PEAD': os dois nomes ligados por 'ou' são alternativas, basta um */
function alternativas(t,Q){ const pos=Q.map(k=>[k,t.search(C[k][1])]), A=[]; for(const m of t.matchAll(/\bou\b/g)){ const a=pos.filter(x=>x[1]<m.index).sort((x,y)=>y[1]-x[1])[0], b=pos.filter(x=>x[1]>m.index).sort((x,y)=>x[1]-y[1])[0]; if(!a||!b||m.index-a[1]>45||b[1]-m.index>45) continue; const g=A.find(x=>x.includes(a[0])||x.includes(b[0])); if(g) g.push(a[0],b[0]); else A.push([a[0],b[0]]); } return A; }
/* exigência com tipos alternativos ('muro ou alvenaria'): confere cada um e fica com o melhor */
function buscar(ex,op){
 const r=buscarTipo(ex,op), t=sem(ex.txt); if((op&&op.grupo&&temG(op.grupo))||r.gs.length<2||r.g==='demolicao'||!/\bou\b/.test(t)) return r;
 const nota=x=>ORDEM.indexOf(x.emp.st)*2+ORDEM.indexOf(x.prof[0]?x.prof[0].st:'nao'); let melhor=r;
 r.gs.slice(0,4).forEach(g=>{ if(g===r.g||nota(melhor)===0||(r.g==='fiscalizacao_gerenciamento'&&!(/^projeto_/.test(g)&&/elaborac/.test(t)))) return; const a=buscarTipo(ex,{...(op||{}),grupo:g,varios:r.gs}); if(nota(a)<nota(melhor)) melhor=a; });
 return melhor; }
function buscarTipo(ex,op){
 op=op||{}; const t=sem(ex.txt), gs=gruposDe(ex.txt), g=(op.grupo&&temG(op.grupo)?op.grupo:'')||(/×km$/.test(ex.u)||/^transporte/.test(t)?'transporte':gs[0])||'', T=raizes(ex.txt), fisc=g==='fiscalizacao_gerenciamento', Q=especificos(t,g), dm=diametro(ex.txt), fck=mpa(t), fmt=g==='revestimento_ceramico'?formato(t):'', junto=JUNTO[g]||[], pedeAux=auxiliar(t,g), X=qualificadores(ex.txt,g,op.varios), ALT=alternativas(t,Q), unicoAt=/unic[oa]s? (atestado|servico|contrato|projeto|obra|certidao)|mesm[oa] (atestado|contrato|obra)|sem somator|vedad\w* .{0,24}som/.test(t), sec=g==='instalacao_eletrica'?secao(t):null;
 const [qb,ub]=ex.q!=null?emBase(ex.q,ex.u):[null,''], pot=/^k(VA|W|Wp)$/.test(ub), potEx=pot?null:potencia(t), volUn=ub==='m³'&&/reservat|cisterna|caixas? d.?agua/.test(t), volEx=volUn?null:volume(t), A=[];
 AC.linhas.forEach(s=>{
  const mesmo=!!g&&(s.g===g||(junto.includes(s.g)&&Q.length>0&&Q.every(k=>C[k][1].test(s.n))&&(s.g!=='pintura'||/sinaliz|demarca/.test(s.n)))), hit=T.length?T.filter(w=>s.r.has(w)).length/T.length:0, pf=fisc&&!mesmo&&(gs.includes(s.g)||(T.length>1&&hit>=.5));
  if(!mesmo&&!pf){ if(g){ if(T.length<2||hit<.75||ESTUDO.test(s.g)!==ESTUDO.test(g)) return; } else if(!T.length||hit<.6) return; }
  /* dir: comprova; conf: comprova, mas há o que conferir; par: parecido; fam: mesmo tipo, sem o que o edital pede */
  let v='dir', nota='';
  const falta=mesmo?Q.filter(k=>!C[k][1].test(s.n)&&!ALT.some(p=>p.includes(k)&&p.some(x=>C[x][1].test(s.n)))):[];
  if(!mesmo&&!pf){ v=!g&&hit===1&&T.length>2?'conf':'par'; nota=g?'classificado em '+nomeG(s.g).toLowerCase():'tipo de serviço não reconhecido na exigência'; }
  else if(falta.length){ nota='não cita '+falta.map(k=>C[k][0]).join(' nem '); v=falta.some(k=>DECIDE.has(k))||(falta.includes(Q[0])&&(hit<.34||MISTO.test(g))&&g!=='projeto_arquitetura')?'fam':'par'; }
  else if(mesmo&&fisc&&T.length>1&&hit<.34){ v='fam'; nota='outro tipo de fiscalização'; }
  else if(s.aux&&!pedeAux){ v='par'; nota='serviço auxiliar'; }
  else if(g==='sinalizacao_viaria'&&s.g==='sinalizacao_aeroportuaria'&&/viari|urban|rodov|transit|\bvias?\b/.test(t)){ v='par'; nota='é sinalização de pista de aeródromo'; }
  else if(g==='sinalizacao_aeroportuaria'&&s.g!==g){ v='par'; nota='é sinalização viária ou predial'; }
  else if(dm&&s.dm!==dm){ v=s.dm&&s.dm<dm?'fam':'par'; nota=s.dm?'diâmetro '+(s.dm>dm?'maior':'menor')+' ('+N(s.dm)+' mm)':'não diz o diâmetro'; }
  else if(mesmo&&potEx&&!(s.kva>=potEx)){ v=s.kva==null?'conf':'fam'; nota=s.kva==null?'não diz a potência':'potência menor ('+N(s.kva)+' kVA)'; }
  else if(mesmo&&volEx&&!(s.vol>=volEx)){ v=s.vol==null?'conf':'fam'; nota=s.vol==null?'não diz a capacidade':'capacidade menor ('+N(s.vol*1000)+' L)'; }
  else if(fmt&&mesmo&&formato(s.n)!==fmt){ const o=formato(s.n); v=o?'par':'conf'; nota=o?'formato '+o:'não diz o formato '+fmt; }
  else if(fck&&s.fck&&s.fck<fck){ v='par'; nota='concreto de '+s.fck+' MPa, abaixo dos '+fck+' pedidos'; }
  else if(mesmo&&X.length&&MISTO.test(g)&&!Q.length&&!X.some(x=>s.r.has(x[0]))){ v='fam'; nota='não cita '+X.slice(0,3).map(x=>x[1]).join(', '); }
  else if(s.m.duv||s.m.at||s.m.ob){ v='conf'; nota=s.m.duv||(s.m.ob?'é o objeto da obra, não um item da planilha':'está na certidão, não na planilha do atestado'); }
  else if(g==='edificacao_area'&&mesmo&&/constru/.test(t)&&!/reform|ampliac|moderniz/.test(t)&&/reform|moderniz/.test(s.n)&&!/constru/.test(s.n)){ v='conf'; nota='é reforma; o edital pede construção'; }
  else if(sec&&mesmo&&!secao(s.n)){ v='conf'; nota='não diz a seção do cabo'; }
  else if(sec&&mesmo&&secao(s.n)<sec){ v='fam'; nota='cabo de seção menor ('+N(secao(s.n),1)+' mm²)'; }
  else if(mesmo&&X.length){ const fora=X.filter(x=>!s.r.has(x[0])), h=1-fora.length/X.length; if(h<.5||(g==='demolicao'&&h<1)||fora.some(x=>NATUREZA.test(sem(x[1])))){ if(fora.some(x=>NATUREZA.test(sem(x[1])))) fora.sort((a,b)=>NATUREZA.test(sem(b[1]))-NATUREZA.test(sem(a[1]))); nota='o atestado não cita '+fora.slice(0,3).map(x=>x[1]).join(', '); v=!h&&MISTO.test(g)&&!Q.length?'fam':'conf'; } }
  let [q,u]=s.qe!=null?emBase(s.qe,s.u):[null,s.u], mostra='';
  if(pot&&u!==ub&&s.kva!=null){ q=s.kva; u=ub; mostra=N(s.kva)+' '+ub; }
  if(pot&&s.g==='fotovoltaica'&&s.w&&s.qe!=null&&/^(un|cj)$/.test(s.u)){ q=s.qe*s.w/1000; u=ub; mostra=N(q,1)+' '+ub; if(v==='dir') v='conf'; nota='calculado: '+N(s.qe)+' × '+N(s.w)+' W'; }
  if(volUn&&u!==ub&&s.vol!=null){ q=s.vol; u=ub; mostra=N(s.vol*1000)+' L'; }
  if(ub==='TR'&&u!==ub&&s.tr!=null&&s.qe!=null&&/^(un|cj)$/.test(s.u)){ q=s.qe*s.tr; u=ub; mostra=N(q,0)+' TR'; if(v==='dir') v='conf'; nota='calculado: '+N(s.qe)+' × '+N(s.tr*12000,0)+' BTU'; }
  const unOk=!ub||u===ub; A.push({s,v,nota,q:unOk?q:null,unOk,hit,pf,mostra}); });
 const fs=AC.fichas.filter(f=>f.status!=='Superada'&&(!op.publico||f.contratante_tipo==='Público')&&(op.parcial!==false||f.status!=='Parcial')), usa=new Set(fs);
 const lado=quais=>{ const L=[]; A.forEach(a=>(AC.porObra[a.s.o]||[]).forEach(f=>{ if(!usa.has(f)||!quais(f)||(a.s.m.at&&a.s.doc!==(f.doc||f.id))) return; const [vale,por]=comprova(f,a.s,a.pf); L.push({...a,f,vale,por}); })); return L; };
 const pu=x=>{ const k=UNPREF.indexOf(x.s.u); return k<0?9:k; }, basta=x=>x.q!=null&&x.q>=qb, maior=qb==null?(a,b)=>b.hit-a.hit||pu(a)-pu(b)||(b.q||0)-(a.q||0):(a,b)=>basta(b)-basta(a)||(basta(a)?b.hit-a.hit:0)||(b.q||0)-(a.q||0)||b.hit-a.hit;
 /* a mesma linha em duas certidões conta uma vez; obras do mesmo sítio não se somam */
 const somar=(L,cheio)=>{ const S={}; L.forEach(x=>{ const o=(S[x.f.sitio||x.s.o]=S[x.f.sitio||x.s.o]||{}), l=(o[x.s.o]=o[x.s.o]||{}); l[(cheio?x.s.n.slice(0,40)+x.s.i:x.s.n.replace(/^\[[^\]]*\] ?/,'').replace(/^.{0,120}?: /,'').slice(0,34))+'|'+x.q]=x.q||0; }); return Object.values(S).reduce((t2,o)=>t2+Math.max(...Object.values(o).map(l=>Object.values(l).reduce((a,b)=>a+b,0))),0); };
 const unico=L=>{ const v=new Set(); return L.filter(x=>{ const k=x.s.o+x.s.i+x.s.p+x.s.d; if(v.has(k)) return false; v.add(k); return true; }); };
 const julga=L=>{
  const V=L.filter(x=>x.vale&&x.unOk).sort(maior), so=k=>V.filter(x=>x.v===k), bons=so('dir'), conf=so('conf'), par=so('par'), fam=so('fam'), tot=pot||volUn?(bons[0]||{}).q||0:somar(bons), totC=pot||volUn||qb==null?tot:somar(bons,true), cobre=X=>qb==null?X.length>0:X.some(x=>x.q>=qb), acha=X=>X.find(x=>qb==null||x.q>=qb);
  let st=cobre(bons)?'ok':qb!=null&&tot>=qb?(unicoAt?'conf':'soma'):qb!=null&&totC>=qb?'conf':cobre(conf)||(qb!=null&&conf.length&&!pot&&!volUn&&somar([...bons,...conf])>=qb)?'conf':cobre(par)?'par':'nao';
  /* o serviço existe, mas medido em outra unidade: não é 'não atende', é conferir a conversão */
  const out=(st==='nao'||st==='par')&&qb!=null?unico(L.filter(x=>x.vale&&!x.unOk&&(x.v==='dir'||x.v==='conf')&&x.s.qe!=null&&mede(ub,g)&&mede(x.s.u,g)&&x.hit>=.3).map(x=>{ const m=massa(x,g,ub); return {...x,eqv:m,nota:m!=null?'medido em '+x.s.u+': dá cerca de '+N(ub==='kg'?m/1000:m,0)+' '+(ub==='kg'?'t':ub)+' a 2,4 t/m³':'medido em '+x.s.u+'; o edital pede em '+(ub==='kg'?'t':ub)+' (converter pelo projeto)'}; }).filter(x=>x.eqv==null?cabe(x,qb,ub):x.eqv>=qb).sort((a,b)=>b.hit-a.hit||(b.v==='dir')-(a.v==='dir')||(b.s.qe||0)-(a.s.qe||0))).slice(0,3):[];
  if(out.length){ st='conf'; conf.unshift(...out); }
  return {st,bons:unico(bons),conf:unico(conf),par:unico(par),fam:unico(fam),tot,falta:st==='nao'&&qb!=null?qb-tot:null,prova:{ok:bons[0],soma:bons[0],conf:out[0]||acha(conf)||(bons[0]&&tot>=qb&&unicoAt?{...bons[0],nota:'só somando atestados, e o edital pede em um único'}:bons[0]&&totC>=qb?{...bons[0],nota:'só somando linhas que se repetem no atestado'}:conf[0]),par:acha(par),nao:bons[0]}[st]||null}; };
 const emp=julga(lado(f=>f.rota)), P={}; lado(f=>f.profissional).forEach(x=>(P[x.f.profissional]=P[x.f.profissional]||[]).push(x));
 const prof=Object.entries(P).map(([n,L])=>({n,form:L[0].f.formacao||'',...julga(L)})).filter(x=>x.st!=='nao'||x.bons.length).sort((a,b)=>ORDEM.indexOf(a.st)-ORDEM.indexOf(b.st)||((b.prova&&b.prova.q)||0)-((a.prova&&a.prova.q)||0));
 const nega=unico(lado(()=>true).filter(x=>!x.vale&&(x.v==='dir'||x.v==='conf')&&x.unOk).sort(maior)).slice(0,30);
 if(!g&&emp.st==='nao') emp.st='nid';
 if(ex.duv) [emp,...prof].forEach(x=>{ if(x.st==='ok'||x.st==='soma'){ x.st='conf'; x.prova=x.prova&&{...x.prova,nota:'quantidade do edital não lida: confira'}; } });
 return {ex,g,gs,qb,ub,emp,prof,nega,outraUn:unico(lado(f=>f.rota).filter(a=>(a.v==='dir'||a.v==='conf')&&a.vale&&!a.unOk).sort((a,b)=>(b.s.qe||0)-(a.s.qe||0))).slice(0,4)}; }
const conferirTexto=(txt,ops,grupos)=>linhasDe(txt).map((l,k)=>buscar(lerExigencia(l),{...ops,grupo:(grupos||{})[k]}));
const piorLado=r=>ORDEM[Math.max(ORDEM.indexOf(r.emp.st),ORDEM.indexOf(r.prof[0]?r.prof[0].st:r.g?'nao':'nid'))];
const contar=R=>{ const c={ok:0,meio:0,nao:0}; R.forEach(r=>{ const p=piorLado(r); c[p==='ok'||p==='nao'?p:'meio']++; }); return c; };
const cert=f=>[f.tipo,f.numero].filter(Boolean).join(' ');
const textoResumo=R=>R.map(r=>{ const l=(n,j)=>n+': '+SEL[j?j.st:r.g?'nao':'nid'][0]+(j&&j.prova?' ('+(j.prova.mostra||N(j.prova.s.qe)+' '+j.prova.s.u)+', '+cert(j.prova.f)+(j.prova.f.profissional&&n!=='Empresa'?', '+j.prova.f.profissional:'')+', '+pagina(j.prova.f,j.prova.s)+')':''); return '• '+r.ex.txt+(r.ex.q!=null?', exige '+N(r.ex.q)+' '+r.ex.u:'')+'\n   '+l('Empresa',r.emp)+'\n   '+l('Profissional',r.prof[0]); }).join('\n');

/* ================= estilo ================= */
const CSS=`
#ac-painel,#ac-gav,.ac-tri,.ac-faixa,#mod-lista.ac-host{--ac-nv:#0A1428;--ac-tx:#33415C;--ac-ap:#5B6577;--ac-li:#E3E8F0;--ac-fd:#F6F8FB;color:var(--ac-nv);font-size:14px;line-height:1.45}
.ac-box{background:#fff;border:1px solid var(--ac-li);border-radius:14px;padding:18px;margin:0 0 14px}
.ac-abas{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:0 0 14px}
.ac-abas button,.ac-op button{font:inherit;font-weight:700;font-size:13.5px;border:1px solid #CBD5E1;background:#fff;color:var(--ac-nv);border-radius:10px;padding:8px 14px;min-height:40px;cursor:pointer}
.ac-abas button:hover,.ac-op button:hover{border-color:#F59E0B}
.ac-abas button[aria-selected=true]{background:#F59E0B;border-color:#F59E0B;color:#0A1428}
.ac-abas .ac-dir{margin-left:auto}
.ac-op{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:10px}
.ac-op label{display:inline-flex;gap:7px;align-items:center;font-size:13px;color:var(--ac-tx);cursor:pointer;min-height:36px;padding-right:6px}
.ac-op input[type=checkbox]{width:18px;height:18px;accent-color:#B45309;margin:0}
.ac-op button.ac-pri{background:#0A1428;border-color:#0A1428;color:#fff}
#ac-painel textarea,.ac-tri textarea{width:100%;box-sizing:border-box;border:1px solid #94A3B8!important;border-radius:10px;padding:12px;font:inherit;font-size:15px;line-height:1.5;color:var(--ac-nv);background:#fff!important;resize:vertical;min-height:132px}
#ac-painel :focus-visible,.ac-tri :focus-visible,#ac-gav :focus-visible,.ac-faixa :focus-visible,.ac-tab tr:focus-visible{outline:3px solid rgba(245,158,11,.6);outline-offset:1px}
#ac-gav aside:focus-visible{outline:0}
.ac-l{display:block;font-weight:700;font-size:15px;margin:0 0 6px}
.ac-d{color:var(--ac-ap);font-size:13px;margin:0}
.ac-res{display:flex;gap:8px 20px;flex-wrap:wrap;align-items:center;margin:0 0 12px;font-size:14.5px;background:#fff;color:#33415C;border:1px solid var(--ac-li);border-radius:12px;padding:10px 16px}
.ac-res b{font-size:21px;font-variant-numeric:tabular-nums}
.ac-res .ac-op{margin:0 0 0 auto}
.ac-selo{display:inline-block;font-size:12px;font-weight:800;border-radius:99px;padding:3px 10px;white-space:nowrap;border:1px solid transparent}
.ac-ok{background:#DCFCE7;color:#14532D;border-color:#86EFAC}.ac-at{background:#FEF3C7;color:#78350F;border-color:#FCD34D}.ac-ru{background:#FEE2E2;color:#7F1D1D;border-color:#FCA5A5}.ac-ne{background:#EEF1F6;color:#33415C;border-color:#D5DCE8}
.ac-chip{display:inline-block;font-size:12px;font-weight:600;color:#33415C;background:#EEF1F6;border-radius:6px;padding:2px 7px;margin:2px 4px 0 0;white-space:nowrap}
.ac-chip.ac-pub{background:#DBEAFE;color:#1E3A8A}.ac-chip.ac-av{background:#FEF3C7;color:#78350F}
.ac-exi{border:1px solid var(--ac-li);border-radius:12px;margin:0 0 8px;background:#fff;overflow:hidden}
.ac-exi.ac-aberta{border-color:#F59E0B}
.ac-cab{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr) minmax(0,1fr) 20px;gap:16px;padding:13px 16px;cursor:pointer;align-items:start;width:100%;border:0;background:none;font:inherit;text-align:left;color:inherit}
.ac-cab:hover{background:#FFF8EB}
.ac-cab h4{margin:0;font-size:15px;font-weight:700;line-height:1.35;overflow-wrap:anywhere;color:var(--ac-nv)}
.ac-cab small{display:block;color:var(--ac-ap);font-size:13px;margin-top:3px;overflow-wrap:anywhere}
.ac-cab>i{font-style:normal;color:#5B6577;text-align:right}
.ac-rot{font-size:12px;font-weight:700;color:var(--ac-ap);display:block;margin-bottom:4px}
.ac-q{font-weight:800;font-variant-numeric:tabular-nums;color:var(--ac-nv,#0A1428)}
.ac-corpo{border-top:1px solid var(--ac-li);padding:16px;background:var(--ac-fd);display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}
.ac-corpo h5{margin:0 0 7px;font-size:14px;font-weight:800;color:var(--ac-nv)}
.ac-corpo>div{min-width:0}.ac-corpo .ac-tudo{grid-column:1/-1}
.ac-corpo summary{cursor:pointer;min-height:32px;color:var(--ac-tx);font-size:13px;font-weight:700}
.ac-it{display:grid;grid-template-columns:112px minmax(0,1fr);gap:12px;padding:9px 11px;border:1px solid var(--ac-li);border-radius:9px;background:#fff;margin:0 0 6px;cursor:pointer;width:100%;font:inherit;text-align:left;color:inherit}
.ac-it:hover{border-color:#F59E0B}
.ac-it .ac-q{text-align:right}
.ac-it p{margin:0;font-size:13.5px;color:var(--ac-nv);overflow-wrap:anywhere}
.ac-it small{color:var(--ac-ap);font-size:12.5px;display:block;margin-top:2px;overflow-wrap:anywhere}
.ac-filtros{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px;margin:0 0 12px}.ac-filtros input{grid-column:span 2}
.ac-filtros input,.ac-filtros select,.ac-sel{border:1px solid #94A3B8!important;border-radius:10px;height:42px;padding:0 10px;font:inherit;font-size:14px;color:var(--ac-nv);background:#fff!important;min-width:0;width:100%;box-sizing:border-box}
.ac-sel{height:36px;width:auto;max-width:100%;font-size:13px}
#mod-busca,#mod-filtro{border:1px solid #94A3B8!important;background:#fff!important;border-radius:10px!important;min-height:42px}
#view-modulo .panel,#setor-corpo .setor-pend{background:#fff!important}
.ac-rolo{overflow:auto;max-height:72vh;border:1px solid var(--ac-li);border-radius:12px;background:#fff}
.ac-tab{width:100%;border-collapse:collapse;font-size:13.5px;color:var(--ac-nv)}
.ac-tab th{position:sticky;top:0;z-index:1;background:#0A1428!important;color:#fff!important;text-align:left;font-size:12.5px;font-weight:700;padding:10px 12px;white-space:nowrap}
.ac-tab td{border-top:1px solid var(--ac-li);padding:10px 12px;vertical-align:top;overflow-wrap:anywhere}
.ac-tab td.ac-n,.ac-tab th.ac-n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.ac-tab td.ac-c{white-space:nowrap}
.ac-tab .ac-t{font-weight:700;font-size:14.5px;line-height:1.35;display:block}
.ac-tab .ac-s{color:var(--ac-ap);font-size:13px;display:block;margin-top:2px}
.ac-tab tr.ac-go{cursor:pointer}.ac-tab tr.ac-go:hover td{background:#FFF8EB}
.ac-tab tr.ac-sub td{background:#EEF1F6;font-weight:800;padding:7px 12px}
.ac-tab tr.ac-marca td{background:#FFF3D6}
.ac-tp{display:inline-block;min-width:44px;font-size:12px;font-weight:800;border-radius:7px;padding:4px 8px;text-align:center;background:#0A1428;color:#fff}.ac-tp.ac-cao{background:#B45309}.ac-tp.ac-ate{background:#5B6577}
.ac-grade{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px}
.ac-pes{border:1px solid var(--ac-li);border-radius:12px;padding:15px;background:#fff;cursor:pointer;font:inherit;text-align:left;color:inherit;width:100%;display:block}
.ac-pes:hover{border-color:#F59E0B}.ac-pes h4{margin:0;font-size:15.5px;line-height:1.3;color:var(--ac-nv)}
.ac-pes ul{margin:10px 0 0;padding:0;list-style:none}
.ac-pes li{display:flex;justify-content:space-between;gap:10px;font-size:13px;padding:4px 0;border-top:1px solid #EEF1F6}.ac-pes li b{white-space:nowrap;font-variant-numeric:tabular-nums}
.ac-vazio{border:1px dashed #CBD5E1;border-radius:12px;padding:24px;text-align:center;color:var(--ac-ap,#5B6577);background:#fff;font-size:14px}.ac-vazio b{display:block;color:#0A1428;font-size:16px;margin-bottom:4px}
#ac-gav{position:fixed;inset:0;z-index:9500;display:none}#ac-gav.on{display:block}
#ac-gav .ac-fundo{position:absolute;inset:0;background:rgba(10,20,40,.45)}
#ac-gav aside{position:absolute;top:0;right:0;bottom:0;width:min(760px,100%);background:#fff;overflow:auto;padding:24px;box-sizing:border-box;box-shadow:-12px 0 36px rgba(10,20,40,.2)}
#ac-gav h3{margin:0 48px 4px 0;font-size:20px;line-height:1.3;color:var(--ac-nv)}#ac-gav h4{margin:22px 0 7px;font-size:15px;color:var(--ac-nv)}
.ac-x{position:absolute;top:16px;right:16px;width:44px;height:44px;border-radius:10px;border:1px solid var(--ac-li);background:#fff;font-size:16px;cursor:pointer;color:var(--ac-nv)}
.ac-fatos{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 20px;margin:14px 0 0}
.ac-fatos div{border-top:1px solid var(--ac-li);padding:9px 0;min-width:0}.ac-fatos small{display:block;color:var(--ac-ap);font-size:12.5px}.ac-fatos b{font-weight:600;overflow-wrap:anywhere}
.ac-aviso{background:#FEF3C7;border:1px solid #FCD34D;border-radius:10px;padding:11px 14px;margin:12px 0 0;color:#5A2A07;font-size:13.5px;overflow-wrap:anywhere}
.ac-cam{background:var(--ac-fd,#F6F8FB);border:1px solid var(--ac-li,#E3E8F0);border-radius:10px;padding:10px 12px;font-size:13px;overflow-wrap:anywhere;margin:0 0 8px}
.ac-faixa{display:flex;gap:7px;flex-wrap:wrap;margin:0 0 12px}
.ac-faixa button{font:inherit;font-size:13px;font-weight:700;color:#0A1428;background:#fff;border:1px solid #CBD5E1;border-radius:99px;padding:7px 14px;min-height:38px;cursor:pointer;display:inline-flex;gap:7px;align-items:center}
.ac-faixa button:hover{border-color:#F59E0B}
.ac-faixa button[aria-pressed=true]{background:#F59E0B;border-color:#F59E0B;color:#0A1428}.ac-faixa button.ac-v{border-color:#FCA5A5;color:#991B1B}.ac-faixa i{width:9px;height:9px;border-radius:50%;display:inline-block}
.ac-nota{color:var(--ac-ap);font-size:13px;margin-top:3px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.ac-sit{display:inline-flex;gap:7px;align-items:center;font-weight:700;font-size:13px;white-space:nowrap}.ac-sit i{width:9px;height:9px;border-radius:50%;flex:none}
.hub-grupo .setor-hub-grid{grid-template-columns:repeat(auto-fill,minmax(270px,1fr))!important;gap:10px!important}
.hub-grupo .sq-card{display:grid!important;grid-template-columns:38px minmax(0,1fr);column-gap:12px;row-gap:1px;align-content:center;min-height:72px!important;aspect-ratio:auto!important;height:auto!important;padding:13px 14px!important;border-radius:12px!important}
.hub-grupo .sq-card .sq-top{display:contents!important}
.hub-grupo .sq-card .sq-top>span:first-child{grid-column:1;grid-row:1/span 3;align-self:center}
.hub-grupo .sq-card .sq-tit{grid-column:2;grid-row:1;font-weight:700!important;font-size:15px!important;line-height:1.3!important;margin:0!important;color:#0A1428!important}
.hub-grupo .sq-card .sq-sub{grid-column:2;grid-row:2;font-size:13px!important;line-height:1.35!important;margin:0!important;color:#5B6577!important}
.hub-grupo .sq-card .sq-top>.tag,.hub-grupo .sq-card .sq-foot{display:none!important}
.hub-grupo .sq-card.ac-venc .sq-sub{color:#B91C1C!important;font-weight:700}
.hub-grupo .sq-card:focus-visible{outline:3px solid rgba(245,158,11,.6);outline-offset:1px}
.ja-campo.ac-longo{display:block!important}.ja-campo.ac-longo b{display:block;text-align:left!important;margin-top:4px;font-weight:500;line-height:1.5;max-width:none!important}
@media(max-width:900px){.ac-cab{grid-template-columns:minmax(0,1fr) 20px;gap:10px}.ac-cab>div{grid-column:1}.ac-cab>i{grid-column:2;grid-row:1}.ac-corpo{grid-template-columns:minmax(0,1fr)}.ac-filtros{grid-template-columns:repeat(2,minmax(0,1fr))}.ac-filtros input{grid-column:1/-1}}
@media(max-width:640px){.ac-box{padding:14px}.ac-fatos{grid-template-columns:minmax(0,1fr)}.ac-it{grid-template-columns:minmax(0,1fr);gap:2px}.ac-it .ac-q{text-align:left}#ac-gav aside{padding:18px 16px 90px}.ac-abas .ac-dir{margin-left:0}.ac-res .ac-op{margin:0}
 .ac-abas button,.ac-op button,.ac-faixa button,.ac-sel,.ac-filtros input,.ac-filtros select{min-height:44px}
 .ac-empilha thead{display:none}.ac-empilha,.ac-empilha tbody,.ac-empilha tr,.ac-empilha td{display:block;width:auto}.ac-empilha tr{border-top:1px solid var(--ac-li);padding:10px 12px}.ac-empilha tr:first-child{border-top:0}.ac-empilha td,.ac-empilha td.ac-n{border:0;padding:2px 0;text-align:left;white-space:normal}.ac-empilha td[data-r]:not(:empty)::before{content:attr(data-r) ': ';color:var(--ac-ap);font-weight:500}.ac-empilha tr.ac-sub{padding:0}.ac-empilha tr.ac-sub td{padding:7px 12px}}
@media(prefers-reduced-motion:no-preference){.ac-tab tr.ac-go td,.ac-cab,.ac-it,.ac-pes,.ac-faixa button,.ac-abas button{transition:background-color .12s ease,border-color .12s ease}}
@media print{#ac-gav,.ac-abas,.ac-op{display:none!important}}`;
if(!$i('ac-css')){ const s=document.createElement('style'); s.id='ac-css'; s.textContent=CSS; document.head.appendChild(s); }

/* ================= pedaços de tela ================= */
const selo=st=>`<span class="ac-selo ${SEL[st][1]}">${SEL[st][0]}</span>`;
const corStatus=f=>f.status==='Vigente'?'ac-ok':f.status==='Parcial'?'ac-at':f.status==='Superada'?'ac-ne':'ac-ru';
const publico=f=>`<span class="ac-chip ${f.contratante_tipo==='Público'?'ac-pub':''}">${f.contratante_tipo?'contratante '+E(f.contratante_tipo.toLowerCase()):'contratante não identificado'}</span>`;
const aviso=t=>`<span class="ac-chip ac-av">${E(t)}</span>`;
const opcoes=(v,L)=>L.map(([k,t])=>`<option value="${E(k)}" ${k===v?'selected':''}>${E(t)}</option>`).join('');
const copiar=async(t,bt)=>{ try{ await navigator.clipboard.writeText(t); }catch(e){ const x=document.createElement('textarea'); x.value=t; document.body.appendChild(x); x.select(); document.execCommand('copy'); x.remove(); } if(bt){ const o=bt.textContent; bt.textContent='Copiado'; setTimeout(()=>{ bt.textContent=o; },1500); } };
/* linha de planilha clicável também pelo teclado */
const ligaLinhas=(raiz,sel,fn)=>raiz.querySelectorAll(sel).forEach(t=>{ t.onclick=()=>fn(t); if(t.tagName==='TR'){ t.tabIndex=0; t.onkeydown=e=>{ if(e.key==='Enter'){ e.preventDefault(); fn(t); } }; } });
const liga=raiz=>ligaLinhas(raiz,'[data-f]',t=>abrirFicha(t.dataset.f,t.dataset.r));
const tipoSelo=f=>`<span class="ac-tp ${f.tipo==='CAO'?'ac-cao':f.tipo==='Atestado'?'ac-ate':''}">${E(String(f.tipo).split('-')[0]==='CAT'?'CAT':f.tipo)}</span>`;
const tabelaFichas=L=>`<div class="ac-rolo"><table class="ac-tab ac-empilha"><thead><tr><th>Tipo</th><th>Obra</th><th>Titular</th><th>Certidão</th><th>Situação</th></tr></thead><tbody>${L.map(f=>`<tr class="ac-go" data-f="${E(f.id)}"><td>${tipoSelo(f)}</td><td><span class="ac-t">${E(f.obra)}</span><span class="ac-s">${E([f.contratante,f.cidade,[String(f.inicio||'').slice(0,4),String(f.fim||'').slice(0,4)].filter((x,i,a)=>x&&a.indexOf(x)===i).join(' a ')].filter(Boolean).join(' · '))}</span>${f.restricao?`<span class="ac-s" style="color:#92400E">${E(corta(f.restricao,150))}</span>`:''}</td><td>${f.profissional?E(f.profissional)+`<span class="ac-s">${E(f.formacao||'')}</span>`:'Rota<span class="ac-s">certidão da empresa</span>'}</td><td class="ac-c">${E(f.numero||'sem número')}<span class="ac-s">${E([f.conselho,D8(f.emissao)].filter(Boolean).join(' · '))}</span></td><td><span class="ac-selo ${corStatus(f)}">${E(f.status)}</span><br>${publico(f)}</td></tr>`).join('')}</tbody></table></div>`;
const prova=x=>`<button class="ac-it" data-f="${E(x.f.id)}" data-r="${E(x.s.i+'|'+x.s.p)}"><span class="ac-q">${E(x.mostra||N(x.s.qe)+' '+x.s.u)}</span><span><p>${x.s.i?E(x.s.i)+' · ':''}${E(corta(x.s.d,190))}</p><small>${x.s.m.c?E(x.s.m.c)+' · ':''}${E(cert(x.f))} · ${E(corta(x.f.obra,72))}${x.s.p?' · '+E(pagina(x.f,x.s)):''}</small>${publico(x.f)}${x.f.status!=='Vigente'?aviso(x.f.status.toLowerCase()):''}${x.s.m.pct!=null?aviso('executado '+N(x.s.m.pct)+'% de '+N(x.s.q)+' '+x.s.u):''}${x.nota?aviso(x.nota):''}${x.vale===false?aviso(x.por):x.f.usar==='com_ressalva'&&x.f.motivo?aviso('ver ressalva'):''}</span></button>`;
const provas=(L,n)=>L.slice(0,n).map(prova).join('')+(L.length>n?`<p class="ac-d" style="margin:2px 0 8px">e mais ${plural(L.length-n,'linha','linhas')}. Abra a certidão para ver tudo.</p>`:'');
const resumoLado=(j,r)=>{ const m=j.prova, soma=j.st==='soma'||(j.st==='nao'&&m&&m.q!=null&&j.tot>m.q); return selo(j.st)+(m?`<small><span class="ac-q">${E(soma?N(voltar(j.tot,r.ex.u))+' '+r.ex.u:m.mostra||N(m.s.qe)+' '+m.s.u)}</span>${soma?' em '+plural(j.bons.length,'linha','linhas'):''} · ${E(cert(m.f))}</small>`:'')+(j.st==='nao'&&j.tot>0&&j.falta>0?`<small>faltam ${N(voltar(j.falta,r.ex.u))} ${E(r.ex.u)}</small>`:''); };
function cartaoExigencia(r,k,aberto,extra){
 const p=r.prof[0], outros=r.prof.filter(x=>x.st==='ok').length-1, resto=Object.keys(G).filter(g=>g!=='outros'&&!r.gs.includes(g)&&g!==r.g).sort((a,b)=>nomeG(a).localeCompare(nomeG(b),'pt-BR'));
 const seletor=`<select class="ac-sel" data-g="${k}" aria-label="Tipo de serviço">${r.g?'':'<option value="">não reconhecido</option>'}${[...new Set([r.g,...r.gs])].filter(Boolean).map(g=>`<option value="${E(g)}">${E(nomeG(g))}</option>`).join('')}<option disabled>──────</option>${resto.map(g=>`<option value="${E(g)}">${E(nomeG(g))}</option>`).join('')}</select>`;
 const pessoa=x=>`<p class="ac-d" style="margin:10px 0 5px"><b style="color:#0A1428;font-size:14px">${E(x.n)}</b>${x.form?' · '+E(x.form.toLowerCase()):''} ${selo(x.st)}</p>`+(x.bons.length?provas(x.bons,3):x.conf.length?provas(x.conf,2):provas(x.par,2));
 return `<div class="ac-exi ${aberto?'ac-aberta':''}"><button class="ac-cab" data-a="${k}" aria-expanded="${!!aberto}"><div><h4>${E(r.ex.txt)}</h4><small>${r.ex.q!=null?'exige <span class="ac-q">'+N(r.ex.q)+' '+E(r.ex.u)+'</span>':'sem quantidade'} · ${r.g?E(nomeG(r.g)):'tipo de serviço não reconhecido'}</small></div><div><span class="ac-rot">Empresa</span>${resumoLado(r.emp,r)}</div><div><span class="ac-rot">Profissional</span>${p?resumoLado(p,r)+`<small>${E(p.n)}${outros>0?' e mais '+outros:''}</small>`:selo(r.g?'nao':'nid')}</div><i aria-hidden="true">${aberto?'▴':'▾'}</i></button>
 ${aberto?`<div class="ac-corpo"><div class="ac-tudo" style="display:flex;gap:10px;flex-wrap:wrap;align-items:center"><span class="ac-d">Tipo de serviço:</span>${seletor}${extra||''}</div>
 <div><h5>Empresa</h5>${r.emp.st==='soma'?'<p class="ac-d" style="margin:0 0 7px">Só atende somando atestados. Veja se o edital aceita somatório.</p>':''}${r.emp.bons.length?provas(r.emp.bons,6):r.emp.conf.length?'':'<p class="ac-d">Nenhum atestado da empresa traz este serviço com certidão válida e na mesma unidade.</p>'}${r.emp.conf.length?'<h5 style="margin-top:12px">Conferir no original antes de usar</h5>'+provas(r.emp.conf,3):''}${r.emp.par.length?'<h5 style="margin-top:12px">Parecidos</h5>'+provas(r.emp.par,4):''}${r.emp.fam.length?`<details style="margin-top:10px"><summary>Mesmo tipo de serviço, sem o que o edital pede (${r.emp.fam.length})</summary><div style="margin-top:8px">${provas(r.emp.fam,6)}</div></details>`:''}${r.outraUn.length&&!r.emp.conf.some(x=>!x.unOk)?`<p class="ac-d" style="margin-top:8px">Também há em outra unidade, sem conversão: ${E(r.outraUn.map(x=>N(x.s.qe)+' '+x.s.u).join('; '))}.</p>`:''}</div>
 <div><h5>Profissionais</h5>${r.prof.length?r.prof.slice(0,8).map(pessoa).join(''):'<p class="ac-d">Nenhum profissional comprova este serviço.</p>'}</div>
 ${r.nega.length?`<div class="ac-tudo"><details><summary>Está no atestado, mas a certidão não permite usar (${r.nega.length})</summary><div style="margin-top:8px">${provas(r.nega,12)}</div></details></div>`:''}</div>`:''}</div>`; }
const placar=(R,extra)=>{ const c=contar(R); return `<div class="ac-res"><span><b>${R.length}</b> ${R.length===1?'exigência':'exigências'}</span><span><b style="color:#14532D">${c.ok}</b> ${c.ok===1?'atendida':'atendidas'}</span><span><b style="color:#92400E">${c.meio}</b> com ressalva</span><span><b style="color:#991B1B">${c.nao}</b> sem comprovação</span>${extra||''}</div>`; };

/* ================= gaveta da certidão ================= */
let voltaFoco=null;
function gaveta(html){
 let g=$i('ac-gav'); if(!g){ g=document.createElement('div'); g.id='ac-gav'; g.innerHTML='<div class="ac-fundo"></div><aside role="dialog" aria-modal="true" aria-label="Detalhe" tabindex="-1"></aside>'; document.body.appendChild(g); g.querySelector('.ac-fundo').onclick=fecharGaveta; document.addEventListener('keydown',e=>{ if(e.key==='Escape'&&g.classList.contains('on')) fecharGaveta(); }); }
 if(!g.classList.contains('on')) voltaFoco=document.activeElement; const a=g.querySelector('aside'); a.innerHTML='<button class="ac-x" aria-label="Fechar">✕</button>'+html; a.querySelector('.ac-x').onclick=fecharGaveta; g.classList.add('on'); a.scrollTop=0; a.focus(); return a; }
function fecharGaveta(){ const g=$i('ac-gav'); if(g) g.classList.remove('on'); if(voltaFoco&&voltaFoco.isConnected) voltaFoco.focus({preventScroll:true}); }
function abrirFicha(id,realce){
 const f=AC.fichas.find(x=>x.id===id); if(!f) return; const d=AC.det[id]||{}, val=AC.linhas.filter(s=>s.o===f.obra_id&&!s.m.at).map(s=>[s,comprova(f,s)]), nv=val.filter(x=>x[1][0]).length, irmas=(AC.porObra[f.obra_id]||[]).filter(x=>x.id!==id);
 const fato=(k,v)=>v?`<div><small>${E(k)}</small><b>${E(v)}</b></div>`:''; const mostraTudo=nv===0;
 const a=gaveta(`<div style="margin:0 52px 8px 0">${tipoSelo(f)} <span class="ac-selo ${corStatus(f)}">${E(f.status)}</span> ${publico(f)}${f.rota?'<span class="ac-chip">Rota executou</span>':''}</div>
 <h3>${E(cert(f)||f.obra)}</h3><p style="margin:0;font-size:15px">${E(f.objeto||f.obra)}</p>
 ${f.restricao||f.motivo?`<div class="ac-aviso"><b>${f.usar==='nao'?'Não usar.':'Antes de usar:'}</b> ${E([f.restricao,f.motivo].filter(Boolean).join(' '))}</div>`:''}
 <div class="ac-fatos">${fato('Titular',f.profissional?f.profissional+(f.formacao?' ('+f.formacao.toLowerCase()+')':''):'Rota Engenharia, certidão da empresa')}${fato('Conselho e emissão',[f.conselho,D8(f.emissao)].filter(Boolean).join(' · '))}${fato('Contratante',f.contratante)}${fato('Executora',f.empresa)}${fato('Local',f.cidade)}${fato('Período',[D8(f.inicio),D8(f.fim)||(f.inicio?'em andamento':'')].filter(Boolean).join(' a '))}${fato('Função registrada',f.funcoes)}${fato('ART',(d.arts||[]).join(', '))}${fato('Valor do contrato',d.valor?'R$ '+(+d.valor).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2}):'')}</div>
 <h4>Serviços</h4>${val.length?`<p class="ac-d">${N(nv)} de ${N(val.length)} valem para esta certidão.</p><div class="ac-op" style="margin:8px 0"><input id="ac-fs" class="ac-sel" style="flex:1;min-width:180px;height:42px;font-size:14px" placeholder="Filtrar por serviço, item ou quantidade" aria-label="Filtrar serviços"><label><input type="checkbox" id="ac-fv" ${mostraTudo?'':'checked'}> só os que valem</label></div><div id="ac-fl"></div>`:'<p class="ac-d">Esta certidão não traz planilha de serviços. Valem as atividades abaixo.</p>'}
 ${(d.atividades||[]).length?`<h4>Atividades registradas na certidão</h4><div class="ac-rolo" style="max-height:320px"><table class="ac-tab ac-empilha"><thead><tr><th>Atividade</th><th>Função</th><th class="ac-n">Quantidade</th></tr></thead><tbody>${d.atividades.map(x=>`<tr><td>${E(x[0])}</td><td>${E(x[1])}</td><td class="ac-n">${x[2]==null?'—':N(x[2])+' '+E(x[3]||'')}</td></tr>`).join('')}</tbody></table></div>`:''}
 ${f.obs||f.notas?`<h4>Anotações no DASH</h4><p class="ac-cam">${E([f.obs,f.notas].filter(Boolean).join('\n'))}</p>`:''}${(f.comprovantes||[]).length?`<p class="ac-d">${plural(f.comprovantes.length,'arquivo anexado','arquivos anexados')}: veja em Anexar arquivo ou anotar.</p>`:''}
 ${d.restricoes?`<h4>Restrição, como está na certidão</h4><p class="ac-cam">${E(d.restricoes)}</p>`:''}
 ${(d.duvidas||[]).length||d.observacoes?`<h4>Pontos para conferir</h4>${d.observacoes?`<p class="ac-cam">${E(d.observacoes)}</p>`:''}${(d.duvidas||[]).map(x=>`<p class="ac-cam">${E(x)}</p>`).join('')}`:''}
 ${irmas.length?`<h4>Outras certidões da mesma obra</h4>${tabelaFichas(irmas)}`:''}
 <h4>Arquivo original no OneDrive</h4><p class="ac-cam">${E(f.arquivo||'Caminho não informado')}</p><div class="ac-op" style="margin-top:0"><button id="ac-cp">Copiar caminho</button><button id="ac-an">Anexar arquivo ou anotar</button></div>`);
 const desenha=()=>{ const el=$i('ac-fl'); if(!el) return; const q=sem($i('ac-fs').value).trim(), so=$i('ac-fv').checked, v=val.filter(([s,c])=>(!so||c[0])&&(!q||(sem(s.i+' '+nomeG(s.g)+' '+N(s.q))+' '+s.n).includes(q))), gs={}; v.forEach(x=>(gs[x[0].g]=gs[x[0].g]||[]).push(x));
  el.innerHTML=v.length?`<div class="ac-rolo"><table class="ac-tab ac-empilha"><thead><tr><th>Serviço</th><th class="ac-n">Quantidade</th><th class="ac-n">Página</th></tr></thead><tbody>${Object.entries(gs).sort((x,y)=>nomeG(x[0]).localeCompare(nomeG(y[0]),'pt-BR')).map(([g,X])=>`<tr class="ac-sub"><td colspan="3">${E(nomeG(g))} (${X.length})</td></tr>`+X.sort((x,y)=>(y[0].q||0)-(x[0].q||0)).map(([s,c])=>`<tr class="${realce===s.i+'|'+s.p?'ac-marca':''}"><td>${s.i?'<b>'+E(s.i)+'</b> ':''}${E(s.d)}${s.m.c?`<span class="ac-s">${E(s.m.c)}</span>`:''}${c[0]?'':' '+aviso(c[1])}${s.m.pct!=null?' '+aviso('executado '+N(s.m.pct)+'%'):''}${s.m.duv?' '+aviso(s.m.duv):''}</td><td class="ac-n" data-r="Quantidade">${N(s.q)} ${E(s.u)}</td><td class="ac-n" data-r="Página">${E(s.p||'')}</td></tr>`).join('')).join('')}</tbody></table></div>`:'<p class="ac-d">Nenhum serviço com esse filtro.</p>';
  const m=el.querySelector('.ac-marca'); if(m&&!q){ const r=el.querySelector('.ac-rolo'); r.scrollTop=m.offsetTop-90; } };
 if($i('ac-fs')){ $i('ac-fs').oninput=desenha; $i('ac-fv').onchange=desenha; desenha(); }
 $i('ac-cp').onclick=e=>copiar(f.arquivo||'',e.target);
 $i('ac-an').onclick=async e=>{ const b=e.target; b.disabled=true; b.textContent='Abrindo…'; MODS_CACHE=null; await carregarMods(); b.disabled=false; b.textContent='Anexar arquivo ou anotar'; const m=MODS_CACHE&&MODS_CACHE.acervo, ix=m?m.rows.findIndex(r=>r&&r.id===id):-1; if(ix<0||!window.janelaMod){ b.textContent='Não abriu: tente de novo'; return; } fecharGaveta(); const antesMod=MOD_ATUAL; MOD_ATUAL={nome:'acervo',...m}; try{ janelaMod(ix); }finally{ MOD_ATUAL=antesMod; } };
 liga(a); }

/* ================= painel do acervo ================= */
const TELA={aba:'conferir',txt:'',ops:{publico:false,parcial:true},grupos:{},aberto:null,f:{q:'',quem:'',tipo:'',ct:'',st:'Em uso'}};
const emUso=f=>f.status!=='Superada'&&f.usar!=='nao';
function abaConferir(){
 const R=TELA.txt?conferirTexto(TELA.txt,TELA.ops,TELA.grupos):[], ck=(k,t)=>`<label><input type="checkbox" data-o="${k}" ${TELA.ops[k]?'checked':''}> ${t}</label>`;
 return `<div class="ac-box"><label class="ac-l" for="ac-txt">O que o edital exige</label><textarea id="ac-txt" placeholder="Um item por linha, com a quantidade mínima. Exemplo:&#10;Piso intertravado 5.000 m²&#10;Tubo de concreto Ø 1500 mm, 246 m&#10;Projeto de balizamento noturno">${E(TELA.txt)}</textarea><div class="ac-op"><button class="ac-pri" id="ac-ir">Conferir no acervo</button>${ck('publico','só contratante público')}${ck('parcial','incluir obra em andamento')}</div></div>
 ${R.length?placar(R,'<span class="ac-op"><button id="ac-cr">Copiar resumo</button></span>')+R.map((r,k)=>cartaoExigencia(r,k,TELA.aberto===k)).join(''):'<div class="ac-vazio"><b>Cole os itens técnicos do edital</b>O painel mostra quem comprova cada um, com a certidão, a página e o que ela não permite usar.</div>'}`; }
function filtrarFichas(){ const F=TELA.f, q=sem(F.q).trim(); return AC.fichas.filter(f=>(!F.quem||(F.quem==='__rota'?f.rota:f.profissional===F.quem))&&(!F.tipo||(F.tipo==='CAO')===(f.tipo==='CAO'))&&(!F.ct||f.contratante_tipo===F.ct)&&(!F.st||(F.st==='Em uso'?emUso(f):f.status===F.st))&&(!q||sem([f.nome,f.objeto,f.contratante,f.cidade,f.profissional,f.conselho,f.numero,f.arquivo].join(' ')).includes(q))).sort((a,b)=>String(b.fim||b.emissao||'').localeCompare(String(a.fim||a.emissao||''))); }
const listaFichas=()=>{ const L=filtrarFichas(); return `<p class="ac-d" style="margin:0 0 8px">${L.length} de ${plural(AC.fichas.length,'certidão','certidões')}</p>`+(L.length?tabelaFichas(L):'<div class="ac-vazio"><b>Nenhuma certidão com esses filtros</b>Tire um dos filtros para ver mais.</div>'); };
function abaFichas(){
 const F=TELA.f, P=[...new Set(AC.fichas.map(f=>f.profissional).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR')), S=[...new Set(AC.fichas.map(f=>f.status))].sort();
 return `<div class="ac-box"><div class="ac-filtros"><input data-ff="q" value="${E(F.q)}" placeholder="Buscar obra, número, cidade ou contratante" aria-label="Buscar"><select data-ff="quem" aria-label="Titular">${opcoes(F.quem,[['','Todos os titulares'],['__rota','Obras executadas pela Rota'],...P.map(p=>[p,p])])}</select><select data-ff="tipo" aria-label="Tipo">${opcoes(F.tipo,[['','CAT e CAO'],['CAT','Só CAT (profissional)'],['CAO','Só CAO (empresa)']])}</select><select data-ff="ct" aria-label="Contratante">${opcoes(F.ct,[['','Qualquer contratante'],['Público','Contratante público'],['Privado','Contratante privado']])}</select><select data-ff="st" aria-label="Situação">${opcoes(F.st,[['Em uso','Em uso'],['','Todas as situações'],...S.map(x=>[x,x])])}</select></div><div id="ac-lf">${listaFichas()}</div></div>`; }
/* maior quantidade de cada serviço, já descontado o que cada certidão não permite */
function forca(){
 const M={}; AC.linhas.forEach(s=>{ if(s.g==='outros'||s.qe==null||s.m.duv||s.m.at||s.m.ob||s.aux) return; const m=M[s.g]=M[s.g]||{un:{},emp:{},prof:{},obras:new Set()}; let conta=false;
  (AC.porObra[s.o]||[]).forEach(f=>{ if(!emUso(f)||!comprova(f,s)[0]) return; conta=true; if(f.rota&&(!m.emp[s.u]||m.emp[s.u].s.qe<s.qe)) m.emp[s.u]={s,f}; if(f.profissional){ const k=s.u+'|'+f.profissional; if(!m.prof[k]||m.prof[k].s.qe<s.qe) m.prof[k]={s,f,n:f.profissional}; } });
  if(conta){ m.un[s.u]=(m.un[s.u]||0)+1; m.obras.add(s.o); } }); return M; }
const UNPREF=['m²','m³','t','kg','m','kVA','un'];
const unidadeDe=m=>{ const pos=u=>UNPREF.indexOf(u)<0?9:UNPREF.indexOf(u), us=Object.keys(m.un), ce=us.filter(u=>m.emp[u]&&m.un[u]>=Math.max(...Object.values(m.un))*.2); return (ce.length?ce:us).sort((a,b)=>pos(a)-pos(b)||m.un[b]-m.un[a])[0]; };
function abaServicos(){
 const M=forca(), L=Object.keys(G).filter(g=>M[g]&&Object.keys(M[g].un).length).map(g=>{ const m=M[g], u=unidadeDe(m); return {g,u,e:m.emp[u],n:m.obras.size,P:Object.entries(m.prof).filter(([k])=>k.startsWith(u+'|')).map(x=>x[1]).sort((a,b)=>b.s.qe-a.s.qe)}; });
 const falta=Object.keys(G).filter(g=>g!=='outros'&&!L.some(x=>x.g===g));
 return `<div class="ac-box"><p class="ac-d" style="margin:0 0 10px">Maior quantidade em uma única linha de atestado, já descontado o que cada certidão não permite usar. Clique na linha para ver as provas.</p><div class="ac-rolo"><table class="ac-tab ac-empilha"><thead><tr><th>Serviço</th><th class="ac-n">Empresa</th><th>Melhor profissional</th><th class="ac-n">Profissionais</th><th class="ac-n">Obras</th></tr></thead><tbody>${L.map(x=>`<tr class="ac-go" data-s="${E(x.g)}"><td><b>${E(nomeG(x.g))}</b></td><td class="ac-n" data-r="Empresa">${x.e?N(x.e.s.qe)+' '+E(x.u):'<span class="ac-selo ac-ru">sem prova</span>'}</td><td data-r="Profissional">${x.P[0]?E(x.P[0].n)+' · <span class="ac-q">'+N(x.P[0].s.qe)+' '+E(x.u)+'</span>':'<span class="ac-selo ac-ru">sem prova</span>'}</td><td class="ac-n" data-r="Profissionais">${x.P.length}</td><td class="ac-n" data-r="Obras">${x.n}</td></tr>`).join('')}</tbody></table></div>${falta.length?`<p class="ac-d" style="margin-top:12px"><b style="color:#991B1B">Sem nenhum atestado:</b> ${E(falta.map(nomeG).join(', '))}.</p>`:''}</div>`; }
function abaPessoas(){
 const M=forca(), P={}; AC.fichas.forEach(f=>{ if(f.profissional) (P[f.profissional]=P[f.profissional]||[]).push(f); });
 const melhores=n=>Object.keys(G).filter(g=>M[g]&&g!=='canteiro_mobilizacao').map(g=>{ const X=Object.entries(M[g].prof).filter(([k])=>k.endsWith('|'+n)&&/^(m²|m³|m|t|kg|kVA)\|/.test(k)).map(x=>x[1]).sort((a,b)=>UNPREF.indexOf(a.s.u)-UNPREF.indexOf(b.s.u)); return X[0]?[g,X[0].s]:null; }).filter(Boolean);
 return `<div class="ac-grade">${Object.entries(P).map(([n,F])=>[n,F,F.filter(emUso),melhores(n)]).sort((a,b)=>b[3].length-a[3].length||b[2].length-a[2].length).map(([n,F,uso,T])=>{ const pub=uso.filter(f=>f.contratante_tipo==='Público').length; return `<button class="ac-pes" data-p="${E(n)}"><h4>${E(n)}</h4><p class="ac-d">${E(F[0].formacao||'')}</p><p class="ac-d" style="margin-top:6px;color:#33415C">${uso.length?plural(uso.length,'certidão em uso','certidões em uso'):'nenhuma certidão em uso'}${pub?', '+pub+' de órgão público':''}${F.length>uso.length?' · '+(F.length-uso.length)+' fora de uso':''}</p>${T.length?`<ul>${T.slice(0,6).map(([g,s])=>`<li><span>${E(nomeG(g))}</span><b>${N(s.qe)} ${E(s.u)}</b></li>`).join('')}</ul>${T.length>6?`<p class="ac-d" style="margin-top:6px">e mais ${plural(T.length-6,'tipo de serviço','tipos de serviço')}</p>`:''}`:''}</button>`; }).join('')}</div>`; }
async function abrirAcervo(){ AC.falhou=''; desenharAcervo(); try{ await carregarAcervo(); }catch(e){ AC.falhou=e.message||'erro'; } if(MOD_ATUAL&&MOD_ATUAL.nome==='acervo') desenharAcervo(); }
function desenharAcervo(){
 const h=$i('ac-painel'); if(!h) return; if(!AC.pronto){ h.innerHTML=AC.falhou?`<div class="ac-abas"><button class="ac-dir" id="ac-up">Atualizar acervo</button></div><div class="ac-aviso">Não consegui abrir o acervo: ${E(AC.falhou)}. <button class="ac-pri" id="ac-de-novo" style="margin-left:8px">Tentar de novo</button></div>`:'<div class="ac-vazio"><b>Abrindo o acervo…</b></div>'; if(AC.falhou){ h.querySelector('#ac-up').onclick=telaImportar; h.querySelector('#ac-de-novo').onclick=abrirAcervo; } return; }
 const sub=$i('mod-sub'), uso=AC.fichas.filter(emUso); if(sub) sub.textContent=AC.fichas.length?[plural(uso.length,'certidão em uso','certidões em uso'),plural(new Set(uso.map(f=>f.profissional).filter(Boolean)).size,'profissional','profissionais'),plural(new Set(uso.map(f=>f.obra_id)).size,'obra','obras'),plural(AC.linhas.filter(s=>!s.m.at).length,'serviço','serviços'),AC.gerado?'atualizado em '+AC.gerado:''].filter(Boolean).join(' · '):'Ainda sem certidões carregadas';
 const abas=[['conferir','Conferir edital'],['fichas','Certidões'],['servicos','Serviços'],['pessoas','Profissionais']];
 h.innerHTML=`<div class="ac-abas" role="tablist">${abas.map(([k,t])=>`<button role="tab" data-t="${k}" aria-selected="${TELA.aba===k}">${t}</button>`).join('')}<button class="ac-dir" id="ac-up">Atualizar acervo</button></div>${AC.erro?`<div class="ac-aviso" style="margin:0 0 12px">${E(AC.erro)}</div>`:''}<div>${AC.fichas.length?({conferir:abaConferir,fichas:abaFichas,servicos:abaServicos,pessoas:abaPessoas}[TELA.aba])():'<div class="ac-vazio"><b>O acervo ainda não foi carregado aqui</b>Use “Atualizar acervo” e escolha o arquivo acervo_dash.json da pasta ACERVO TECNICO.</div>'}</div>`;
 h.querySelectorAll('[data-t]').forEach(b=>b.onclick=()=>{ TELA.aba=b.dataset.t; desenharAcervo(); }); h.querySelector('#ac-up').onclick=telaImportar; liga(h);
 const txt=h.querySelector('#ac-txt'); if(txt) txt.oninput=()=>{ TELA.txt=txt.value; TELA.grupos={}; TELA.aberto=null; };
 const ir=h.querySelector('#ac-ir'), cr=h.querySelector('#ac-cr');
 if(ir) ir.onclick=()=>{ TELA.txt=txt.value; TELA.grupos={}; TELA.aberto=linhasDe(TELA.txt).length===1?0:null; desenharAcervo(); };
 if(cr) cr.onclick=()=>copiar(textoResumo(conferirTexto(TELA.txt,TELA.ops,TELA.grupos)),cr);
 h.querySelectorAll('[data-o]').forEach(c=>c.onchange=()=>{ TELA.ops[c.dataset.o]=c.checked; desenharAcervo(); });
 h.querySelectorAll('[data-a]').forEach(b=>b.onclick=()=>{ const k=+b.dataset.a; TELA.aberto=TELA.aberto===k?null:k; desenharAcervo(); const n=h.querySelector(`[data-a="${k}"]`); if(n) n.focus({preventScroll:true}); });
 h.querySelectorAll('[data-g]').forEach(s=>s.onchange=()=>{ TELA.grupos[+s.dataset.g]=s.value; desenharAcervo(); });
 h.querySelectorAll('[data-ff]').forEach(x=>{ x[x.tagName==='INPUT'?'oninput':'onchange']=()=>{ TELA.f[x.dataset.ff]=x.value; const l=h.querySelector('#ac-lf'); l.innerHTML=listaFichas(); liga(l); }; });
 ligaLinhas(h,'tr[data-s]',t=>{ TELA.aba='conferir'; const n0=linhasDe(TELA.txt).length; TELA.txt=(n0?TELA.txt.trim()+'\n':'')+nomeG(t.dataset.s); const k=linhasDe(TELA.txt).length-1; TELA.grupos[k]=t.dataset.s; TELA.aberto=k; desenharAcervo(); window.scrollTo(0,0); });
 h.querySelectorAll('[data-p]').forEach(b=>b.onclick=()=>{ TELA.aba='fichas'; TELA.f={q:'',quem:b.dataset.p,tipo:'',ct:'',st:''}; desenharAcervo(); window.scrollTo(0,0); }); }

/* ================= carregar do computador: acervo_dash.json ou documentos_dash.json ================= */
/* CPF em qualquer formato, conferido pelos dois dígitos finais */
const temCPF=(t,docs)=>{ for(const m of t.matchAll(/(?:^|\D)(\d{3}[.\s_-]{0,2}\d{3}[.\s_-]{0,2}\d{3}[-–/.\s_]{0,3}\d{2})(?!\d)/g)){ const d=m[1].replace(/\D/g,''); if(/^(\d)\1+$/.test(d)||(!docs&&/^\d+\.?\d+$/.test(m[1])&&!/cpf\W{0,8}$/i.test(t.slice(Math.max(0,m.index-12),m.index+1)))) continue; const dv=n=>{ let x=0; for(let i=0;i<n;i++) x+=+d[i]*(n+1-i); return x*10%11%10; }; if(dv(9)===+d[9]&&dv(10)===+d[10]) return true; } return false; };
function telaImportar(){
 gaveta(`<h3>Atualizar pelo arquivo</h3><p class="ac-d" style="font-size:14px">Escolha <b>acervo_dash.json</b> (certidões e serviços) ou <b>documentos_dash.json</b> (documentos das pastas), gerados na pasta ACERVO TECNICO. A lista do DASH é trocada pela do arquivo. Anexos e anotações feitos em cada certidão continuam.</p><div class="ac-op"><input type="file" id="ac-arq" accept=".json,application/json"></div><div id="ac-imp" style="margin-top:14px"></div>`);
 $i('ac-arq').onchange=async e=>{ const f=e.target.files[0], o=$i('ac-imp'); if(!f) return;
  try{
   const t=await f.text(); if(temCPF(t,/"documentos"\s*:/.test(t))) throw new Error('ele tem CPF, e CPF não sobe para o DASH'); const j=JSON.parse(t), docs=Array.isArray(j.documentos), acervo=Array.isArray(j.fichas)&&j.servicos&&j.detalhes&&j.fichas.length>0&&j.fichas.every(x=>x&&x.id&&x.obra_id&&x.tipo);
   if(!docs&&!acervo) throw new Error('não é um arquivo gerado para o DASH'); if(docs) conferirDocs(j); else conferirArquivo(j);
   o.innerHTML=`<div class="ac-cam">${docs?`<b>${plural(j.documentos.length,'documento','documentos')}</b>`:`<b>${plural(j.fichas.length,'certidão','certidões')} e ${plural(Object.values(j.servicos).reduce((s,x)=>s+x.length,0),'serviço','serviços')}</b><br>Hoje no DASH: ${plural(AC.fichas.length,'certidão','certidões')}`}<br>Gerado em ${E(j.gerado||'—')}</div><div class="ac-op"><button class="ac-pri" id="ac-gv">Gravar no DASH</button></div><p id="ac-ms" class="ac-d" role="status" style="margin-top:8px"></p>`;
   $i('ac-gv').onclick=()=>docs?gravarDocs(j):gravarAcervo(j);
  }catch(x){ o.innerHTML=`<div class="ac-aviso">Não dá para usar este arquivo: ${E(x.message)}.</div>`; } }; }
/* confere o arquivo inteiro e monta as telas com ele antes de liberar a gravação */
const ehTexto=v=>v==null||typeof v==='string', ehObj=v=>!!v&&typeof v==='object'&&!Array.isArray(v), recusa=(onde,o)=>{ throw new Error(o+' ('+onde+')'); };
/* só entram estes campos, e com valor conhecido: o arquivo não consegue levar outra coisa para o banco */
const CAMPOS='id doc nome tipo numero conselho emissao profissional formacao contratante contratante_tipo empresa rota obra_id sitio obra objeto cidade inicio fim status usar motivo restricao funcoes arquivo tipos_servico'.split(' ');
const CAMPOS_DOC='setor tipo nome titular pasta emissao validade antigo conselho'.split(' ');
const VALE={id:/^[\w.-]{1,80}$/,doc:/^[\w.-]{0,80}$/,obra_id:/^[\w.-]{1,80}$/,sitio:/^[\w.-]{0,80}$/,tipo:/^[\p{L} -]{2,20}$/u,status:/^[\p{L} ]{0,24}$/u,usar:/^(sim|nao|com_ressalva)?$/,contratante_tipo:/^(Público|Privado)?$/};
function conferirArquivo(j){
 const ids=new Set(); if(!ehObj(j.servicos)||!ehObj(j.detalhes)) throw new Error('faltam os serviços ou as restrições');
 j.fichas.forEach((f,i)=>{ const q=f.numero||f.id||'linha '+(i+1); if(!ehObj(f)) recusa(q,'certidão fora do formato'); Object.keys(VALE).forEach(k=>{ if(!VALE[k].test(f[k]==null?'':String(f[k]))) recusa(q,'campo '+k+' com valor fora do esperado'); }); const alheio=Object.keys(f).find(k=>!CAMPOS.includes(k)); if(alheio) recusa(q,'campo desconhecido: '+alheio.slice(0,30)); if(ids.has(f.id)) recusa(q,'certidão repetida'); ids.add(f.id);
  Object.keys(f).forEach(k=>{ if(!ehTexto(f[k])&&!((k==='rota'&&typeof f[k]==='boolean')||(k==='tipos_servico'&&typeof f[k]==='number'))) recusa(q,'campo '+k+' fora do formato'); });
  const d=j.detalhes[f.id]; if(!ehObj(d)||!ehObj(d.regra)) recusa(q,'certidão sem os dados de restrição'); if(['arts','duvidas'].some(k=>d[k]!=null&&!(Array.isArray(d[k])&&d[k].every(ehTexto)))||(d.atividades!=null&&!(Array.isArray(d.atividades)&&d.atividades.every(Array.isArray)))) recusa(q,'ART, dúvidas ou atividades fora do formato'); if(!Array.isArray(j.servicos[f.obra_id])) recusa(q,'certidão sem a lista de serviços da obra'); });
 Object.entries(j.servicos).forEach(([o,L])=>{ if(!Array.isArray(L)) recusa(o,'obra fora do formato'); L.forEach((s,i)=>{ if(!Array.isArray(s)||typeof s[0]!=='string'||typeof s[1]!=='string'||!ehTexto(s[2])||!(s[3]==null||Number.isFinite(s[3]))||typeof s[4]!=='string'||!(s[5]==null||Number.isFinite(s[5]))||!ehTexto(s[6])||!(s[7]==null||ehObj(s[7]))) recusa(o+', linha '+(i+1),'serviço fora do formato'); }); });
 const antes={fichas:AC.fichas,det:AC.det,serv:AC.serv}; try{ AC.fichas=j.fichas; AC.det=j.detalhes; AC.serv=j.servicos; indexar(); conferirTexto('CBUQ 10 t\nConcreto armado 10 m³'); abaFichas(); abaServicos(); abaPessoas(); } finally{ Object.assign(AC,antes); indexar(); } }
function conferirDocs(j){ if(!j.documentos.length) throw new Error('a lista de documentos está vazia'); j.documentos.forEach((d,i)=>{ const q='linha '+(i+1); if(!ehObj(d)||['setor','tipo','titular'].some(k=>typeof d[k]!=='string'||!d[k])) recusa(q,'documento sem setor, tipo ou titular'); Object.keys(d).forEach(k=>{ if(!CAMPOS_DOC.includes(k)) recusa(q,'campo desconhecido: '+k.slice(0,30)); if(!ehTexto(d[k])&&typeof d[k]!=='boolean'&&!Number.isFinite(d[k])) recusa(q,'campo '+k+' fora do formato'); }); }); }
const recado=(t,c)=>{ const m=$i('ac-ms'); if(m){ m.textContent=t; m.style.color=c||''; } };
async function gravarAcervo(j){
 const b=$i('ac-gv'); b.disabled=true; let velho=null, subiu=false, n=0;
 try{
  recado('Lendo o que já está no DASH…'); try{ velho=await lerArquivo('acervo/servicos.json'); }catch(e){ if(!e.falta) throw new Error('não consegui guardar a cópia da lista atual ('+e.message+')'); }
  const lerLinhas=async()=>{ const at=await sb('/rest/v1/modulos?select=linhas&chave=eq.acervo'+daEmpresa()+'&limit=1'); if(!(Array.isArray(at.data)&&at.data[0])) throw new Error('não consegui ler o módulo antes de gravar'); return (at.data[0].linhas||[]).filter(r=>r&&Object.keys(r).length); };
  const novos=new Set(j.fichas.map(f=>f.id)), montar=L=>{ const antes={}; L.forEach(r=>{ if(r.id) antes[r.id]=r; });
   const orfas=L.filter(a=>a.id&&!novos.has(a.id)&&(a.obs||(a.comprovantes||[]).length)); if(orfas.length) throw new Error('o arquivo não traz '+plural(orfas.length,'certidão que tem','certidões que têm')+' anexo ou anotação no DASH ('+orfas.slice(0,3).map(a=>a.numero||a.id).join(', ')+')');
   return j.fichas.map(f=>{ const a=antes[f.id]||{}, n={}; CAMPOS.forEach(k=>{ if(f[k]!==undefined) n[k]=f[k]; }); ['obs','comprovantes','historico'].forEach(k=>{ if(a[k]!=null) n[k]=a[k]; }); return n; }).concat(L.filter(r=>!r.id)); };
  const atuais=await lerLinhas(); montar(atuais); if(atuais.length||velho){ recado('Guardando uma cópia do que está no DASH…'); await gravarArquivo('acervo/anterior.json',{v:1,em:new Date().toISOString(),por:quemSou(),linhas:atuais,servicos:velho}); }
  recado('Gravando a lista de serviços…'); await gravarArquivo('acervo/servicos.json',{v:1,gerado:j.gerado,detalhes:j.detalhes,servicos:j.servicos}); subiu=true;
  const linhas=montar(await lerLinhas()); n=j.fichas.length;
  recado('Gravando as certidões…'); const r=await sb('/rest/v1/modulos?chave=eq.acervo'+daEmpresa(),{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({linhas,autor:quemSou(),atualizado_em:new Date().toISOString()})}); if(!(r.status>=200&&r.status<300)||!Array.isArray(r.data)||!r.data.length) throw new Error(sbErro(r.data,'erro '+r.status));
 }catch(e){ let fim='O que estava no DASH continua valendo.'; if(subiu&&velho){ try{ await gravarArquivo('acervo/servicos.json',velho); }catch(x){ fim='A lista de serviços nova subiu, mas a de certidões não: grave de novo agora.'; } } recado('Não gravou: '+e.message+'. '+fim,'#991B1B'); b.disabled=false; return; }
 recado('Gravado: '+plural(n,'certidão','certidões')+'.','#14532D');
 try{ await carregarAcervo(true); TELA.aba='fichas'; desenharAcervo(); setTimeout(fecharGaveta,1200); }catch(e){ recado('Gravado, mas a tela não atualizou: recarregue a página.','#92400E'); } }

/* ================= documentos das pastas, por setor ================= */
const DC={lista:null,gerado:'',f:{setor:'',q:'',titular:'',tipo:'',sit:''}}; let cargaDocs=null;
async function carregarDocs(force){ if(DC.lista&&!force) return DC.lista; if(cargaDocs) return cargaDocs; cargaDocs=(async()=>{ try{ const j=await lerArquivo('arquivo/documentos.json'); DC.lista=j.documentos||[]; DC.gerado=j.gerado||''; }catch(e){ DC.lista=[]; if(!e.falta) DC.lista=null; } return DC.lista||[]; })(); try{ return await cargaDocs; } finally{ cargaDocs=null; } }
async function gravarDocs(j){ const b=$i('ac-gv'); b.disabled=true; try{ recado('Gravando a lista de documentos…'); await gravarArquivo('arquivo/documentos.json',{v:1,gerado:j.gerado,documentos:j.documentos}); await carregarDocs(true); recado('Gravado: '+plural(j.documentos.length,'documento','documentos')+'. Eles aparecem dentro de cada setor.','#14532D'); setTimeout(fecharGaveta,1600); }catch(e){ recado('Não gravou: '+e.message+'.','#991B1B'); b.disabled=false; } }
const sitDoc=d=>{ if(d.antigo) return 'antigo'; const n=diasAte(d.validade); return n===null?'':n<0?'vencido':n<=60?'vence':'em dia'; };
function telaDocs(setor){
 DC.f={setor,q:'',titular:'',tipo:'',sit:''}; window._modSeq=(window._modSeq||0)+1; MOD_ATUAL={nome:'__docs',setor,titulo:'Documentos das pastas',rows:[],campos:[]};
 const v=$i('view-modulo'); Array.from(v.children).forEach(c=>{ c.style.display=c.id==='setor-corpo'?'none':''; }); ['mod-titulo','mod-sub'].forEach(i=>{ $i(i).style.display=''; }); let h=$i('ac-painel'); if(!h){ h=document.createElement('div'); h.id='ac-painel'; v.insertBefore(h,gradeSituacao()||null); }
 mostra(h,true); mostra($i('mod-kpis'),false); mostra(gradeSituacao(),false); mostra(caixaLista(),false); $i('mod-titulo').textContent='Documentos das pastas'; window.scrollTo(0,0); desenharDocs(); }
function desenharDocs(){
 const h=$i('ac-painel'), F=DC.f, todos=(DC.lista||[]).filter(d=>!F.setor||d.setor===F.setor), base=todos.filter(d=>!d.antigo), q=sem(F.q).trim(), L=(F.sit==='antigo'?todos:base).filter(d=>(!F.titular||d.titular===F.titular)&&(!F.tipo||d.tipo===F.tipo)&&(!F.sit||sitDoc(d)===F.sit)&&(!q||sem([d.nome,d.tipo,d.titular,d.pasta].join(' ')).includes(q)));
 const ord={vencido:0,vence:1,'em dia':2,'':3,antigo:4}; L.sort((a,b)=>ord[sitDoc(a)]-ord[sitDoc(b)]||String(a.validade||'').localeCompare(String(b.validade||''))||a.tipo.localeCompare(b.tipo,'pt-BR')||String(b.emissao||'').localeCompare(String(a.emissao||'')));
 $i('mod-sub').textContent=[F.setor,plural(base.length,'documento','documentos'),DC.gerado?'lidos em '+DC.gerado:''].filter(Boolean).join(' · '); const c=s=>base.filter(d=>sitDoc(d)===s).length, T=k=>[...new Set(base.map(d=>d[k]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR')).map(x=>[x,x]);
 const chip=(v,t,n,k)=>n||!v?`<button data-ds="${v}" class="${k||''}" aria-pressed="${F.sit===v}">${t} <span class="ac-q">${n}</span></button>`:'';
 h.innerHTML=`<div class="ac-box"><div class="ac-faixa">${chip('','Atuais',base.length)}${chip('vencido','Vencidos',c('vencido'),'ac-v')}${chip('vence','Vencem em 60 dias',c('vence'))}${chip('em dia','Em dia',c('em dia'))}${chip('antigo','Versões antigas',todos.length-base.length)}</div><div class="ac-filtros"><input data-df="q" value="${E(F.q)}" placeholder="Buscar documento" aria-label="Buscar documento"><select data-df="titular" aria-label="De quem">${opcoes(F.titular,[['','Todos os titulares'],...T('titular')])}</select><select data-df="tipo" aria-label="Tipo">${opcoes(F.tipo,[['','Todos os tipos'],...T('tipo')])}</select></div><div id="ac-ld"></div></div>`;
 const lista=()=>{ $i('ac-ld').innerHTML=`<p class="ac-d" style="margin:0 0 8px">${L.length} de ${plural(base.length,'documento','documentos')}</p>`+(L.length?`<div class="ac-rolo"><table class="ac-tab ac-empilha"><thead><tr><th>Documento</th><th>De quem</th><th>Emissão</th><th>Validade</th><th></th></tr></thead><tbody>${L.slice(0,400).map((d,i)=>{ const s=sitDoc(d), n=diasAte(d.validade); return `<tr><td><span class="ac-t">${E(d.tipo)}</span><span class="ac-s">${E(d.nome||'documento pessoal: só o registro, sem cópia')}</span></td><td data-r="De quem">${E(d.titular)}</td><td class="ac-c" data-r="Emissão">${E(D8(d.emissao))}</td><td class="ac-c" data-r="Validade">${d.validade?`<span class="ac-selo ${s==='vencido'?'ac-ru':s==='vence'?'ac-at':'ac-ne'}">${E(D8(d.validade))}${d.antigo?' · substituído':n===null?'':n<0?' · vencido':n<=60?' · em '+n+' d':''}</span>`:''}</td><td>${d.pasta?`<button class="ac-sel" data-cp="${i}" style="cursor:pointer;white-space:nowrap" title="Copiar o caminho do arquivo no servidor">Copiar</button>`:''}</td></tr>`; }).join('')}</tbody></table></div>${L.length>400?'<p class="ac-d" style="margin-top:8px">Mostrando os 400 primeiros. Use os filtros para achar os outros.</p>':''}`:'<div class="ac-vazio"><b>Nenhum documento com esses filtros</b></div>'); $i('ac-ld').querySelectorAll('[data-cp]').forEach(b=>b.onclick=()=>copiar(L[+b.dataset.cp].pasta+'\\'+L[+b.dataset.cp].nome,b)); };
 lista(); h.querySelectorAll('[data-ds]').forEach(b=>b.onclick=()=>{ F.sit=b.dataset.ds; desenharDocs(); }); h.querySelectorAll('[data-df]').forEach(x=>{ x[x.tagName==='INPUT'?'oninput':'onchange']=()=>{ F[x.dataset.df]=x.value; const p=x.selectionStart; desenharDocs(); if(x.tagName==='INPUT'){ const n=h.querySelector('[data-df=q]'); n.focus(); n.setSelectionRange(p,p); } }; }); }

/* ================= itens técnicos na triagem da licitação ================= */
async function painelTriagem(cod){
 const lic=((typeof D!=='undefined'&&D&&D.raw&&D.raw.licitacoes)||[]).find(x=>x.codigo===cod); if(!lic||!$i('cert-aba-triagem')) return; try{ await carregarAcervo(); }catch(e){ const ab=$i('cert-aba-triagem'); if(ab&&window.CERT_ATUAL===cod&&!ab.querySelector('.ac-tri')){ const v=document.createElement('div'); v.className='ac-tri'; v.innerHTML='<div class="ac-aviso">Itens técnicos: não consegui abrir o acervo agora ('+E(e.message)+'). Reabra a ficha para tentar de novo.</div>'; ab.insertBefore(v,ab.children[1]||null); } return; } if(!AC.fichas.length||!AC.linhas.length) return;
 const r=await sb('/rest/v1/licitacoes?select=triagem&id=eq.'+encodeURIComponent(lic.id)+'&limit=1'); if(!(Array.isArray(r.data)&&r.data[0])) return; const aba=$i('cert-aba-triagem'); if(!aba||window.CERT_ATUAL!==cod) return;
 let h=aba.querySelector('.ac-tri'); if(!h){ h=document.createElement('div'); h.className='ac-tri'; aba.insertBefore(h,aba.children[1]||null); } const T=r.data[0].triagem||{};
 desenharTriagem(h,{id:lic.id,em:T.itens_tecnicos_em||'',itens:(Array.isArray(T.itens_tecnicos)?T.itens_tecnicos:[]).map(x=>({...x})),aberto:null,edita:false}); const velho=$i('rr-acervo'); if(velho) velho.style.display='none'; }
const conferirItens=S=>S.itens.map(x=>buscar({txt:x.descricao,q:x.quantidade==null?null:+x.quantidade,u:x.unidade||''},{grupo:x.grupo}));
function desenharTriagem(h,S,msg){
 const R=conferirItens(S), escreve=!S.itens.length||S.edita;
 const vinculos=k=>(S.itens[k].certidoes||[]).map(id=>{ const f=AC.fichas.find(x=>x.id===id); return `<span class="ac-chip">${f?E(cert(f)+' · '+(f.profissional||'Rota')):'certidão retirada do acervo'} <button data-rm="${k}|${E(id)}" aria-label="Tirar esta certidão" style="border:0;background:none;cursor:pointer;font:inherit;font-weight:800;padding:0 6px;color:#7F1D1D">✕</button></span>`; }).join('');
 const escolher=(r,k)=>{ const vis=new Set(), L=[...r.emp.bons,...r.emp.conf,...r.emp.par,...r.prof.flatMap(p=>[...p.bons,...p.conf,...p.par])].filter(x=>!vis.has(x.f.id)&&vis.add(x.f.id)).slice(0,40); return `<span class="ac-d" style="margin-left:auto">Usar na habilitação:</span><select class="ac-sel" data-v="${k}" aria-label="Escolher certidão"><option value="">escolher certidão</option>${L.map(x=>`<option value="${E(x.f.id)}">${E(cert(x.f)+' · '+(x.f.profissional||'Rota')+' · '+N(x.s.qe)+' '+x.s.u)}</option>`).join('')}</select>`; };
 h.innerHTML=`<div class="ac-box"><h3 style="margin:0 0 10px;font-size:17px">Itens técnicos exigidos</h3>${escreve?`<label class="ac-d" for="ac-tt" style="display:block;margin-bottom:6px">Um item por linha, com a quantidade mínima do edital.</label><textarea id="ac-tt" placeholder="CBUQ 1.200 t&#10;Meio-fio 850 m">${E(S.itens.map(linhaDe).join('\n'))}</textarea><div class="ac-op"><button class="ac-pri" id="ac-tg">Gravar e conferir</button>${S.itens.length?'<button id="ac-tc">Cancelar</button>':''}</div>`:placar(R)+R.map((r,k)=>cartaoExigencia(r,k,S.aberto===k,S.aberto===k?escolher(r,k):'')+(vinculos(k)?`<div style="margin:-2px 0 10px 16px"><span class="ac-d" style="display:inline">Vai na habilitação:</span> ${vinculos(k)}</div>`:'')).join('')+'<div class="ac-op"><button id="ac-te">Editar itens</button><button id="ac-tr">Copiar resumo</button></div>'}<p id="ac-tm" class="ac-d" role="status" style="margin-top:8px">${E(msg||'')}</p></div>`;
 const q=s=>h.querySelector(s); liga(h);
 h.querySelectorAll('[data-a]').forEach(b=>b.onclick=()=>{ const k=+b.dataset.a; S.aberto=S.aberto===k?null:k; desenharTriagem(h,S); });
 h.querySelectorAll('[data-g]').forEach(s=>s.onchange=()=>{ const n=S.itens.map(x=>({...x})); gravarTriagem(h,S,L=>{ doBanco(L,n[+s.dataset.g]).grupo=s.value; return L; },'Tipo de serviço ajustado'); });
 h.querySelectorAll('[data-v]').forEach(s=>s.onchange=()=>{ if(!s.value) return; const it=S.itens[+s.dataset.v], v=s.value; gravarTriagem(h,S,L=>{ const x=doBanco(L,it); x.certidoes=[...new Set([...(x.certidoes||[]),v])]; return L; },'Certidão vinculada'); });
 h.querySelectorAll('[data-rm]').forEach(b=>b.onclick=()=>{ const [k,id]=b.dataset.rm.split('|'), it=S.itens[+k]; gravarTriagem(h,S,L=>{ const x=doBanco(L,it); x.certidoes=(x.certidoes||[]).filter(y=>y!==id); return L; },'Certidão retirada'); });
 if(q('#ac-tt')) q('#ac-tt').oninput=()=>{ h.dataset.sujo='1'; }; else delete h.dataset.sujo;
 if(q('#ac-tg')) q('#ac-tg').onclick=()=>{ const lido=linhasDe(q('#ac-tt').value).map(lerExigencia); if(!lido.length){ q('#ac-tm').textContent=S.itens.length?'Para apagar a lista toda, deixe pelo menos um item e tire os outros.':'Escreva pelo menos um item.'; return; }
  gravarTriagem(h,S,(L,mudou)=>{
   if(mudou){ const novos=L.filter(x=>!lido.some(e=>sem(e.txt)===sem(x.descricao))&&!S.itens.some(y=>sem(y.descricao)===sem(x.descricao))); if(novos.length){ q('#ac-tt').value+='\n'+novos.map(linhaDe).join('\n'); throw new Error('outra pessoa acrescentou '+plural(novos.length,'item','itens')+' enquanto você editava; já coloquei no fim da lista, confira e grave de novo'); } }
   const {par,fora}=casarItens(lido,L), chave=lido.map(e=>e.txt+e.q).join('|'); if(fora.length&&S.confirmado!==chave){ S.confirmado=chave; throw new Error('sai da lista com certidão vinculada: '+fora.map(linhaDe).join('; ')+'. Se é isso mesmo, grave de novo'); }
   return lido.map((e,k)=>({...(par[k]||{}),descricao:e.txt,quantidade:e.q,unidade:e.u,certidoes:(par[k]&&par[k].certidoes)||[]})); },'Itens gravados'); };
 if(q('#ac-te')) q('#ac-te').onclick=()=>{ S.edita=true; desenharTriagem(h,S); }; if(q('#ac-tc')) q('#ac-tc').onclick=()=>{ S.edita=false; desenharTriagem(h,S); }; if(q('#ac-tr')) q('#ac-tr').onclick=e=>copiar(textoResumo(R),e.target); }
const linhaDe=x=>x.descricao+(x.quantidade!=null?' '+N(x.quantidade,3)+' '+(x.unidade||''):'');
/* liga cada linha escrita ao item que já existia: igual em tudo, depois pela descrição, depois pela posição */
function casarItens(lido,L){ const usados=new Set(), par=lido.map(()=>null), pega=f=>{ const i=L.findIndex((x,k)=>!usados.has(k)&&f(x,k)); if(i<0) return null; usados.add(i); return L[i]; }, nome=x=>sem(x.descricao);
 lido.forEach((e,k)=>{ par[k]=pega(x=>nome(x)===sem(e.txt)&&String(x.quantidade)===String(e.q)&&(x.unidade||'')===(e.u||'')); });
 lido.forEach((e,k)=>{ if(!par[k]) par[k]=pega(x=>nome(x)===sem(e.txt)); }); if(lido.length===L.length) lido.forEach((e,k)=>{ if(!par[k]) par[k]=pega((x,i)=>i===k); });
 return {par,fora:L.filter((x,i)=>!usados.has(i)&&(x.certidoes||[]).length)}; }
/* o item da tela, na lista que está no banco agora */
const doBanco=(L,it)=>{ const x=L.find(y=>sem(y.descricao)===sem(it.descricao)&&String(y.quantidade)===String(it.quantidade)); if(!x) throw new Error('outra pessoa mudou este item; reabra a ficha para ver a lista atual'); return x; };
function gravarTriagem(h,S,muda,oque){ S.fila=(S.fila||Promise.resolve()).then(()=>gravarJa(h,S,muda,oque)); return S.fila; }
async function gravarJa(h,S,muda,oque){
 const m=h.querySelector('#ac-tm'), trava=v=>h.querySelectorAll('button,select,textarea').forEach(x=>{ x.disabled=v; }); if(m) m.textContent='Gravando…'; trava(true);
 try{
  const fr=await sb('/rest/v1/licitacoes?select=triagem,historico&id=eq.'+encodeURIComponent(S.id)+'&limit=1'); if(!(Array.isArray(fr.data)&&fr.data[0])) throw new Error('não consegui ler a licitação');
  const cur=fr.data[0], T=cur.triagem||{}, mudou=(T.itens_tecnicos_em||'')!==(S.em||''); S.em=T.itens_tecnicos_em||'';
  const itens=muda((Array.isArray(T.itens_tecnicos)?T.itens_tecnicos:[]).map(x=>({...x})),mudou), em=new Date().toISOString(), R=conferirItens({itens}), c=contar(R), ad=R.length?c.ok+' de '+R.length+' itens técnicos atendidos'+(c.meio?', '+c.meio+' com ressalva':'')+(c.nao?', '+c.nao+' sem comprovação':''):'Sem itens técnicos';
  const triagem={...(cur.triagem||{}),itens_tecnicos:itens,itens_tecnicos_resumo:ad,itens_tecnicos_em:em,itens_tecnicos_por:quemSou()}, historico=(Array.isArray(cur.historico)?cur.historico:[]).concat([{em,por:quemSou(),acao:'Itens técnicos: '+oque.toLowerCase(),obs:ad,fonte:'Portal · ficha (Triagem e acervo)',aplicado_em:em}]);
  const w=await sb('/rest/v1/licitacoes?id=eq.'+encodeURIComponent(S.id),{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({triagem,historico})}); if(!(w.status>=200&&w.status<300)||!Array.isArray(w.data)||!w.data.length) throw new Error(sbErro(w.data,'erro '+w.status));
  S.itens=itens; S.em=em; S.edita=false; desenharTriagem(h,S,oque+'.');
 }catch(e){ trava(false); if(m) m.textContent='Não gravou: '+e.message+'.'; } }

/* ================= mesmo padrão nos outros módulos ================= */
const ROT={uf:'UF',cat:'CAT',cao:'CAO',art:'ART',rg:'RG',nf:'NF',orgao:'Órgão',responsavel:'Responsável',admissao:'Admissão',funcao:'Função',numero:'Número',destinatario:'Destinatário',vigencia:'Vigência',agencia:'Agência',emissao:'Emissão',serie:'Série',preco:'Preço',inicio:'Início',titulo:'Título',no_pc:'No computador',situacao:'Situação',descricao:'Descrição',ultima:'Última',proxima:'Próxima',codigo:'Código',modulo:'Módulo',periodo:'Período',referencia:'Referência',servico:'Serviço',orcamento:'Orçamento'};
/* dado pessoal ou bancário só aparece com o registro aberto */
const PESSOAL=/cpf|(^|_)(rg|pis|ctps|cnh)(_|$)|titulo_eleitor|salario|remunera|pix|agencia|(^|_)conta(_|$)|nascimento|telefone|celular|e-?mail|endereco|banco/i;
const rotulo=k=>ROT[k]||k.replace(/_/g,' ').replace(/^./,c=>c.toUpperCase());
const COM_TELA=['financeiro','fiscal','bancos','certidoes','controle_geral','acervo','__docs'];
const prazoDe=r=>r.prazo||r.vencimento||r.validade;
const chaveMod=()=>(typeof MOD_ATUAL!=='undefined'&&MOD_ATUAL&&MOD_ATUAL.nome)||'';
/* a regra de item em aberto é a do DASH (C360.regAberto), para card, lista e aviso darem o mesmo número */
const aberto=r=>window.C360&&C360.regAberto?C360.regAberto(r,chaveMod()):!/conclu|pago|cancel|feito|encerr|arquiv/i.test(r.status||'');
const vencida=r=>{ const n=diasAte(prazoDe(r)); return n!==null&&n<0&&aberto(r); };
const NOMES=['nome','titulo','assunto','numero','descricao','item','obra','evento','compromisso','tarefa','texto'], LONGOS=/^(notas|obs|observacao|descricao|historico|comprovantes|linhas|anexos|doc_id|link|id)$/i;
const limpaNota=s=>String(s||'').replace(/file:\/{2,}\S+/g,'arquivo no OneDrive').replace(/https?:\/\/\S+/g,'link').replace(/\s+/g,' ').trim();
const cor=s=>window.corSit?corSit(s):'#94A3B8';
function faixaModulo(){
 const chip=$i('mod-chip'); if(chip) mostra(chip,false);
 const m=MOD_ATUAL, fs=$i('mod-filtro'), bq=$i('mod-busca'); if(!m||!fs||!bq) return; const st={}; m.rows.forEach(r=>{ if(r&&r.status) st[r.status]=(st[r.status]||0)+1; }); const venc=m.rows.filter(r=>r&&vencida(r)).length;
 if(venc&&![...fs.options].some(o=>o.value==='__venc')){ const o=document.createElement('option'); o.value='__venc'; o.textContent='Com prazo vencido'; fs.appendChild(o); }
 let f=$i('ac-faixa'); if(!f){ f=document.createElement('div'); f.id='ac-faixa'; f.className='ac-faixa'; bq.parentElement.parentElement.insertBefore(f,bq.parentElement); }
 const L=[['','Todos',m.rows.length]]; if(venc) L.push(['__venc','Prazo vencido',venc]); Object.entries(st).sort((a,b)=>b[1]-a[1]).slice(0,10).forEach(([s,n])=>L.push([s,s,n]));
 f.innerHTML=L.length>1?L.map(([v,t,n])=>`<button data-fx="${E(v)}" class="${v==='__venc'?'ac-v':''}" aria-pressed="${fs.value===v}">${v&&v!=='__venc'?`<i style="background:${cor(v)}"></i>`:''}${E(t)} <span class="ac-q">${n}</span></button>`).join(''):''; f.querySelectorAll('[data-fx]').forEach(b=>b.onclick=()=>{ fs.value=b.dataset.fx; renderModuloLista(); }); }
function listaModulo(){
 const m=MOD_ATUAL, el=$i('mod-lista'); if(!m||!el||COM_TELA.includes(m.nome)) return; const q=sem($i('mod-busca').value).trim(), f=$i('mod-filtro').value, todas=m.rows.map((r,i)=>[r||{},i]);
 const R=todas.filter(([r])=>(!f||r.status===f||(f==='__venc'&&vencida(r)))&&(!q||sem(JSON.stringify(r)).includes(q))), urg=([r])=>{ const n=diasAte(prazoDe(r)); return n===null||!aberto(r)?1e6:n; }; R.sort((a,b)=>urg(a)-urg(b)||a[1]-b[1]);
 const ha=fn=>todas.some(([r])=>fn(r)), cR=ha(r=>r.responsavel), cP=ha(r=>prazoDe(r)), cV=ha(r=>+(r.valor||r.preco)), cS=ha(r=>r.status), total=R.reduce((s,[r])=>s+(+(r.valor||r.preco)||0),0), brl=v=>typeof fmt==='function'?fmt(v):N(v);
 const linha=([r,i])=>{ const t=(window.tituloReg?tituloReg(r,m.nome):(r.nome||r.titulo||''))||'Registro sem título', nota=limpaNota(r.notas||r.obs||r.observacao||(r.descricao!==t?r.descricao:'')), n=diasAte(prazoDe(r)), fe=!aberto(r), v=+(r.valor||r.preco||0);
  const kv=Object.entries(r).filter(([k,x])=>!PESSOAL.test(k)&&x!=null&&x!==''&&typeof x!=='object'&&!LONGOS.test(k)&&!NOMES.includes(k)&&!['status','prazo','vencimento','validade','valor','preco','responsavel'].includes(k)&&String(x).length<70&&!t.includes(String(x))).slice(0,5);
  return `<tr class="ac-go" data-m="${i}"><td><span class="ac-t">${E(corta(t,170))}</span>${kv.length?`<span class="ac-s">${kv.map(([k,x])=>E(rotulo(k))+': <span style="color:#33415C">'+E(/^\d{4}-\d{2}-\d{2}/.test(String(x))?D8(x):x)+'</span>').join(' · ')}</span>`:''}${nota&&!t.includes(nota.slice(0,60))?`<span class="ac-nota">${E(corta(nota,320))}</span>`:''}</td>${cR?`<td data-r="Responsável">${E(r.responsavel||'')}</td>`:''}${cP?`<td class="ac-c" data-r="Prazo">${n!==null?`<span class="ac-selo ${fe?'ac-ne':n<0?'ac-ru':n<=7?'ac-at':'ac-ne'}">${D8(prazoDe(r))}</span>${fe?'':`<span class="ac-s">${n<0?'venceu há '+plural(-n,'dia','dias'):n===0?'hoje':'em '+plural(n,'dia','dias')}</span>`}`:E(corta(prazoDe(r)||'',40))}</td>`:''}${cV?`<td class="ac-n" data-r="Valor">${v?E(brl(v)):''}</td>`:''}${cS?`<td>${r.status?`<span class="ac-sit"><i style="background:${cor(r.status)}"></i>${E(r.status)}</span>`:''}</td>`:''}</tr>`; };
 el.classList.remove('pl-host'); el.classList.add('ac-host'); el.removeAttribute('data-c3tab');
 el.innerHTML=`<p class="ac-d" style="margin:0 0 8px">${R.length} de ${plural(todas.length,'registro','registros')}${cV&&total?' · '+E(brl(total)):''}</p>`+(R.length?`<div class="ac-rolo"><table class="ac-tab ac-empilha"><thead><tr><th>Registro</th>${cR?'<th>Responsável</th>':''}${cP?'<th>Prazo</th>':''}${cV?'<th class="ac-n">Valor</th>':''}${cS?'<th>Situação</th>':''}</tr></thead><tbody>${R.slice(0,300).map(linha).join('')}</tbody></table></div>${R.length>300?'<p class="ac-d" style="margin-top:8px">Mostrando os 300 primeiros. Use a busca para achar os outros.</p>':''}`:'<div class="ac-vazio"><b>Nenhum registro com esse filtro</b>Limpe a busca ou escolha “Todos”.</div>');
 ligaLinhas(el,'tr[data-m]',t=>detalheMod(+t.dataset.m)); const fx=$i('ac-faixa'); if(fx) fx.querySelectorAll('[data-fx]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.fx===f)); }
const gradeSituacao=()=>{ const c=$i('mod-chart'), p=c&&c.closest('.panel'); return p?p.parentElement:null; }, caixaLista=()=>{ const l=$i('mod-lista'); return l?l.closest('.panel'):null; };
function mostra(el,s){ if(!el) return; if(s) el.style.removeProperty('display'); else el.style.setProperty('display','none','important'); }
async function aposAbrir(nome){
 const v=$i('view-modulo'); if(!v) return; let h=$i('ac-painel'); if(!h){ h=document.createElement('div'); h.id='ac-painel'; v.insertBefore(h,gradeSituacao()||null); } const meu=nome==='acervo', generico=!COM_TELA.includes(nome);
 const cx=caixaLista(); if(cx) cx.classList.remove('mod-extra-off'); mostra(h,meu); if(meu||generico){ mostra($i('mod-kpis'),false); mostra(gradeSituacao(),false); } mostra(caixaLista(),!meu); mostra($i('ac-faixa'),generico);
 if(meu){ $i('mod-titulo').textContent='Acervo técnico'; desenharAcervo(); if(!AC.pronto) await abrirAcervo(); } else if(generico){ faixaModulo(); listaModulo(); } }

/* ================= ligação com as telas que já existem ================= */
const depois=(nome,fn)=>{ const f=window[nome]; if(typeof f!=='function') return; window[nome]=function(){ const a=arguments, r=f.apply(this,a), vai=()=>{ try{ const x=fn.apply(null,a); if(x&&x.catch) x.catch(e=>console.warn('acervo · '+nome,e)); return x; }catch(e){ console.warn('acervo · '+nome,e); } }; if(r&&typeof r.then==='function') return r.then(async v=>{ await vai(); return v; }); vai(); return r; }; };
depois('abrirModulo',nome=>{ if(MOD_ATUAL&&MOD_ATUAL.nome===nome) return aposAbrir(nome); });
depois('renderModuloLista',listaModulo);
depois('abrirCertame',cod=>{ painelTriagem(cod).catch(e=>console.warn('itens técnicos',e)); });
depois('abrirSetor',async nome=>{
 if(nome==='Administração') nome='Administrativo';
 const arruma=()=>document.querySelectorAll('.hub-grupo .sq-card').forEach(c=>{ const v=c.querySelector('.sq-top>.tag.red'), n=c.querySelector('.sq-top>.tag:not(.red)'), s=c.querySelector('.sq-sub'); if(!c.dataset.ac&&s){ c.dataset.ac=1; const q=n&&/registro/.test(n.textContent)?n.textContent.trim():''; if(q) s.textContent=v?q+' · '+v.textContent.trim():q; if(v) c.classList.add('ac-venc'); } c.tabIndex=0; c.setAttribute('role','button'); }); arruma();
 carregarDocs().then(todos=>{ const L=todos.filter(d=>d.setor===nome&&!d.antigo), G0=document.querySelector('#setor-corpo .hub-grupos'); if(!L.length||!G0||window.SETOR_ATUAL!==nome||$i('ac-docs')) return; const v=L.filter(d=>sitDoc(d)==='vencido').length, p=L.filter(d=>sitDoc(d)==='vence').length;
 const g=document.createElement('div'); g.className='hub-grupo'; g.id='ac-docs'; g.innerHTML=`<h4>Documentos das pastas</h4><div class="setor-hub-grid"><div class="sq-card ${v?'ac-venc':''}" data-ac="1" role="button" tabindex="0" style="cursor:pointer;border-top:5px solid #0A1428"><div class="sq-top"><span style="width:38px;height:38px;border-radius:11px;background:#0A1428;color:#fff;display:inline-flex;align-items:center;justify-content:center"><span style="width:20px;height:20px;display:block">${typeof iconeDe==='function'?iconeDe('documentos'):''}</span></span></div><div class="sq-tit">Documentos da empresa e da equipe</div><div class="sq-sub">${plural(L.length,'documento','documentos')}${v?' · '+plural(v,'vencido','vencidos'):''}${p?' · '+plural(p,'vence','vencem')+' em 60 dias':''}</div></div></div>`; G0.appendChild(g); const c=g.querySelector('.sq-card'); c.onclick=()=>telaDocs(nome); c.onkeydown=e=>{ if(e.key==='Enter') telaDocs(nome); }; }).catch(e=>console.warn('documentos do setor',e)); });
/* gaveta de registro: texto longo em largura inteira, alinhado à esquerda */
new MutationObserver(()=>document.querySelectorAll('#ja-corpo .ja-campo:not([data-ac])').forEach(c=>{ c.dataset.ac=1; const b=c.querySelector('b'); if(b&&b.textContent.length>70) c.classList.add('ac-longo'); })).observe(document.body,{childList:true,subtree:true});
window.acervoConferir=(txt,ops)=>conferirTexto(txt,ops||{}); window.acervoTeste={lerExigencia,gruposDe,diametro,unid,buscar,comprova,indexar,especificos,nomeG};
})();
