/* ===== v128: textos editables =====
   Una sola pieza que llevan el menú de inicio, todas las secciones, el editor (textos/), Swing gate y
   el estudio de restricciones (copia idéntica en los tres repositorios, como estilo.js).
   No cambia el código: vigila lo que se escribe en pantalla y, si ese texto tiene un cambio
   guardado, lo muestra cambiado.  Sin cambios guardados no vigila nada (cero costo).
   - Cambios de este equipo: clave psn_v128_textos {t:{texto original: texto nuevo}, g:{guía}}.
   - Publicados para todos: textos.json en la raíz del repositorio (copia en psn_v128_textos_pub).
     Mandan los de este equipo.  Aquí no hay ninguna clave de GitHub.
   - En un texto con datos que cambian, {1} {2}… es el dato.  En la clave, {#1} solo acepta números.
   - Guía: clave «página|título original» → {t,d}; en d, [Botón] o [rojo|mal] es una pastilla. */
(function(){
  if(window.TXT)return;
  var KEY='psn_v128_textos',PUB='psn_v128_textos_pub',ATR=['title','placeholder','aria-label','data-label','alt'];
  var mio,pub,T={},G={},EX,PAT,MEMO,obs=null,listo=false,avisos=[];
  var norm=function(s){return String(s).replace(/\s+/g,' ').trim();};
  function limpia(o){var r={t:{},g:{}},k;if(!o||typeof o!=='object')return r;
    for(k in o.t||{})if(typeof o.t[k]==='string'&&norm(k))r.t[norm(k)]=o.t[k];
    for(k in o.g||{}){var x=o.g[k];if(x&&typeof x.t==='string'&&typeof x.d==='string')r.g[k]={t:x.t,d:x.d};}
    return r;}
  function lee(k){try{return limpia(JSON.parse(localStorage.getItem(k)||'null'));}catch(e){return limpia();}}
  function guarda(){try{localStorage.setItem(KEY,JSON.stringify(mio));return true;}catch(e){return false;}}

  /* ---- qué texto va por cuál ---- */
  var esc=function(s){return s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');},HUECO=/\{#?\d+\}/g;
  var letras=function(s){return (s.match(/\p{L}/gu)||[]).length;};
  function compila(){
    T={};G={};var k;
    for(k in pub.t)T[k]=pub.t[k];for(k in mio.t)T[k]=mio.t[k];
    for(k in pub.g)G[k]=pub.g[k];for(k in mio.g)G[k]=mio.g[k];
    EX=new Map();PAT=[];MEMO=new Map();
    var tramos=[];
    for(k in T){var v=T[k];if(quita(k)===v)continue;
      var h=k.match(HUECO);if(!h){EX.set(k,{k:k,v:v});continue;}
      var p=k.split(HUECO),q=v.split(HUECO),hv=v.match(HUECO)||[];
      PAT.push(patron(k,p,h,v));
      /* si un dato trae su propio formato, el texto queda partido en pantalla: se cambia por tramos */
      if(hv.join()===h.map(quita).join())for(var i=0;i<p.length;i++)for(var j=i;j<p.length;j++){
        if(i===0&&j===p.length-1)continue;
        var pp=p.slice(i,j+1);if(letras(pp.join(''))<4)continue;
        var vv='';for(var m=i;m<=j;m++)vv+=q[m]+(m<j?'{'+(m-i+1)+'}':'');
        if(i===j)tramos.push([norm(pp[0]),{k:k,v:vv.trim()}]);
        else{var x=patron(k,pp,h.slice(i,j),vv.trim());x.tramo=1;tramos.push([null,x]);}}
    }
    tramos.forEach(function(t){if(t[0]===null)PAT.push(t[1]);else if(!EX.has(t[0]))EX.set(t[0],t[1]);});
    PAT.sort(function(a,b){return (a.tramo||0)-(b.tramo||0)||b.p-a.p;});
  }
  function quita(s){return s.replace(/\{#(\d+)\}/g,'{$1}');}
  function patron(k,p,h,v){var r='^';
    for(var i=0;i<p.length;i++){var s=p[i];if(i===0)s=s.replace(/^\s+/,'');if(i===p.length-1)s=s.replace(/\s+$/,'');
      r+=esc(s)+(i<h.length?(h[i][1]==='#'?'([A-Z]{0,3}\\d[\\d.,:]*[A-Z]?)':'(.*?)'):'');}
    return {k:k,v:v,re:new RegExp(r+'$'),p:letras(p.join(''))};}
  /* devuelve {k,v} (clave del cambio y texto listo) o null */
  function busca(s){
    if(/^[\d\s.,:%–—-]*$/.test(s))return null;
    var n=norm(s),r=MEMO.get(n);if(r!==undefined)return r;
    r=EX.get(n)||null;
    if(!r)for(var i=0;i<PAT.length;i++){var m=PAT[i].re.exec(n);
      if(m){r={k:PAT[i].k,v:PAT[i].v.replace(/\{(\d+)\}/g,function(a,d){return m[d]!==undefined?m[d]:a;})};break;}}
    if(MEMO.size>4000)MEMO.clear();MEMO.set(n,r);return r;}
  function tr(s){if(!s||!listo)return s;var r=busca(String(s));return r?r.v:s;}

  /* ---- ponerlo en pantalla ---- */
  var NOD=new WeakMap(),ELS=new WeakMap(),NO={SCRIPT:1,STYLE:1,TEXTAREA:1,NOSCRIPT:1};
  function nodo(n){
    var r=NOD.get(n);if(r&&n.data===r.s)return;
    var p=n.parentNode;if(!p||NO[p.nodeName]||(p.closest&&p.closest('.tx-ui')))return;
    var b=busca(n.data);if(!b){if(r)NOD.delete(n);return;}
    var o=n.data,s=(/^\s*/.exec(o)[0])+b.v+(/\s*$/.exec(o)[0]);
    NOD.set(n,{o:o,s:s,k:b.k});if(s!==o)n.data=s;}
  function atrib(el){
    for(var i=0;i<ATR.length;i++){var a=ATR[i],v=el.getAttribute(a);if(!v)continue;
      var M=ELS.get(el),r=M&&M[a];if(r&&r.s===v)continue;
      var b=busca(v);if(!b){if(r)delete M[a];continue;}
      if(el.closest('.tx-ui'))continue;
      if(!M)ELS.set(el,M={});M[a]={o:v,s:b.v,k:b.k};if(b.v!==v)el.setAttribute(a,b.v);}}
  function recorre(raiz){
    if(raiz.nodeType===3)return nodo(raiz);
    if(raiz.nodeType!==1||NO[raiz.nodeName])return;
    atrib(raiz);
    var w=document.createTreeWalker(raiz,5),n;
    while((n=w.nextNode()))n.nodeType===3?nodo(n):atrib(n);}
  function original(){ /* deja todo como lo escribió la aplicación */
    var w=document.createTreeWalker(document.documentElement,5),n,r,a;
    while((n=w.nextNode())){
      if(n.nodeType===3){r=NOD.get(n);if(r){if(n.data===r.s)n.data=r.o;NOD.delete(n);}}
      else{r=ELS.get(n);if(r){for(a in r)if(n.getAttribute(a)===r[a].s)n.setAttribute(a,r[a].o);ELS.delete(n);}}}}
  function aplica(){
    if(!listo)return;
    if(obs)obs.disconnect();
    original();compila();
    if(EX.size||PAT.length){
      recorre(document.documentElement);
      obs=obs||new MutationObserver(function(ms){for(var i=0;i<ms.length;i++){var m=ms[i];
        if(m.type==='characterData')nodo(m.target);
        else if(m.type==='attributes')atrib(m.target);
        else for(var j=0;j<m.addedNodes.length;j++)if(m.addedNodes[j].isConnected)recorre(m.addedNodes[j]);}});
      obs.observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:ATR});}
  }
  function cambio(){compila();aplica();avisos.forEach(function(f){try{f();}catch(e){}});}

  /* ---- guía: pastillas <span class="g-demo x"> como [texto|x] ---- */
  var RXC=/<div class="cols">[\s\S]*$/; /* la tabla de colores de Swing gate no se edita: se conserva al final */
  var aTexto=function(h){return h.replace(RXC,'').replace(/<span class="(?:g-)?demo ?([^"]*)">([\s\S]*?)<\/span>/g,function(a,c,t){return '['+t+(c==='suave'?'':'|'+(c||'pri'))+']';}).replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&').trim();};
  var hx=function(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');};
  var aHtml=function(s,cl){return hx(s).replace(/\[([^\[\]|]+)(?:\|(\w*))?\]/g,function(a,t,c){return '<span class="'+(cl||'g-demo')+' '+(c===undefined?'suave':c==='pri'?'':c)+'">'+t+'</span>';});};
  function paso(pag,t,d){var x=G[pag+'|'+t];return x?[hx(x.t),aHtml(x.d,pag==='swing'?'demo':'')+((RXC.exec(d)||[''])[0])]:[t,d];}

  /* ---- guardar, volver al original, copiar ---- */
  function pon(k,v){k=norm(k);
    if(v===quita(k)||v===null){if(k in pub.t)mio.t[k]=quita(k);else delete mio.t[k];}
    else if(pub.t[k]===v)delete mio.t[k];else mio.t[k]=v;
    var ok=guarda();cambio();return ok;}
  function ponPaso(k,x,ori){
    if(!x||(x.t===ori.t&&x.d===ori.d)){if(pub.g[k])mio.g[k]={t:ori.t,d:ori.d};else delete mio.g[k];}
    else mio.g[k]={t:x.t,d:x.d};
    var ok=guarda();cambio();return ok;}
  function todo(){var o={tipo:'textos-psn',v:1,fecha:new Date().toISOString(),t:{},g:{}},k;
    for(k in T)if(T[k]!==quita(k))o.t[k]=T[k];for(k in G)o.g[k]=G[k];return o;}
  function importa(o,suma){if(!o||typeof o!=='object'||(!o.t&&!o.g))throw new Error('el archivo no es una copia de textos');
    var n=limpia(o),k;if(suma){for(k in n.t)mio.t[k]=n.t[k];for(k in n.g)mio.g[k]=n.g[k];}else mio=n;
    if(!guarda())throw new Error('este navegador no dejó guardar');cambio();return Object.keys(n.t).length+Object.keys(n.g).length;}
  function borra(){mio=limpia();try{localStorage.removeItem(KEY);}catch(e){}cambio();}
  function trae(base){ /* los publicados para todos */
    if(!/^https?:$/.test(location.protocol))return;
    fetch(base+'textos.json',{cache:'no-cache'}).then(function(r){if(!r.ok)throw 0;return r.json();}).then(function(j){
      var n=limpia(j),s=JSON.stringify(n);if(s===JSON.stringify(pub))return;
      pub=n;try{localStorage.setItem(PUB,s);}catch(e){}cambio();}).catch(function(){});}

  mio=lee(KEY);pub=lee(PUB);compila();
  addEventListener('storage',function(e){if(e.key===KEY||e.key===PUB||e.key===null){mio=lee(KEY);pub=lee(PUB);cambio();}});

  /* arranca en una página de la aplicación; base = camino hasta la raíz */
  function inicia(base){
    listo=true;TXT.base=base;
    ['alert','confirm','prompt'].forEach(function(f){var o=window[f];window[f]=function(){var a=[].slice.call(arguments);if(a.length)a[0]=tr(String(a[0]));return o.apply(window,a);};});
    aplica();trae(base);
    if(location.hash==='#textos')setTimeout(function(){try{history.replaceState(null,'',location.pathname+location.search);}catch(e){}tocar(true);},600);
  }

  /* ===== tocar un texto en pantalla para cambiarlo ===== */
  var ui=null,on=false,pausa=false,CSS='.tx-ui{position:fixed;z-index:2147483600;font:14px/1.4 system-ui,sans-serif;color:var(--text-primary,#0f172a);text-align:left}'+
    '.tx-bar{top:max(8px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);display:flex;flex-wrap:wrap;gap:6px;align-items:center;justify-content:center;width:max-content;max-width:calc(100% - 16px);box-sizing:border-box;padding:8px 10px;border-radius:16px;background:var(--bg-surface,#fff);border:2px solid var(--primary,#3b8cf2);box-shadow:0 8px 26px rgba(0,0,0,.28)}'+
    '.tx-bar.abajo{top:auto;bottom:max(8px,env(safe-area-inset-bottom))}'+
    '.tx-ui button,.tx-ui a.tx-b{font:700 13px system-ui,sans-serif;min-height:40px;padding:0 12px;border-radius:12px;border:1px solid var(--border-strong,#cbd5e1);background:var(--bg-surface-2,#f1f5f9);color:var(--text-primary,#0f172a);cursor:pointer;text-decoration:none;display:inline-flex;align-items:center}'+
    '.tx-ui button.pri{background:var(--primary,#3b8cf2);color:var(--on-primary,#fff);border-color:transparent}'+
    '.tx-velo{inset:0;background:rgba(2,6,23,.45);display:flex;align-items:center;justify-content:center;padding:10px;box-sizing:border-box}'+
    '.tx-caja{width:min(560px,100%);max-height:100%;box-sizing:border-box;overflow:auto;background:var(--bg-surface,#fff);border-radius:18px;padding:16px;box-shadow:0 20px 60px rgba(0,0,0,.35)}'+
    '.tx-caja h3{margin:0 0 4px;font-size:17px}.tx-caja p{margin:0 0 10px;color:var(--text-secondary,#475569);font-size:13px}'+
    '.tx-c{margin:0 0 12px}.tx-c>b{display:block;font-size:12px;color:var(--text-muted,#64748b);margin-bottom:3px}'+
    '.tx-c textarea{width:100%;box-sizing:border-box;font:16px/1.4 system-ui,sans-serif;padding:8px 10px;border-radius:10px;border:1px solid var(--border-strong,#cbd5e1);background:var(--bg-app,#fff);color:var(--text-primary,#0f172a);resize:vertical}'+
    '.tx-c small{display:block;color:var(--text-muted,#64748b);font-size:12px;margin-top:3px;overflow-wrap:anywhere}.tx-c label{display:flex;gap:8px;align-items:center;font-size:13px;min-height:32px}'+
    '.tx-pie{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap}.tx-marca{outline:2px dashed var(--primary,#3b8cf2)!important;outline-offset:1px}'+
    '@media print{.tx-ui{display:none}}';
  function el(t,c,x){var e=document.createElement(t);if(c)e.className=c;if(x!==undefined)e.textContent=x;return e;}
  function boton(x,f,c){var b=el('button',c||'',x);b.type='button';b.onclick=f;return b;}
  function tocar(si){
    if(si&&window.CLAVE&&!CLAVE.abierta()){CLAVE.pide('Los textos hacen parte de la aplicación.').then(function(ok){if(ok)tocar(true);});return;} /* v140 */
    on=!!si;pausa=false;if(ui){ui.remove();ui=null;}marca(null);
    if(!on)return;
    if(!document.getElementById('txCss')){var s=el('style');s.id='txCss';s.textContent=CSS;document.head.append(s);}
    ui=el('div','tx-ui tx-bar');document.body.append(ui);barra();}
  function barra(){ui.innerHTML='';
    ui.append(el('b','',pausa?'⏸ Usando la aplicación':'🔤 Toca un texto para cambiarlo'));
    ui.append(boton(pausa?'▶ Seguir':'⏸ Pausar',function(){pausa=!pausa;marca(null);barra();},pausa?'pri':''));
    var a=el('a','tx-b','📋 Lista');a.href=TXT.base+'textos/'+(location.protocol==='file:'?'index.html':'');ui.append(a);
    var mv=boton('⇅',function(){ui.classList.toggle('abajo');});mv.title='Mover esta barra arriba o abajo';mv.setAttribute('aria-label',mv.title);ui.append(mv);
    ui.append(boton('✕ Terminar',function(){tocar(false);}));}
  var ult=null;
  function marca(e){if(ult)ult.classList.remove('tx-marca');ult=e;if(e)e.classList.add('tx-marca');}
  var sirve=function(s){return /[\p{L}\p{Extended_Pictographic}]/u.test(s);};
  function textosDe(e){var r=[],w=document.createTreeWalker(e,4),n;
    while((n=w.nextNode()))if(!NO[n.parentNode.nodeName]&&sirve(n.data)&&n.parentNode.getClientRects().length)r.push(n);return r;}
  function objetivo(ev){
    /* primero el texto que está justo bajo el dedo, aunque deje pasar el toque (avisos, nombres del mapa) */
    var st=el('style');st.textContent='*{pointer-events:auto!important}';document.head.append(st);
    var pila=document.elementsFromPoint(ev.clientX,ev.clientY);st.remove();
    var g=document.createRange(),x=ev.clientX,y=ev.clientY;
    for(var j=0;j<pila.length&&j<8;j++){var q=pila[j];if(q.checkVisibility&&!q.checkVisibility({opacityProperty:true}))continue;
      var ns=[].filter.call(q.childNodes,function(n){if(n.nodeType!==3||!sirve(n.data))return false;g.selectNodeContents(n);
        return [].some.call(g.getClientRects(),function(r){return x>=r.left-3&&x<=r.right+3&&y>=r.top-3&&y<=r.bottom+3;});});
      if(ns.length){var p=q.closest('button,a,label,p,li,h1,h2,h3,summary')||q,t=textosDe(p);return t.length&&t.length<15&&t.indexOf(ns[0])>=0?{e:p,t:t}:{e:q,t:ns};}}
    var e=ev.target;if(!e||e.nodeType!==1)return null;
    for(var i=0;e&&e!==document.body&&i<4;i++,e=e.parentElement){
      t=textosDe(e);if(t.length>14)break;
      if(t.length||ATR.some(function(a){return e.getAttribute(a);}))return {e:e,t:t};}
    return null;}
  var RXN=/(^|[^\p{L}\d.,:{#])([A-Z]{0,3}\d[\d.,:]*\d[A-Z]?|[A-Z]{0,3}\d[A-Z]?)(?![\p{L}\d])/gu;
  function generaliza(s){var i=0;return s.replace(RXN,function(a,p){i++;return p+'{#'+i+'}';});}
  var NOM={title:'Ayuda al pasar el cursor','aria-label':'Lo que lee el lector de pantalla',placeholder:'Texto de ejemplo del campo','data-label':'Nombre del botón',alt:'Descripción de la imagen'};
  function abre(o){
    var F=[],vis={};
    var suma=function(nom,orig,r){var k=r?r.k:norm(orig);if(vis[k])return;vis[k]=1;F.push({nom:nom,k:k,base:norm(orig),nuevo:!r});};
    var gp=window.__guia&&window.__guia.paso&&o.e.closest('#gPaso,#guiaPaso')&&!o.e.closest('button')?window.__guia.paso():null;
    if(!gp){
      o.t.forEach(function(n){var r=NOD.get(n);suma('Texto en pantalla',r?r.o:n.data,r);});
      for(var e=o.e,i=0;e&&i<3;i++,e=e.parentElement){if(i&&!/^(BUTTON|A|LABEL)$/.test(e.nodeName))continue;
        ATR.forEach(function(a){var v=e.getAttribute(a);if(!v)return;var r=(ELS.get(e)||{})[a];suma(NOM[a],r?r.o:v,r);});}
      if(!F.length)return;}
    var velo=el('div','tx-ui tx-velo'),c=el('div','tx-caja');velo.append(c);
    ['keydown','keyup','keypress'].forEach(function(t){velo.addEventListener(t,function(ev){ev.stopPropagation();if(t==='keydown'&&ev.key==='Escape')velo.remove();});});
    c.append(el('h3','',gp?'Cambiar este paso de la guía':'Cambiar texto'));
    c.append(el('p','',gp?'Lo que va entre corchetes, como [☰ Menú], se ve como un botón.':'Cambia en todos los lugares donde aparece este mismo texto.'));
    var campos=[];
    var campo=function(nom,val,orig){var d=el('div','tx-c');d.append(el('b','',nom));var ta=el('textarea');ta.value=val;ta.rows=Math.min(8,Math.max(1,Math.ceil(val.length/48)));ta.setAttribute('aria-label',nom);d.append(ta);
      var s=el('small','','Original: '+orig);d.append(s);c.append(d);return {d:d,ta:ta,s:s};};
    if(gp){var ori={t:gp.t,d:aTexto(gp.d)},ya=G[gp.k]||ori,a1=campo('Título',ya.t,ori.t),a2=campo('Explicación',ya.d,ori.d);
      campos.push(function(){ponPaso(gp.k,{t:a1.ta.value.trim(),d:a2.ta.value.trim()},ori);window.__guia.repinta();});
      var vo=function(){a1.ta.value=ori.t;a2.ta.value=ori.d;};
    }else{var vos=[];F.forEach(function(f){
        var x=campo(f.nom,f.nuevo?f.base:T[f.k],quita(f.k)),gen=f.nuevo?generaliza(f.base):f.k,chk=null;
        if(f.nuevo&&gen!==f.base){var l=el('label');chk=el('input');chk.type='checkbox';chk.checked=true;l.append(chk,'Los números cambian solos ({1}, {2}… es el dato)');x.d.append(l);
          var p=function(){f.k=chk.checked?gen:f.base;x.ta.value=quita(f.k);x.s.textContent='Original: '+quita(f.k);};chk.onchange=p;p();}
        vos.push(function(){x.ta.value=quita(f.k);});
        campos.push(function(){var v=x.ta.value.replace(/\s*\n\s*/g,' ').trim(),antes=f.nuevo?quita(f.k):T[f.k];if(v!==antes)pon(f.k,v);});});
      vo=function(){vos.forEach(function(g){g();});};}
    var pie=el('div','tx-pie');pie.append(boton('↺ Original',vo),boton('Cancelar',function(){velo.remove();}),boton('Guardar',function(){campos.forEach(function(g){g();});velo.remove();},'pri'));
    c.append(pie);document.body.append(velo);c.querySelector('textarea').focus();}
  ['pointerdown','pointerup','mousedown','mouseup','touchstart','touchend','dblclick','contextmenu','click'].forEach(function(t){
    addEventListener(t,function(ev){
      if(!on||pausa||(ev.target.closest&&ev.target.closest('.tx-ui')))return;
      ev.stopImmediatePropagation();
      if(t==='mousedown'||t==='click')ev.preventDefault();
      if(t==='click'){marca(null);var o=objetivo(ev);if(o)abre(o);}
    },{capture:true,passive:false});});
  addEventListener('pointerover',function(ev){if(!on||pausa||ev.pointerType==='touch')return;var e=ev.target;
    marca(e.closest&&!e.closest('.tx-ui')&&e!==document.body&&textosDe(e).length&&textosDe(e).length<15?e:null);},true);

  window.TXT={KEY:KEY,PUB:PUB,inicia:inicia,trae:trae,tr:tr,paso:paso,pon:pon,ponPaso:ponPaso,todo:todo,importa:importa,borra:borra,tocar:tocar,
    quita:quita,norm:norm,aTexto:aTexto,aHtml:aHtml,aviso:function(f){avisos.push(f);},valor:function(k){return T[k];},guia:function(k){return G[k];},
    propios:function(){return mio;},publicados:function(){return pub;},orig:function(n){var r=n&&NOD.get(n);return r&&r.s===n.data?r.o:n?n.data:'';},base:''};
})();
