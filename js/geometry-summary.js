(function (root) {
  'use strict';
  const FFS = root.FFS;
  const mm = n => FFS.formatNum(n) + ' мм';
  const signed = n => (n > 0 ? '+' : '') + mm(n);
  // Presentation only. All decisions use existing calculation helpers.
  FFS.geometrySummaryModel = function (s, g, balance, back, tooling, channel, widthError) {
    const sections = [];
    const section = (title, status, statusText, rows, note) => sections.push({title,status,statusText,rows,note});
    section('Баланс ширины', balance.status, balance.status === 'ok' ? 'Размеры сходятся' : 'Размеры не сходятся', [
      ['Ширина исходного полотна B',mm(s.B)],
      ['Сумма участков',mm(g.sumB)],
      ['Разница B − сумма',signed(balance.raw)],
      ['Способ расчёта',s.autoB ? 'Автоматически B' : s.autoB4 ? 'Автоматически B4' : 'Ручной ввод']
    ], balance.status === 'err' ? balance.printText + '. Проверьте размеры участков.' : 'Это проверка арифметики, а не допуск на производство. Допуск сравнения: менее 0,5 мм.');
    section('Ограничение линии FFS',widthError?'err':'ok',widthError?'Предел превышен':'Предел соблюдён',[
      ['Максимальная ширина',mm(FFS.MAX_MACHINE_WEB_WIDTH)],
      [widthError?'Превышение':'Запас до предела',mm(Math.abs(FFS.MAX_MACHINE_WEB_WIDTH-s.B))]
    ],widthError?widthError.text:'Проверяется только ширина исходного полотна.');
    const foldsOk=s.B2<s.B1;
    const flapOk=g.b3Net<=s.B1 && s.B4>=0 && s.B4<=s.B1;
    section('Формирование рукава',back.status==='err'||!foldsOk||!flapOk?'err':'ok',back.status==='err'||!foldsOk||!flapOk?'Проверьте геометрию':'Размеры клапанов и фальцев согласованы',[
      ['Лицо B1',mm(s.B1)],
      ['Фальц B2 (один участок)',mm(s.B2)],
      ['Внешний клапан B3 без T1',mm(g.b3Net)],
      ['Внутренний клапан B4',s.B4<0?'Не хватает '+mm(-s.B4):mm(s.B4)],
      [back.kind==='gap'?'Зазор между клапанами':back.kind==='overlap'?'Нахлёст клапанов':'Разница при закрытии тыла',back.kind==='gap'?mm(-back.overlap):back.kind==='overlap'?mm(back.overlap):signed(back.overlap)],
      ['Фальц относительно лица',foldsOk?'B2 меньше B1':'B2 не меньше B1']
    ],(s.t1InB3?'Введённый B3 включает T1. ':'Введённый B3 не включает T1. ')+(back.kind==='gap'?'Клапаны не закрывают тыл. ':back.kind==='overlap'?'Нахлёст сам по себе не ошибка. ':'Клапаны сходятся по принятому критерию. ')+(!flapOk?'Проверьте ширину клапанов. ':'')+(!foldsOk?'Уменьшите B2 или проверьте B1.':''));
    const seamRows=['S1','S2','S3'].map(k=>[k,s[k]?mm(g['seam'+k]):'Не используется']);
    if(channel)seamRows.push(['Расстояние S1–S3',mm(channel.width)]);
    const seamWarnings=FFS.seamPitchWarnings(s,g).concat(FFS.seamCoincidenceWarnings(s,g));
    const seamErr=g.seamErrors.length>0 || channel?.status==='err';
    const seamWarn=seamWarnings.length>0 || channel?.status==='warn';
    section('Продольные швы',seamErr?'err':seamWarn?'warn':'info',seamErr?'Шов вне допустимой зоны':seamWarn?'Есть предупреждения':s.S1||s.S2||s.S3?'Координаты рассчитаны':'Все швы отключены',seamRows,
      'Координаты от наружного края T1. Номинальный шаг 35 мм; S1–S3 — 70 мм.'+(seamErr?' Проверьте швы во вкладке «Проверка».':seamWarn?' Отклонения указаны во вкладке «Проверка».':''));
    const minB2=s.B2-Math.abs(s.B2tolM),maxB2=s.B2+Math.max(0,s.B2tolP);
    section('Оснастка Polytex',tooling.cls==='pill-warn'?'warn':'info',tooling.cls==='pill-warn'?'Требует уточнения':'Предварительный подбор',[
      ['Ширина лица B1',mm(s.B1)],
      ['Номинал B2',mm(s.B2)],
      ['B2 с учётом допусков',mm(minB2)+' … '+mm(maxB2)],
      ['Результат подбора',tooling.text.replace(/^Polytex оснастка\s*/, '')]
    ],tooling.detail+'. Диапазоны оснастки в калькуляторе предварительные; подтвердите применимость на линии.');
    const layoutRows=[['Лицо на полотне',mm(g.s4)+' … '+mm(g.s5)],['Ось лица',mm(g.xCenter)],['Кромка T1 на чертеже',s.mirror2d?'Справа':'Слева'],['Ориентация условной подписи',s.scheme==='A2'?'A2 — 180°':'A1 — прямо']];
    if(s.transOn){
      const tr=FFS.getTransverseGeom(s);
      layoutRows.push(['Полный шаг A',mm(s.A)],['Верхний / нижний шов',mm(s.topSeal)+' / '+mm(s.botSeal)],['Мёртвая зона с каждой стороны',mm(tr.dz)],['Чистая зона по длине',mm(tr.effA)]);
    }
    section('Координаты и ориентация','info','',layoutRows,'Зеркало меняет вид, но не координаты. Ориентация ОМ задаётся отдельно.');
    return sections;
  };

  FFS.renderGeometrySummary = function (s,g,balance,back,tooling,channel,widthError) {
    const target=FFS.$('geo-summary');
    const el=(tag,cls,text)=>{
      const node=document.createElement(tag);
      if(cls)node.className=cls;
      if(text!=null)node.textContent=text;
      return node;
    };
    const sections=FFS.geometrySummaryModel(s,g,balance,back,tooling,channel,widthError);
    const nodes=sections.map(item=>{
      const block=el('section','calc-summary-section');
      const heading=el('div','calc-summary-heading');
      heading.append(el('h3','',item.title));
      if(item.statusText)heading.append(el('span','calc-summary-status calc-summary-'+item.status,item.statusText));
      block.append(heading);
      const dl=el('dl','calc-summary-values');
      for(const [name,value] of item.rows){dl.append(el('dt','',name),el('dd','',value));}
      block.append(dl,el('p','calc-summary-note',item.note));
      return block;
    });
    target.replaceChildren(...nodes);
  };
})(window);
