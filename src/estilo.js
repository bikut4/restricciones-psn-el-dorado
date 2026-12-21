/* ===== v96: manual de estilo visual, el mismo en todas las aplicaciones =====
   Una sola pieza que comparten el menú de inicio, las cuatro secciones, Swing gate y el estudio
   de restricciones (todas viven en bikut4.github.io, así que leen el mismo localStorage).
   - La paleta y los colores propios se eligen SOLO en el menú de inicio (clave psn_v96_estilo).
   - Claro / oscuro es el único botón visual dentro de cada aplicación (clave psn_theme_eldorado_v27).
   Cada paleta trae las 14 variables del manual; si el modo elegido no es el de la paleta, se usan
   las superficies neutras del otro modo y se conservan los colores de marca.
   Variables que deja en :root: --bg-app --bg-surface --bg-surface-2 --bg-hover --border-color
   --border-strong --text-primary --text-secondary --text-muted --primary --primary-hover --accent
   --gold --success --danger, sus versiones *-soft, --hero-grad, --brand-grad, --shadow-sm,
   --shadow-lg, --on-primary y --r. */
(function(){
  if(window.ESTILO)return;
  var KEY='psn_v96_estilo',TKEY='psn_theme_eldorado_v27';
  var V=['--bg-app','--bg-surface','--bg-surface-2','--bg-hover','--border-color','--border-strong','--text-primary','--text-secondary','--text-muted','--primary','--primary-hover','--accent','--gold','--success'];
  function p(a){var o={};for(var i=0;i<V.length;i++)o[V[i]]=a[i];return o;}
  var PALS={
    lavanda:{name:'Lavanda',desc:'Por defecto · azul y violeta',light:true,grad:['#3b8cf2','#4f46e5 55%','#5b21d6'],
      v:p(['#eef1fa','#ffffff','#f3f5fc','#e8ebf8','#e3e7f4','#cfd5ec','#1e1b4b','#3f4470','#6b7194','#5b3df5','#4a2ee0','#2f7cf6','#d97706','#059669'])},
    obsidiana:{name:'Obsidiana y carmesí',desc:'Alto contraste',light:false,
      v:p(['#0b0f19','#121826','#192234','#212c42','#263248','#374766','#f1f5f9','#cbd5e1','#94a3b8','#e11d48','#f43f5e','#06b6d4','#f59e0b','#10b981'])},
    neon:{name:'Cyberpunk neón',desc:'Ultravioleta y magenta',light:false,
      v:p(['#090714','#110d24','#191336','#241b4d','#2e2261','#43328a','#f8fafc','#e2e8f0','#a5b4fc','#ec4899','#f472b6','#00f0ff','#facc15','#00e599'])},
    astral:{name:'Astral y esmeralda',desc:'Pizarra y verde bosque',light:false,
      v:p(['#0a1412','#101f1c','#162b27','#1f3b35','#264740','#346158','#f0fdf4','#cbd5e1','#94a3b8','#10b981','#34d399','#f59e0b','#fbbf24','#22c55e'])},
    cobalto:{name:'Cobalto profundo',desc:'Zafiro y violeta',light:false,
      v:p(['#0a1020','#111a33','#182447','#21315e','#283c73','#385299','#f1f5f9','#cbd5e1','#93c5fd','#3b82f6','#60a5fa','#8b5cf6','#f59e0b','#10b981'])},
    nebulosa:{name:'Nebulosa',desc:'Espacio profundo, violeta y estrellas',light:false,grad:['#0b1b4d','#4c1d95 50%','#be185d'],
      v:p(['#070b1f','#0e1430','#151d42','#1e2856','#26316a','#36448c','#eef2ff','#c7d2fe','#8b93c9','#8b5cf6','#a78bfa','#38bdf8','#fbbf24','#34d399'])},
    institucional:{name:'Institucional',desc:'Azul marino y dorado, sobrio para presentaciones técnicas',light:true,grad:['#071f4a','#0b3d91 60%','#0f7fc1'],
      v:p(['#f3f5f8','#ffffff','#eef2f7','#e3e9f1','#dbe2ec','#c3cedd','#0b1f3a','#33465f','#64748b','#0b3d91','#082f70','#0f7fc1','#c99700','#1f8a4c'])},
    cielo:{name:'Cielo despejado',desc:'Azul petróleo y celeste',light:true,
      v:p(['#eef7fb','#ffffff','#f1f8fc','#e1f0f8','#d5e8f2','#b9d6e6','#0c2a3a','#2f4f60','#5f7f90','#0e7490','#0b5f76','#2563eb','#d97706','#059669'])},
    aurora:{name:'Aurora',desc:'Astronomía clara: violeta y cian',light:true,grad:['#1e1b4b','#6d28d9 55%','#db2777'],
      v:p(['#f4f2fb','#ffffff','#f6f4fd','#ebe7f8','#e2ddf3','#cdc5ea','#1c1640','#433b6b','#6e6892','#6d28d9','#5b21b6','#0891b2','#ca8a04','#059669'])},
    minimal:{name:'Claro minimalista',desc:'Blanco y carmesí',light:true,
      v:p(['#f8fafc','#ffffff','#f1f5f9','#e2e8f0','#e2e8f0','#cbd5e1','#0f172a','#334155','#64748b','#e11d48','#be123c','#0284c7','#d97706','#059669'])}
  };
  var ORDEN=['lavanda','institucional','cielo','aurora','minimal','obsidiana','neon','astral','cobalto','nebulosa'];
  /* superficies neutras para usar una paleta en el modo que no es el suyo */
  var NEUTRO_CLARO=['#f4f6fb','#ffffff','#f1f4f9','#e7ebf3','#e2e8f0','#cbd5e1','#0f172a','#334155','#64748b'];
  var NEUTRO_OSCURO=['#0b0f19','#121826','#192234','#212c42','#263248','#374766','#f1f5f9','#cbd5e1','#94a3b8'];

  function hx(h){h=String(h||'').replace('#','');if(h.length===3)h=h.replace(/./g,'$&$&');var n=parseInt(h.slice(0,6),16);return isNaN(n)?[0,0,0]:[n>>16&255,n>>8&255,n&255];}
  function th(c){return '#'+c.map(function(x){x=Math.max(0,Math.min(255,Math.round(x)));return (x<16?'0':'')+x.toString(16);}).join('');}
  function mezcla(a,b,t){a=hx(a);b=hx(b);return th([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t]);}
  function aclara(c,t){return mezcla(c,'#ffffff',t);}
  function oscurece(c,t){return mezcla(c,'#000000',t);}
  function rgba(c,a){var r=hx(c);return 'rgba('+r[0]+','+r[1]+','+r[2]+','+a+')';}
  function luz(c){var r=hx(c);return (0.299*r[0]+0.587*r[1]+0.114*r[2])/255;}
  function esClaro(c){var r=hx(c);return (r[0]+r[1]+r[2])/3>0x88;}

  function tono(c){var r=hx(c).map(function(x){return x/255;}),mx=Math.max.apply(0,r),mn=Math.min.apply(0,r),d=mx-mn,h=0;
    if(!d)return -1;if(mx===r[0])h=((r[1]-r[2])/d)%6;else if(mx===r[1])h=(r[2]-r[0])/d+2;else h=(r[0]-r[1])/d+4;h*=60;return h<0?h+360:h;}
  function lejos(a,b,m){var x=tono(a),y=tono(b);if(x<0||y<0)return true;var d=Math.abs(x-y);return Math.min(d,360-d)>=m;}
  function elige(cands,usados,m){for(var i=0;i<cands.length;i++){var ok=true;for(var j=0;j<usados.length;j++)if(!lejos(cands[i],usados[j],m)){ok=false;break;}if(ok)return cands[i];}return cands[cands.length-1];}
  function mapa(v,dark){
    var ok=v['--success'],bad=dark?'#f87171':'#dc2626',warn=v['--gold'],fijos=[ok,bad,warn];
    var con=elige([v['--accent'],v['--primary'],dark?'#60a5fa':'#2563eb'],fijos,34);
    var rem=elige([v['--primary'],v['--accent'],dark?'#a78bfa':'#7c3aed',dark?'#e879f9':'#c026d3'],fijos.concat([con]),34);
    var r={'--m-con':con,'--m-rem':rem,'--m-ok':ok,'--m-bad':bad,'--m-warn':warn};
    r['--m-fondo']=dark?mezcla(v['--bg-app'],'#000000',.15):v['--bg-app'];
    r['--m-zona']=v['--bg-surface'];r['--m-zona-borde']=v['--border-strong'];
    r['--m-zona-rem']=mezcla(v['--bg-surface'],rem,dark?.10:.06);r['--m-zona-rem-borde']=mezcla(v['--border-strong'],rem,.35);
    r['--m-zona-carga']=mezcla(v['--bg-surface'],warn,dark?.06:.05);r['--m-zona-carga-borde']=mezcla(v['--border-strong'],warn,.25);
    r['--m-edif']=v['--bg-hover'];r['--m-edif-borde']=v['--border-strong'];r['--m-calle']=v['--bg-surface-2'];
    r['--m-texto']=v['--text-primary'];r['--m-texto-suave']=v['--text-muted'];r['--m-halo']=dark?v['--bg-app']:'#ffffff';
    r['--m-icono']=v['--text-muted'];
    return r;
  }
  function lee(){var o=null;try{o=JSON.parse(localStorage.getItem(KEY)||'null');}catch(e){}
    o=o&&typeof o==='object'?o:{};if(!PALS[o.pal]&&o.pal!=='propia')o.pal='lavanda';return o;}
  function guarda(o){try{localStorage.setItem(KEY,JSON.stringify(o));}catch(e){}aplica();}
  function oscuroGuardado(){var v=null;try{v=localStorage.getItem(TKEY);}catch(e){}
    if(v===null)return !!(window.matchMedia&&matchMedia('(prefers-color-scheme:dark)').matches);return v==='1';}
  /* paleta personalizada (sección 4 del manual): 5 selectores */
  function propia(c){
    var bg=c.bg||'#eef1fa',cl=esClaro(bg),v={};
    if(cl){var n=NEUTRO_CLARO;v={'--bg-app':bg,'--bg-surface':'#ffffff','--bg-surface-2':mezcla(bg,'#ffffff',.55),'--bg-hover':mezcla(bg,'#000000',.03),
      '--border-color':mezcla(bg,'#000000',.05),'--border-strong':mezcla(bg,'#000000',.13),'--text-primary':n[6],'--text-secondary':n[7],'--text-muted':n[8]};}
    else v={'--bg-app':bg,'--bg-surface':aclara(bg,.10),'--bg-surface-2':aclara(bg,.18),'--bg-hover':aclara(bg,.28),'--border-color':aclara(bg,.34),
      '--border-strong':aclara(bg,.48),'--text-primary':'#f1f5f9','--text-secondary':'#cbd5e1','--text-muted':'#94a3b8'};
    v['--primary']=c.primary||'#5b3df5';v['--primary-hover']=aclara(v['--primary'],.22);
    v['--accent']=c.accent||'#2f7cf6';v['--gold']=c.gold||'#d97706';v['--success']=c.success||'#059669';
    return {name:'Personalizada',light:cl,v:v};
  }
  function tokens(dark){
    var o=lee(),pal=o.pal==='propia'?propia(o.cus||{}):PALS[o.pal],v={},k;
    for(k in pal.v)v[k]=pal.v[k];
    if(!!pal.light===!!dark){ /* el modo no es el de la paleta: superficies neutras del otro modo */
      var n=dark?NEUTRO_OSCURO:NEUTRO_CLARO;for(var i=0;i<9;i++)v[V[i]]=n[i];
      if(o.pal==='propia'&&o.cus&&o.cus.bg){ /* un poco del tono del fondo elegido */
        var t=o.cus.bg;for(var j=0;j<6;j++)v[V[j]]=mezcla(v[V[j]],t,dark?.10:.18);}
      if(!dark&&luz(v['--primary'])>.62)v['--primary']=oscurece(v['--primary'],.25);
      if(dark&&luz(v['--primary'])<.28)v['--primary']=aclara(v['--primary'],.28);
      v['--primary-hover']=dark?aclara(v['--primary'],.18):oscurece(v['--primary'],.12);
    }
    v['--danger']=dark?'#fb7185':'#e11d48';
    v['--primary-soft']=rgba(v['--primary'],.16);v['--accent-soft']=rgba(v['--accent'],.16);
    v['--gold-soft']=rgba(v['--gold'],.16);v['--success-soft']=rgba(v['--success'],.16);
    v['--danger-soft']=rgba(v['--danger'],dark?.15:.10);
    var g=(o.pal!=='propia'&&pal.grad)?pal.grad:[oscurece(v['--primary'],.38)+' 0%',v['--primary']+' 52%',oscurece(v['--accent'],.30)+' 100%'];
    v['--hero-grad']='linear-gradient(135deg,'+g.join(',')+')';
    v['--brand-grad']='linear-gradient(135deg,'+v['--primary']+' 0%,'+v['--accent']+' 58%,'+v['--gold']+' 100%)';
    v['--on-primary']=luz(v['--primary'])>.66?'#0f172a':'#ffffff';
    /* colores del mapa con su papel fijo (manual, sección 2): contacto, remota, elegida, no se puede
       usar, con límite. Salen de la paleta, pero se eligen tonos que no se confundan entre sí. */
    var M=mapa(v,dark);for(k in M)v[k]=M[k];
    v['--shadow-sm']=dark?'0 4px 14px rgba(0,0,0,.35)':'0 6px 22px rgba(46,50,120,.07)';
    v['--shadow-lg']=dark?'0 22px 46px rgba(0,0,0,.7)':'0 24px 54px rgba(46,50,120,.2)';
    v['--r']='20px';
    v.__g0=String(g[0]).split(' ')[0];
    return v;
  }
  function aplica(dark){
    if(dark===undefined)dark=oscuroGuardado();
    var v=tokens(dark),s=document.documentElement.style;
    for(var k in v)if(k.indexOf('--')===0)s.setProperty(k,v[k]);
    document.documentElement.classList.toggle('est-oscuro',!!dark);
    var m=document.querySelector('meta[name=theme-color]');if(m)m.content=v.__g0;
    try{document.dispatchEvent(new CustomEvent('estilo'));}catch(e){}
    return v;
  }
  window.ESTILO={PALS:PALS,ORDEN:ORDEN,KEY:KEY,TKEY:TKEY,lee:lee,guarda:guarda,aplica:aplica,tokens:tokens,
    oscuroGuardado:oscuroGuardado,propia:propia};
  /* si se cambia en otra pestaña (el menú de inicio, por ejemplo), se ve aquí al instante */
  addEventListener('storage',function(e){if(e.key===KEY||e.key===null)aplica();});
  aplica();
})();
