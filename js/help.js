(function(root){
  'use strict';
  const FFS=root.FFS;
  const models=new WeakMap();
  const mm=n=>FFS.formatNum(n)+' мм';
  // Presentation uses existing selection result; no separate technological classification.
  FFS.polytexHelpModel=function(s,tooling){
    const max=s.B2+Math.max(0,s.B2tolP);
    const choices=tooling.text.replace(/^Polytex оснастка\s*/,'').split(';').map(x=>x.trim());
    const limits=[['Малая','маленькие',210,120],['Средняя','средние',290,200],['Большая','большие',320,290]];
    const selected=limits.filter(x=>choices.some(c=>c.startsWith(x[1]))&&!tooling.text.includes('вне'));
    return {title:'Подбор оснастки Polytex',status:tooling.cls==='pill-warn'?'Требует уточнения':'Предварительный подбор',tone:tooling.cls==='pill-warn'?'warn':'info',
      rows:[['Лицо B1',mm(s.B1)],['Фальц B2',mm(s.B2)],['Допуск B2','−'+FFS.formatNum(Math.abs(s.B2tolM))+' / +'+FFS.formatNum(s.B2tolP)+' мм'],['Максимальный B2',mm(max)]],
      table:{headers:['Тип','Мин. B1','Макс. B2'],rows:limits.map(x=>({cells:[x[0],mm(x[2]),mm(x[3])],selected:selected.includes(x)}))},
      items:selected.length?selected.map(x=>{const edge=s.B1<x[2],reserve=x[3]-max;return {tone:edge||reserve<0?'warn':'ok',text:x[0]+': '+[edge?'B1 на пределе, уточнить в цехе':null,reserve<0?'B2 с допуском выше предела на '+mm(-reserve):'запас по B2 '+mm(reserve)].filter(Boolean).join('; ')};}):[{tone:'warn',text:'Подходящий класс не найден. Уточните оснастку в цехе.'}],
      note:'Пределы и классы — действующие правила калькулятора, не подтверждение запуска заказа.'};
  };
  FFS.setHelp=function(el,model){
    if(!el)return;
    models.set(el,model);el.dataset.helpTitle=model.title;el.removeAttribute('title');
    if(active===el&&!popup.hidden)render(el);
  };
  let popup,active=null,timer=null,hovered=null,focused=null;
  const node=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!=null)n.textContent=txt;return n;};
  function render(el){
    const m=models.get(el)||{title:el.dataset.helpTitle,body:el.dataset.help};
    const children=[node('div','help-pop-title',m.title)];
    if(m.status)children.push(node('div','help-pop-status help-pop-'+(m.tone||'info'),m.status));
    if(m.body)children.push(node('p','help-pop-body',m.body));
    if(m.rows){const dl=node('dl','help-pop-values');for(const [k,v] of m.rows)dl.append(node('dt','',k),node('dd','',v));children.push(dl);}
    if(m.table){
      const table=node('table','help-pop-table'),head=node('thead'),tr=node('tr');
      for(const h of m.table.headers){const th=node('th','',h);th.scope='col';tr.append(th);}
      head.append(tr);table.append(head);
      const body=node('tbody');
      for(const row of m.table.rows){const tr=node('tr',row.selected?'help-pop-selected':'');for(const cell of row.cells)tr.append(node('td','',cell));body.append(tr);}
      table.append(body);children.push(table);
    }
    if(m.items?.length){const list=node('ul','help-pop-list');for(const item of m.items)list.append(node('li','help-pop-'+(item.tone||'info'),item.text));children.push(list);}
    if(m.note)children.push(node('p','help-pop-note',m.note));
    popup.replaceChildren(...children);popup.classList.toggle('help-pop-wide',!!m.table||!!m.rows);
    popup.hidden=false;position();
  }
  function position(){
    if(!active||popup.hidden)return;
    const r=active.getBoundingClientRect(),p=popup.getBoundingClientRect(),gap=8;
    let left=Math.min(r.left,innerWidth-p.width-gap);
    let top=r.bottom+gap;
    if(top+p.height>innerHeight-gap&&r.top-p.height-gap>=gap)top=r.top-p.height-gap;
    popup.style.left=Math.max(gap,left)+'px';
    popup.style.top=Math.max(gap,Math.min(top,innerHeight-p.height-gap))+'px';
  }
  function close(){
    clearTimeout(timer);
    if(active){
      const ids=(active.getAttribute('aria-describedby')||'').split(/\s+/).filter(x=>x&&x!==popup.id);
      if(ids.length)active.setAttribute('aria-describedby',ids.join(' '));else active.removeAttribute('aria-describedby');
    }
    active=null;popup.hidden=true;
  }
  function show(el,delay=300){
    clearTimeout(timer);
    if(active===el&&!popup.hidden)return;
    close();
    timer=setTimeout(()=>{
      if(!el.isConnected||!el.getClientRects().length)return;
      active=el;const ids=new Set((el.getAttribute('aria-describedby')||'').split(/\s+/).filter(Boolean));ids.add(popup.id);el.setAttribute('aria-describedby',[...ids].join(' '));render(el);
    },delay);
  }
  function find(e){return e instanceof Element?e.closest('[data-help-title]'):null;}
  function focusTarget(e){return find(e)||e?.closest?.('label')?.matches('[data-help-title]')&&e.closest('label')||(e?.id&&[...document.querySelectorAll('label[data-help-title]')].find(l=>l.htmlFor===e.id))||null;}
  FFS.initHelp=function(){
    popup=FFS.$('tooling-hint');
    document.addEventListener('pointerover',e=>{const el=find(e.target);if(!el||el===find(e.relatedTarget))return;hovered=el;show(el);});
    document.addEventListener('pointerout',e=>{const el=find(e.target);if(!el||el===find(e.relatedTarget))return;if(hovered===el)hovered=null;if(focused!==el)close();});
    document.addEventListener('focusin',e=>{const el=focusTarget(e.target);if(el){focused=el;show(el,100);}});
    document.addEventListener('focusout',e=>{const el=focusTarget(e.target);if(focused===el)focused=null;if(hovered!==el)close();});
    document.addEventListener('keydown',e=>{if(e.key==='Escape'){hovered=null;focused=null;close();}});
    document.addEventListener('pointerdown',()=>{hovered=null;close();});
    document.addEventListener('scroll',close,true);root.addEventListener('resize',close);
  };
})(window);
