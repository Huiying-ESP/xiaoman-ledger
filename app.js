import * as D from './domain.js';
import * as S from './store.js';
import {encryptBackup,decryptBackup,entryCSV,historyCSV,download} from './files.js';
const $=(q,r=document)=>r.querySelector(q),app=$('#app'),layer=$('#modal-layer');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>(n/100).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
const icon=n=>`<svg class="icon" aria-hidden="true"><use href="#i-${n}"/></svg>`;
let book,page='home',month=today().slice(0,7),period='month',kind='expense',form=null,busy=false,draftQueue=Promise.resolve(),pendingRestore=null,offline='正在准备离线资源',persistent='';
const APP_VERSION='2026.11.22.3';
let updateAvailable=false;
const getCat=id=>book.categories.find(c=>c.id===id);
const parents=(type,active=true)=>book.categories.filter(c=>!c.parent&&c.type===type&&(!active||c.active));
const title=t=>t==='expense'?'支出':'收入';
const amountInput=(id,label,value='',extra='')=>`<label class="field">${label}<input id="${id}" name="${id}" inputmode="decimal" value="${esc(value)}" ${extra}></label>`;
function toast(message){$('#toast').textContent=message;$('#toast').classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('#toast').classList.remove('show'),3500);}
function close(){layer.hidden=true;layer.innerHTML='';}
function sheet(name,content){layer.hidden=false;layer.innerHTML=`<section class="sheet" role="dialog" aria-modal="true" aria-label="${esc(name)}"><div class="sheet-handle"></div><div class="sheet-header"><h2>${name}</h2><button data-action="close" aria-label="关闭">${icon('close')}</button></div>${content}<p class="form-message" id="sheet-error" role="alert"></p></section>`;}
function error(e){const target=$('#sheet-error')||$('#entry-error');if(target)target.textContent=e.message;else toast(e.message);}
async function change(fn,options={}){book=await S.update(fn,{expected:book.revision,...options});return book;}
const mascot=()=>'<div class="mascot"><img src="cat.svg" alt="抱着小账本的小猫"></div>';
function monthInput(id='view-month',value=month){return `<input class="month-picker" type="month" id="${id}" value="${value}" aria-label="选择月份">`;}
const categoryPaths={
 '🍙':'M5 3v6q3 4 6 0V3M8 3v18M18 21V3q-5 3-4 10h4',
 '🚇':'M4 9l2-5h12l2 5 1 2v7H3v-7l1-2h16M6 18v2m12-2v2M6 13h2m8 0h2',
 '☕':'M3 6h14v7a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6zM17 8h2a3 3 0 0 1 0 6h-2M3 22h15M7 2v1m5-1v1',
 '🛒':'M3 4h3l3 12h10l2-9H7M10 20h1m6 0h1',
 '🏠':'M2 11l10-9 10 9M5 9v12h5v-7h4v7h5V9',
 '🧻':'M4 7h16l1 14H3zM8 10V6a4 4 0 0 1 8 0v4',
 '💰':'M4 5h16v14H4zM8 9l4 4 4-4M12 13v3M9 14h6'
};
function ledgerIcon(emoji){
 const path=categoryPaths[emoji?.replace('️','')];
 return path?`<svg class="icon" aria-hidden="true"><path d="${path}"/></svg>`:esc(emoji||'🌿');
}
function row(e){const c=getCat(e.category),sub=getCat(e.sub);return `<button class="transaction" data-detail="${esc(e.id)}"><span class="category-icon">${ledgerIcon(c?.emoji)}</span><span class="txn-copy"><span class="txn-title">${esc(c?.name)}${sub?`<small>· ${esc(sub.name)}</small>`:''}</span><span class="txn-note">${esc([e.type==='expense'&&D.paymentSources[e.paymentSource],e.note].filter(Boolean).join(' · ')||'未填写备注')}</span></span><strong class="txn-amount ${e.type==='income'?'income-value':''}">${e.type==='income'?'+':'−'}${fmt(e.amount)}</strong></button>`;}
function totals(s){return `<div class="month-totals"><div><span class="metric-label">${s.expenseComplete?'支出':'已录支出'}</span><b class="metric-value">${fmt(s.expense)}</b></div><div><span class="metric-label">${s.incomeComplete?'收入':'已录收入'}</span><b class="metric-value income-value">${fmt(s.income)}</b></div><div><span class="metric-label">结余</span><b class="metric-value">${s.expenseComplete&&s.incomeComplete?fmt(s.income-s.expense):'待补全'}</b></div></div>`;}
function budgetDial(current,s,budget){
 const a=current?D.allowance(book,today()):null;
 const remaining=budget===null?null:Math.max(0,budget-s.expense);
 const over=budget!==null&&s.expense>budget;
 const ratio=budget&&s.expenseComplete?remaining/budget:0;
 const amount=current?a.daily:remaining;
 const value=budget===null?'未设预算':!s.expenseComplete?'需补全支出':'¥'+fmt(amount);
 const status=budget===null?'设置预算':!s.expenseComplete?'按已录支出计算':over?'已超预算':budget===0?'月预算 ¥0.00':'预算剩余 '+(ratio>0&&ratio<0.01?'不足 1':Math.floor(remaining*100/budget))+'%';
 const ticks=Array.from({length:60},(_,i)=>`<path transform="rotate(${-76+i*152/59} 155 148)" d="M155 9v${i%5===0?30:23}" opacity="${i<Math.round(ratio*60)?1:0.22}"/>`).join('');
 return `<section class="overview">
  <button class="dial" data-action="${budget===null||!current?'budget':'explain'}">
   <svg viewBox="0 0 310 154" aria-hidden="true">${ticks}</svg>
   <span>${current?'剩余日均可用':'本月剩余预算'}</span>
   <strong style="--digits:${Math.max(8,value.length)}">${value}</strong>
   <span>${status}</span>
  </button>
  <button class="budget-info" data-action="budget" aria-label="调整预算，${budget===null?'未设置':'月预算 ¥'+fmt(budget)}">
   <span>${budget===null?'设置月预算':over?'超支 ¥'+fmt(s.expense-budget):'剩余 ¥'+fmt(remaining)} ›</span>
   <span>${current?'本月还剩 '+a.days+' 天':month>today().slice(0,7)?'未来月份':'历史月份'}</span>
  </button>
 </section>`;
}
function receipts(entries){
 const days=new Map();
 for(const e of entries){
  if(!days.has(e.date))days.set(e.date,{total:0,rows:[]});
  const day=days.get(e.date);
  if(e.type==='expense')day.total+=e.amount;
  day.rows.push(row(e));
 }
 const now=today(),yesterday=new Date(now+'T12:00:00Z');
 yesterday.setUTCDate(yesterday.getUTCDate()-1);
 const previous=yesterday.toISOString().slice(0,10);
 return Array.from(days,([date,day])=>`<section class="receipt">
  <div class="day-label"><time datetime="${date}">${date===now?'今天':date===previous?'昨天':date}</time>
  <span>当日支出&nbsp;<strong>¥${fmt(day.total)}</strong></span></div>
  ${day.rows.join('')}
 </section>`).join('');
}
function home(){
 const current=month===today().slice(0,7),s=D.summary(book,month),budget=D.budgetFor(book,month);
 const entries=book.entries.filter(e=>e.date.slice(0,7)===month).sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id));
 const list=receipts(entries),h=book.history[month];
 return `<div class="ledger">
 <header class="ledger-head"><h1>小满记账</h1>
 <label class="ledger-month">${month.slice(0,4)} 年 ${Number(month.slice(5))} 月 ${icon('next')}${monthInput()}</label>
 <button data-action="search" aria-label="查询账目">${icon('search')}</button></header>
 ${budgetDial(current,s,budget)}
${(!s.expenseComplete||!s.incomeComplete)?`<div class="soft-note history-reminder"><p>本月还有历史收支待补全。确实没有的金额可确认为 0。</p><button class="history-reminder-button" data-action="history">去补录 ${icon('next')}</button></div>`:''}${totals(s)}${book.draft?'<div class="draft-banner"><span>有一笔还没记完</span><button data-page="entry" class="small-button">继续填写</button></div>':''}${list||'<div class="empty">这里还没有小记录<br>点「记一笔」，记下今天的生活吧 🌱</div>'}${h?`<button class="history-hint" data-action="history"><span>历史汇总 · 无明细<br>${month}-01 至 ${h.expense?.end||h.income?.end}</span><span>查看 / 修改 →</span></button>`:''}</div>`;}
function newForm(){return {id:crypto.randomUUID(),type:'expense',category:parents('expense')[0]?.id||'',sub:'',amount:'',note:'',date:today()};}
function paymentSourceField(){
 if(form.type!=='expense')return '';
 return `<div role="group" aria-labelledby="payment-source-label">
  <p class="field-title" id="payment-source-label">支出来源（选填）</p>
  <div class="subcategories">${Object.entries(D.paymentSources).map(([value,label])=>{
   const selected=form.paymentSource===value;
   return `<button type="button" class="subcategory ${selected?'selected':''}" data-payment-source="${value}" aria-pressed="${selected}">${label}</button>`;
  }).join('')}</div>
 </div>`;
}
function entry(){if(!form)form=book.draft?{...book.draft}:newForm();const options=parents(form.type).concat(parents(form.type,false).filter(c=>!c.active&&c.id===form.category));const children=book.categories.filter(c=>c.parent===form.category&&(c.active||c.id===form.sub));return `<div class="page-heading"><h1>${book.entries.some(e=>e.id===form.id)?'修改这一笔':'记下这一笔'}</h1><button class="small-button" data-action="discard">${book.entries.some(e=>e.id===form.id)?'取消编辑':'放弃草稿'}</button></div><div class="segmented entry-type">${['expense','income'].map(t=>`<button data-type="${t}" class="${form.type===t?'active':''}" ${book.entries.some(e=>e.id===form.id)?'disabled':''}>${title(t)}</button>`).join('')}</div><p class="field-title">先选一个分类</p><div class="category-grid">${options.map(c=>`<button class="category-choice ${form.category===c.id?'selected':''}" data-cat="${c.id}" aria-pressed="${form.category===c.id}"><span class="cat-circle">${esc(c.emoji)}</span>${esc(c.name)}</button>`).join('')}</div>${children.length?`<div class="subcategories"><button data-sub="" class="subcategory ${!form.sub?'selected':''}">不细分</button>${children.map(c=>`<button data-sub="${c.id}" class="subcategory ${form.sub===c.id?'selected':''}">${esc(c.name)}</button>`).join('')}</div>`:''}<form id="entry-form">${amountInput('amount','金额 · 人民币',form.amount,'required autocomplete="off"')}${paymentSourceField()}<label class="field">备注（选填）<textarea name="note" id="note" maxlength="2000" placeholder="写点什么吧">${esc(form.note)}</textarea></label><label class="field">日期<input type="date" name="date" id="date" value="${form.date}" required></label><p class="form-message" id="entry-error" role="alert"></p><button class="save-button" type="submit">${icon('check')}记好了</button></form>${book.entries.some(e=>e.id===form.id)?`<button class="secondary-button" style="width:100%;margin-top:12px" data-delete="${esc(form.id)}">删除这笔</button>`:'<p class="entry-footnote" id="draft-status">填写内容会自动保留为草稿</p>'}`;}
function collect(){if(page!=='entry'||!form||!$('#amount'))return;form.amount=$('#amount').value;form.note=$('#note').value;form.date=$('#date').value;}
function saveDraft(){collect();if(form&&book.entries.some(e=>e.id===form.id))return draftQueue;const snapshot=structuredClone(form);draftQueue=draftQueue.then(async()=>{book=await S.update(s=>({...s,draft:snapshot}),{changed:false});const status=$('#draft-status');if(status)status.textContent='草稿已保存在本机';}).catch(e=>{const status=$('#draft-status');if(status)status.textContent='草稿未保存：'+e.message;});return draftQueue;}
function analysis(){const year=Number(month.slice(0,4)),months=period==='year'?Array.from({length:12},(_,i)=>`${year}-${String(i+1).padStart(2,'0')}`):[month];const summaries=months.map(m=>D.summary(book,m)),total={expense:0,income:0,expenseComplete:true,incomeComplete:true};for(const s of summaries){total.expense+=s.expense;total.income+=s.income;total.expenseComplete&&=s.expenseComplete;total.incomeComplete&&=s.incomeComplete;}const ranked=parents(kind,false).map(c=>{let value=book.entries.filter(e=>e.category===c.id&&months.includes(e.date.slice(0,7))).reduce((a,e)=>a+e.amount,0);for(const m of months)value+=book.history[m]?.[kind]?.values[c.id]||0;return {...c,value};}).filter(c=>c.value>0).sort((a,b)=>b.value-a.value);const sum=total[kind];return `<header class="analysis-header"><h1>日子，有迹可循 ✿</h1><p class="caption">月度汇总 · 年度汇总</p></header><div class="analysis-period">${monthInput()}<div class="segmented"><button data-period="month" class="${period==='month'?'active':''}">月度</button><button data-period="year" class="${period==='year'?'active':''}">年度</button></div></div>${totals(total)}${(!total.expenseComplete||!total.incomeComplete)?'<p class="soft-note">含未补全的历史月份，以下为已录入金额，不能视为完整收支。</p>':''}${period==='year'?`<div class="section-heading"><h2>${year} 年每月支出</h2></div>${months.map((m,i)=>`<div class="trend-row"><span>${Number(m.slice(5))}月</span><i style="width:${Math.max(1,summaries[i].expense/Math.max(1,...summaries.map(s=>s.expense))*50)}%"></i><b>${fmt(summaries[i].expense)}${summaries[i].expenseComplete?'':' *'}</b></div>`).join('')}`:''}<div class="section-heading"><h2>分类金额与占比</h2><div class="chart-view-switch"><button data-kind="expense" class="${kind==='expense'?'active':''}">支出</button><button data-kind="income" class="${kind==='income'?'active':''}">收入</button></div></div>${ranked.map(c=>`<button class="rank-row" data-rank="${c.id}"><span class="category-icon">${esc(c.emoji)}</span><span class="rank-label"><div><span>${esc(c.name)} · ${(c.value/sum*100).toFixed(1)}%</span><b>¥${fmt(c.value)}</b></div><span class="rank-track"><i style="width:${c.value/sum*100}%"></i></span></span>${icon('next')}</button>`).join('')||'<p class="empty">还没有这段时间的记录 🌱</p>'}<p class="analysis-hint">含历史大类汇总；未细分的金额不会猜测分配到子类。</p>`;}
function settings(){const due=D.backupDue(book,Date.now());return `<div class="page-heading"><h1>我的小账本</h1><span class="mini-flower">✿</span></div><div class="settings-mascot">${mascot()}</div><p class="settings-intro">认真生活的你，值得一朵小花。</p>${due?'<p class="soft-note">有新记录还没备份，给小账本留个备份吧 🌱</p>':''}<div class="settings-group">${[['budget','edit','月度预算'],['categories','grid','分类管理'],['history','calendar','历史金额补录'],['cutover','calendar','历史切换日期'],['fixed','calendar','固定扣费'],['backup','download','导出加密备份'],['restore','shield','从备份恢复'],['csv','download','导出可读 CSV']].map(([action,i,label])=>`<button class="settings-row" data-action="${action}">${icon(i)}<span>${label}</span>${icon('next')}</button>`).join('')}</div><p class="settings-notice">最近生成并发起导出：${book.exportedAt?new Date(book.exportedAt).toLocaleString():'尚未备份'}<br>导出后请确认文件已保存到你选择的位置。<br>账目存在本机，记得定期备份。</p><p class="offline-status">${esc(offline)}<br>${esc(persistent)}<br>版本 ${APP_VERSION}</p><button class="small-button" data-action="check-update">${updateAvailable?'打开新版':'检查更新'}</button><p class="settings-notice">Safari 分享 → 添加到主屏幕<br>小满就好，慢慢来。</p>`;}
function render(scroll=true){app.innerHTML=page==='entry'?entry():page==='analysis'?analysis():page==='settings'?settings():home();document.querySelectorAll('.app-nav button').forEach(b=>{b.classList.toggle('active',b.dataset.page===page);if(b.dataset.page===page)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});if(scroll)$('#app-scroll').scrollTop=0;}
async function go(p){if(page==='entry')await saveDraft();page=p;close();render();if(page!=='entry')void syncDueFixedCharges().catch(error);}
function budgetSheet(){const old=D.budgetFor(book,month);sheet('给这个月一点计划',`<form id="budget-form"><label class="field">预算月份<input type="month" name="month" value="${month}" required></label>${amountInput('budget','月度总预算（元）',old===null?'':(old/100).toFixed(2),'required')}<label class="field">修改范围<select name="scope"><option value="month">仅所选月份</option>${month===today().slice(0,7)?`<option value="future" ${book.budgets.events.length===0&&Object.keys(book.budgets.overrides).length===0?'selected':''}>本月及后续</option>`:''}</select></label><p class="sheet-description">首次设置预算如需以后沿用，请选「本月及后续」。历史月份仅修改该月。收入不增加预算，上月剩余不结转。</p><button class="save-button" type="submit">保存预算</button></form>`);}
function historySheet(selectedMonth=month,type='expense'){
 const cutoff=new Date(book.cutover+'T00:00:00Z');
 cutoff.setUTCDate(cutoff.getUTCDate()-1);
 const latest=cutoff.toISOString().slice(0,7);
 if(!D.validMonth(latest)){
  sheet('历史金额补录','<p class="soft-note">没有可补录的月份。</p>');
  return;
 }
 if(!D.validMonth(selectedMonth)||selectedMonth>latest)selectedMonth=latest;
 const end=D.historyEnd(book,selectedMonth);
 const h=book.history[selectedMonth]?.[type];sheet('把过去的日子补上',`<div class="inline-actions"><button data-history-type="expense">支出</button><button data-history-type="income">收入</button></div><form id="history-form"><input type="hidden" name="type" value="${type}"><label class="field">补录月份<input type="month" id="history-month" name="month" value="${selectedMonth}" max="${latest}" required></label><p class="soft-note">${title(type)}汇总 · ${selectedMonth}-01 至 ${end}<br>切换当月补录到切换前一天。空白为未补录，0 表示确实没有；不填逐笔明细。</p><div class="history-amounts">${parents(type,false).filter(c=>c.active||Object.hasOwn(h?.values||{},c.id)).map(c=>`<label class="compact-input"><span>${esc(c.emoji)} ${esc(c.name)}</span><input name="h-${c.id}" inputmode="decimal" placeholder="未补录" value="${Object.hasOwn(h?.values||{},c.id)?(h.values[c.id]/100).toFixed(2):''}"></label>`).join('')}</div><label class="field"><input type="checkbox" name="complete" ${h?.complete?'checked':''}>确认该类收支已补齐，空白项均为 0</label><button class="save-button" type="submit">保存${title(type)}汇总</button></form>`);}
function categoriesSheet(){sheet('整理你的小分类',`<div class="inline-actions"><button data-new-category="expense">新增支出大类</button><button data-new-category="income">新增收入分类</button></div>${['expense','income'].map(t=>`<h3 class="cat-parent">${title(t)}</h3>${parents(t).map(c=>`<div class="transaction"><button class="txn-copy" data-edit-category="${c.id}">${esc(c.emoji)} ${esc(c.name)}</button><div class="row-controls"><button data-up="${c.id}" aria-label="上移${esc(c.name)}">↑</button><button data-down="${c.id}" aria-label="下移${esc(c.name)}">↓</button></div>${t==='expense'?`<button class="small-button" data-new-child="${c.id}">＋子类</button>`:''}</div>${book.categories.filter(x=>x.parent===c.id&&x.active).map(x=>`<div class="transaction" style="padding-left:20px"><button class="txn-copy" data-edit-category="${x.id}">↳ ${esc(x.name)}</button><div class="row-controls"><button data-up="${x.id}" aria-label="上移${esc(x.name)}">↑</button><button data-down="${x.id}" aria-label="下移${esc(x.name)}">↓</button></div></div>`).join('')}`).join('')}`).join('')}`);}
function fixedRulesSheet(){const rules=book.fixedCharges.rules;sheet('每月固定扣费',`<p class="sheet-description">到期时自动记入支出。应用打开或回到前台时补记，关闭期间不会在后台运行。规则保存在本机并包含在加密备份中。相同日期、分类和金额已有账目时会先请你确认。</p><button class="save-button fixed-add-button" data-action="fixed-new">＋ 添加固定扣费</button>${rules.length?`<div class="fixed-rule-list">${rules.map(rule=>{const category=getCat(rule.category),sub=getCat(rule.sub),next=rule.active?D.nextFixedChargeDate(rule,today(),book.fixedCharges.occurrences):null;return `<article class="fixed-rule-card"><div class="fixed-rule-heading"><strong>${esc(rule.name)}</strong><span class="fixed-rule-status ${rule.active?'':'inactive'}">${rule.active?'进行中':'已停用'}</span></div><p class="fixed-rule-amount">¥${fmt(rule.amount)} <span>· 每月 ${rule.day} 日</span></p><p class="fixed-rule-detail">${esc(category?.emoji||'🌿')} ${esc(category?.name||'分类已停用')}${sub?` · ${esc(sub.name)}`:''}<br>有效期：${rule.startMonth} 至 ${rule.endMonth||'长期'}</p><p class="fixed-rule-next">${next?'下次扣费 '+next:rule.active?'有效期内没有待扣月份':'这项规则已停止'}</p>${rule.active?`<div class="fixed-rule-actions"><button data-edit-fixed="${esc(rule.id)}">修改</button><button data-stop-fixed="${esc(rule.id)}">停用</button></div>`:''}</article>`;}).join('')}</div>`:'<div class="empty fixed-empty">还没有固定扣费<br>添加房租、订阅等每月支出吧 🌿</div>'}`);}
function fixedRuleEditor(id=''){const old=book.fixedCharges.rules.find(rule=>rule.id===id),rule=old||{id:crypto.randomUUID(),name:'',amount:0,category:parents('expense')[0]?.id||'',sub:'',day:1,startMonth:today().slice(0,7),endMonth:null};if(old&&!old.active){fixedRulesSheet();return;}const cats=parents('expense'),subs=book.categories.filter(c=>c.parent===rule.category&&c.active);sheet(old?'修改固定扣费':'添加固定扣费',`<form id="fixed-form"><input type="hidden" name="id" value="${esc(rule.id)}"><label class="field">这笔扣费叫什么<input name="name" value="${esc(rule.name)}" maxlength="40" placeholder="房租、会员订阅" required></label>${amountInput('fixed-amount','每月金额（元）',rule.amount?(rule.amount/100).toFixed(2):'','required autocomplete="off"')}<label class="field">支出分类<select name="category" id="fixed-category" required>${cats.map(c=>`<option value="${esc(c.id)}" ${c.id===rule.category?'selected':''}>${esc(c.emoji)} ${esc(c.name)}</option>`).join('')}</select></label><label class="field">子类（选填）<select name="sub" id="fixed-sub"><option value="">不细分</option>${subs.map(c=>`<option value="${esc(c.id)}" ${c.id===rule.sub?'selected':''}>${esc(c.name)}</option>`).join('')}</select></label><label class="field">每月扣费日期<input type="number" name="day" min="1" max="31" step="1" value="${rule.day}" required></label><p class="sheet-description fixed-hint">例如设置 31 日时，遇到较短的月份会自动按当月最后一天记账。</p><div class="inline-actions fixed-month-fields"><label class="field">开始月份<input type="month" name="startMonth" value="${esc(rule.startMonth)}" required></label><label class="field">结束月份<input type="month" name="endMonth" value="${esc(rule.endMonth||'')}"></label></div><p class="sheet-description fixed-hint">结束月份留空表示长期有效。开始月份若在过去，保存后会补记有效期内已到期的月份。</p><button class="save-button" type="submit">保存固定扣费</button></form>`);}
function fixedStopSheet(id){const rule=book.fixedCharges.rules.find(item=>item.id===id);if(!rule)return;sheet('停用这项固定扣费？',`<p class="soft-note">${esc(rule.name)}停止后不会再自动补记未来月份，已记入账本的记录会保留。</p><button class="save-button" data-action="fixed-stop-confirm" data-fixed-id="${esc(id)}">确认停用</button>`);}
function fixedMatchSheet(key,occurrence){const rule=book.fixedCharges.rules.find(item=>item.id===occurrence.ruleId),matches=(occurrence.matches||[]).map(id=>book.entries.find(entry=>entry.id===id)).filter(Boolean),match=matches[0],category=getCat(occurrence.category);sheet('这笔账可能已经记过',`<p class="sheet-description">${esc(rule?.name||occurrence.name)} · ${occurrence.date} · ${esc(category?.name||'支出')} · ¥${fmt(occurrence.amount)}</p>${match?`<div class="fixed-match-card"><span>${esc(getCat(match.category)?.emoji||'🌿')} ${esc(getCat(match.category)?.name||'支出')}${getCat(match.sub)?` · ${esc(getCat(match.sub).name)}`:''}</span><strong>¥${fmt(match.amount)}</strong><small>${esc(match.date)}${match.note?` · ${esc(match.note)}`:''}${matches.length>1?` · 另有 ${matches.length-1} 笔相同金额记录`:''}</small></div><p class="sheet-description">可以沿用这笔现有账目，也可以再单独记一笔。</p><div class="fixed-prompt-actions"><button data-action="fixed-match" data-fixed-key="${esc(key)}">沿用现有记录</button><button class="primary" data-action="fixed-add" data-fixed-key="${esc(key)}">另记一笔</button></div>`:'<p class="sheet-description">原先相似的记录已不存在，将这笔扣费补记到账本。</p><button class="save-button" data-action="fixed-add" data-fixed-key="'+esc(key)+'">补记这笔</button>'}`);}
function presentNextFixedPrompt(){if(!layer.hidden||page==='entry'||busy)return;const next=D.pendingFixedCharges(book)[0];if(next)fixedMatchSheet(next.key,next);}
let fixedSyncRunning=false;
async function syncDueFixedCharges(){if(!book||page==='entry'||busy||fixedSyncRunning||!layer.hidden)return;fixedSyncRunning=true;try{if(D.hasDueFixedCharges(book,today())){const wasBusy=busy;busy=true;try{for(let attempt=0;attempt<2&&D.hasDueFixedCharges(book,today());attempt++){try{book=await S.update(s=>D.processFixedCharges(s,today()),{expected:book.revision});break;}catch(error){if(attempt===0&&error.message.includes('账本已在其他页面更新')){book=await S.read();continue;}throw error;}}if(page!=='entry')render(false);}finally{busy=wasBusy;}}presentNextFixedPrompt();}finally{fixedSyncRunning=false;}}
async function reorderCategory(id, direction){
 busy=true;
 try{
  await change(s=>D.reorder(s,id,direction));
  const scrollTop=$('.sheet',layer).scrollTop;
  categoriesSheet();
  $('.sheet',layer).scrollTop=scrollTop;
 }finally{
  busy=false;
 }
}
function categoryEditor(id='',type='expense',parent=''){const c=getCat(id)||{id:crypto.randomUUID(),name:'',type,parent,emoji:'🌿'};sheet(id?'修改分类':'新增分类',`<form id="category-form"><input type="hidden" name="id" value="${c.id}"><input type="hidden" name="type" value="${c.type}"><label class="field">名称<input name="name" value="${esc(c.name)}" maxlength="40" required></label><label class="field">小图标<input name="emoji" value="${esc(c.emoji)}" maxlength="12" required></label>${c.parent?`<label class="field">所属大类<select name="parent">${parents('expense').map(p=>`<option value="${p.id}" ${p.id===c.parent?'selected':''}>${esc(p.name)}</option>`).join('')}</select></label><p class="sheet-description">移动子类会一起调整其逐笔历史账目归属，不拆分历史大类汇总。</p><label class="field"><input type="checkbox" name="allow-move">如更换所属大类，我已了解历史统计会变化</label>`:'<input type="hidden" name="parent" value="">'}<button class="save-button" type="submit">保存分类</button></form>${id?`<button class="secondary-button" style="width:100%;margin-top:12px" data-archive="${id}">删除此分类</button>`:''}`);}
function backupSheet(){sheet('给小账本留个备份',`<form id="backup-form"><p class="sheet-description">包含全部账目、分类、历史汇总、预算和草稿。密码不上传，忘记后无法解密该文件。</p><label class="field">设置备份密码<input type="password" name="password" autocomplete="new-password" required></label><label class="field">再次输入密码<input type="password" name="confirm" autocomplete="new-password" required></label><button class="save-button" type="submit">生成并导出加密备份</button></form>`);}
function restoreSheet(){sheet('从备份恢复',`<form id="restore-form"><p class="sheet-description">先检查文件和密码，校验成功后再请你确认整份替换；当前账本不会立即改变。</p><label class="field">选择小满备份文件<input type="file" name="file" accept=".xiaoman,application/json" required></label><label class="field">备份密码<input type="password" name="password" required></label><button class="save-button" type="submit">检查备份</button></form>`);}
function confirmRestore(){sheet('备份已检查，确认恢复？',`<p class="soft-note">备份内有 ${pendingRestore.entries.length} 笔账目。<br>恢复会整份替换本机数据，不进行合并。</p><div class="inline-actions"><button data-action="backup-before-restore">先备份当前数据</button><button data-action="close">取消</button></div><button class="save-button" data-action="confirm-restore">确认替换并恢复</button>`);}
function searchSheet(){sheet('翻翻小账本',`<form id="search-form"><label class="field">备注关键词<input name="q" placeholder="搜搜记录里的小线索"></label><div class="inline-actions"><label class="field">开始<input type="date" name="start" value="${month}-01"></label><label class="field">结束<input type="date" name="end" value="${month+'-'+new Date(Number(month.slice(0,4)),Number(month.slice(5)),0).getDate()}"></label></div><label class="field">收支<select name="type"><option value="">全部</option><option value="expense">支出</option><option value="income">收入</option></select></label><label class="field">分类<select name="category"><option value="">全部</option>${book.categories.map(c=>`<option value="${c.id}">${c.parent?'↳ ':title(c.type)+' · '}${esc(c.name)}${c.active?'':'（已停用）'}</option>`).join('')}</select></label><button class="save-button">查询</button></form><div id="search-results"></div>`);}
function showRank(id){const c=getCat(id),months=period==='year'?Array.from({length:12},(_,i)=>`${month.slice(0,4)}-${String(i+1).padStart(2,'0')}`):[month];const rows=book.entries.filter(e=>e.category===id&&months.includes(e.date.slice(0,7)));const labels=[{id:'',name:'未细分'},...book.categories.filter(x=>x.parent===id)];const hist=months.reduce((s,m)=>s+(book.history[m]?.[c.type]?.values[id]||0),0);sheet(esc(c.name)+'分类详情',`${labels.map(x=>{const total=rows.filter(e=>e.sub===x.id).reduce((s,e)=>s+e.amount,0);return total?`<div class="detail-list"><span>${esc(x.name)}</span><b>¥${fmt(total)}</b></div>`:'';}).join('')}<div class="history-hint"><span>历史汇总 · 无子类明细</span><b>¥${fmt(hist)}</b></div>${rows.sort((a,b)=>b.date.localeCompare(a.date)).map(row).join('')}`);}
async function action(name,b){switch(name){case 'check-update':if(updateAvailable){await draftQueue;location.reload();}else await checkUpdate(true);break;case 'close':close();setTimeout(()=>void syncDueFixedCharges().catch(error),0);break;case 'budget':budgetSheet();break;case 'history':historySheet();break;case 'categories':categoriesSheet();break;case 'fixed':fixedRulesSheet();break;case 'fixed-new':fixedRuleEditor();break;case 'fixed-stop':fixedStopSheet(b.dataset.fixedId);break;case 'fixed-stop-confirm':await change(s=>D.stopFixedRule(s,b.dataset.fixedId));fixedRulesSheet();toast('已停用固定扣费');break;case 'fixed-match':case 'fixed-add':await change(s=>D.resolveFixedCharge(s,b.dataset.fixedKey,name==='fixed-match'?'match':'add'));close();render(false);toast(name==='fixed-match'?'已沿用现有账目':'固定扣费已记入账本');break;case 'search':searchSheet();break;case 'backup':backupSheet();break;case 'restore':pendingRestore?confirmRestore():restoreSheet();break;case 'backup-before-restore':backupSheet();break;case 'confirm-restore':await draftQueue;await change(()=>structuredClone(pendingRestore));pendingRestore=null;form=null;close();render();toast('小账本已恢复');break;case 'discard':await draftQueue;if(!book.entries.some(e=>e.id===form?.id))await change(s=>({...s,draft:null}),{changed:false});form=null;page='home';render();toast('草稿已放弃');break;case 'csv':sheet('导出可读 CSV',`<p class="soft-note">CSV 未加密，可用 Excel 查看；与完整加密备份不同，首版不支持从 CSV 恢复。</p><div class="inline-actions"><button data-action="csv-entries">导出逐笔账目</button><button data-action="csv-history">导出历史汇总</button></div>`);break;case 'csv-entries':await download(entryCSV(book),'小满-逐笔账目-'+today()+'.csv','text/csv;charset=utf-8');toast('已发起 CSV 导出');break;case 'csv-history':await download(historyCSV(book),'小满-历史汇总-'+today()+'.csv','text/csv;charset=utf-8');toast('已发起 CSV 导出');break;case 'explain':{const a=D.allowance(book,today());sheet('日均可用怎么算？',`<p class="sheet-description">剩余预算 ÷ 本月剩余天数（包含今天）。<br>每次记账后重新分配剩余预算，不是固定的今日额度。</p><div class="detail-list"><span>剩余预算</span><b>${a.remaining===null?'未设预算':'¥'+fmt(a.remaining)}</b></div><div class="detail-list"><span>剩余天数</span><b>${a.days} 天</b></div>`);break;}case 'cutover':sheet('历史切换日期',`<form id="cutover-form"><p class="sheet-description">切换当月可补录月初到切换前一天的汇总，从切换当天起逐笔记账。新日期需保留已补录的范围。</p><label class="field">切换日期<input type="date" name="cutover" max="${today()}" value="${book.cutover}" required></label><button class="save-button">保存切换日期</button></form>`);break;}}
async function submit(id,fd){switch(id){case 'entry-form':{collect();await draftQueue;const input={...form};await change(s=>{const draft=s.draft;const next=D.saveEntry(s,input);if(s.entries.some(e=>e.id===input.id))next.draft=draft;return next;});form=null;page='home';month=input.date.slice(0,7);close();render();toast('这一笔记好了 ✿');break;}case 'budget-form':{const m=fd.get('month');await change(s=>D.setBudget(s,m,fd.get('budget'),fd.get('scope')));close();render();toast('预算已更新');break;}case 'history-form':{const raw={};for(const [k,v] of fd)if(k.startsWith('h-'))raw[k.slice(2)]=v;await change(s=>D.saveHistory(s,fd.get('month'),fd.get('type'),raw,fd.has('complete'),today()));close();render();toast('历史汇总已保存');break;}case 'category-form':{const data=Object.fromEntries(fd),old=getCat(data.id);if(old?.parent&&old.parent!==data.parent&&!fd.has('allow-move'))throw Error('请确认移动子类会影响历史统计');await change(s=>{if(old?.parent&&old.parent!==data.parent)s=D.moveChild(s,old.id,data.parent);return D.saveCategory(s,{id:data.id,name:data.name,type:data.type,parent:data.parent,emoji:data.emoji});});categoriesSheet();render(false);toast(old?'分类已更新':'分类已新增');break;}case 'fixed-form':{const data=Object.fromEntries(fd),input={id:data.id,name:data.name,amount:data['fixed-amount'],category:data.category,sub:data.sub,day:data.day,startMonth:data.startMonth,endMonth:data.endMonth||null};await change(s=>D.processFixedCharges(D.saveFixedRule(s,input),today()));fixedRulesSheet();render(false);toast('固定扣费已保存');break;}case 'backup-form':{if(fd.get('password')!==fd.get('confirm'))throw Error('两次密码不一致');await draftQueue;const snapshot=structuredClone(book),content=await encryptBackup(snapshot,fd.get('password'));await download(content,'小满备份-'+today()+'.xiaoman','application/json');await change(s=>({...s,exportedAt:Date.now(),exportedRevision:snapshot.revision,exportedDataAt:snapshot.changedAt}),{changed:false});if(pendingRestore)confirmRestore();else {close();render();}toast('已生成并发起导出，请确认文件保存成功');break;}case 'restore-form':{const file=fd.get('file');if(!file?.size||file.size>22000000)throw Error('请选择有效且小于 22MB 的备份');pendingRestore=await decryptBackup(await file.text(),fd.get('password'));confirmRestore();break;}case 'search-form':{const q=fd.get('q').toLowerCase(),start=fd.get('start'),end=fd.get('end'),type=fd.get('type'),c=fd.get('category');if(start&&end&&start>end)throw Error('开始日期不能晚于结束日期');const rows=book.entries.filter(e=>(!start||e.date>=start)&&(!end||e.date<=end)&&(!type||e.type===type)&&(!c||e.category===c||e.sub===c)&&e.note.toLowerCase().includes(q)).sort((a,b)=>b.date.localeCompare(a.date));const expense=rows.filter(e=>e.type==='expense').reduce((s,e)=>s+e.amount,0),income=rows.filter(e=>e.type==='income').reduce((s,e)=>s+e.amount,0);$('#search-results').innerHTML=`<p class="soft-note">${rows.length} 笔 · 支出 ${fmt(expense)} · 收入 ${fmt(income)}<br>只查询逐笔账目；历史汇总在补录页查看。</p>${rows.map(row).join('')}`;break;}case 'cutover-form':{const date=fd.get('cutover');await change(s=>D.setCutover(s,date,today()));close();render();break;}}}
document.addEventListener('submit',async e=>{e.preventDefault();if(busy)return;busy=true;const button=$('[type=submit]',e.target)||$('button',e.target);if(button)button.disabled=true;try{await submit(e.target.getAttribute('id'),new FormData(e.target));}catch(err){if(err.name==='AbortError')toast('已取消导出');else error(err);}finally{busy=false;if(button?.isConnected)button.disabled=false;if(['entry-form','fixed-form'].includes(e.target.getAttribute('id')))setTimeout(()=>void syncDueFixedCharges().catch(error),0);}});
document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b||busy)return;try{if(b.dataset.page){await go(b.dataset.page);return;}if(b.dataset.action){busy=true;try{await action(b.dataset.action,b);}finally{busy=false;}return;}if(b.dataset.type){collect();form.type=b.dataset.type;if(form.type==='income')delete form.paymentSource;form.category=parents(form.type)[0]?.id||'';form.sub='';await saveDraft();render(false);}if(b.dataset.paymentSource){
 const value=b.dataset.paymentSource;
 form.paymentSource=form.paymentSource===value?'':value;
 for(const button of app.querySelectorAll('[data-payment-source]')){
  const selected=button.dataset.paymentSource===form.paymentSource;
  button.classList.toggle('selected',selected);
  button.setAttribute('aria-pressed',String(selected));
 }
 await saveDraft();
 return;
}if(b.dataset.cat){collect();form.category=b.dataset.cat;form.sub='';await saveDraft();render(false);}if(Object.hasOwn(b.dataset,'sub')){collect();form.sub=b.dataset.sub;await saveDraft();render(false);}if(b.dataset.period){period=b.dataset.period;render(false);}if(b.dataset.kind){kind=b.dataset.kind;render(false);}if(b.dataset.detail){const item=book.entries.find(x=>x.id===b.dataset.detail);if(!item)throw Error('找不到账目，请刷新后重试');await draftQueue;form={...item,amount:(item.amount/100).toFixed(2)};page='entry';close();render();}if(b.dataset.rank)showRank(b.dataset.rank);if(b.dataset.edit){const e=book.entries.find(x=>x.id===b.dataset.edit);form={...e,amount:(e.amount/100).toFixed(2)};page='entry';close();render();await saveDraft();}if(b.dataset.delete){const t=book.entries.find(x=>x.id===b.dataset.delete);sheet('确认删除这笔账？',`<p class="soft-note">${t.date} · ${esc(getCat(t.category)?.name)}<br>金额 ¥${fmt(t.amount)}<br>删除后没有回收站。</p><button class="save-button" data-confirm-delete="${t.id}">确认删除</button>`);}if(b.dataset.confirmDelete){await draftQueue;await change(s=>D.removeEntry(s,b.dataset.confirmDelete));form=null;page='home';close();render();toast('记录已删除');}if(b.dataset.newCategory)categoryEditor('',b.dataset.newCategory);if(b.dataset.newChild)categoryEditor('','expense',b.dataset.newChild);if(b.dataset.editCategory)categoryEditor(b.dataset.editCategory);if(b.dataset.archive){sheet('确认删除分类？',`<p class="soft-note">${esc(getCat(b.dataset.archive)?.name)}将不再用于新记账；历史记录和统计保留。删除大类也会停用其子类。</p><button class="save-button" data-confirm-archive="${b.dataset.archive}">确认删除分类</button>`);}if(b.dataset.confirmArchive){await change(s=>D.archiveCategory(s,b.dataset.confirmArchive));categoriesSheet();render(false);}if(b.dataset.up||b.dataset.down){await reorderCategory(b.dataset.up||b.dataset.down,b.dataset.up?-1:1);}if(b.dataset.historyType){const m=$('#history-month')?.value||month;historySheet(m,b.dataset.historyType);}}catch(err){error(err);}});
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||busy)return;if(b.dataset.editFixed)fixedRuleEditor(b.dataset.editFixed);if(b.dataset.stopFixed)fixedStopSheet(b.dataset.stopFixed);});
document.addEventListener('input',e=>{if(['amount','note','date'].includes(e.target.id))saveDraft();});
document.addEventListener('change',e=>{if(e.target.id==='view-month'&&D.validMonth(e.target.value)){month=e.target.value;render(false);}if(e.target.id==='history-month'){const type=$('[name=type]',$('#history-form')).value;historySheet(e.target.value,type);}});
document.addEventListener('change',e=>{if(e.target.id!=='fixed-category')return;const categoryId=e.target.value,select=$('#fixed-sub'),children=book.categories.filter(c=>c.parent===categoryId&&c.active);if(!select)return;select.innerHTML='<option value="">不细分</option>'+children.map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');});
layer.addEventListener('click',e=>{if(e.target===layer&&!busy){close();setTimeout(()=>void syncDueFixedCharges().catch(error),0);}});document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!busy){close();setTimeout(()=>void syncDueFixedCharges().catch(error),0);}});
S.onExternalChange(async()=>{if(page==='entry'){toast('另一页面更新了账本，保存前会检查冲突');return;}if(busy||!layer.hidden)return;book=await S.read();render(false);});
let lastDay=today();function refreshDay(){if(today()!==lastDay){lastDay=today();month=today().slice(0,7);if(page!=='entry')render();}if(page!=='entry')void syncDueFixedCharges().catch(error);}window.addEventListener('focus',refreshDay);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshDay();else if(page==='entry')saveDraft();});setInterval(refreshDay,60000);
let offlineRegistration;
let lastUpdateCheck=0;

async function checkUpdate(manual=false){
 if(!offlineRegistration||!navigator.onLine){
  if(manual)toast('请联网后再检查更新');
  return;
 }
 if(!manual&&Date.now()-lastUpdateCheck<60000)return;
 lastUpdateCheck=Date.now();
 try{
  await offlineRegistration.update();
  if(manual&&!updateAvailable)toast(offlineRegistration.installing?'正在下载新版':'已检查更新');
 }catch{
  if(manual)toast('暂时无法检查更新，请稍后再试');
 }
}

async function prepareOffline(){
 if(!('serviceWorker' in navigator)){
  offline='当前浏览器不支持离线安装';
  return;
 }
 const workers=navigator.serviceWorker;
 let activeController=workers.controller;
 workers.addEventListener('controllerchange',()=>{
  if(activeController&&workers.controller!==activeController){
   updateAvailable=true;
   toast('新版已就绪，在「我的」点打开新版');
   if(page==='settings'&&layer.hidden)render(false);
  }
  activeController=workers.controller;
  activeController?.postMessage('status');
 });
 workers.addEventListener('message',e=>{
  if(e.data!=='offline-ready')return;
  offline='离线资源已准备好';
  if(page==='settings'&&layer.hidden)render(false);
 });
 try{
  offlineRegistration=await workers.register('./sw.js',{updateViaCache:'none'});
  const registration=await workers.ready;
  registration.active?.postMessage('status');
  void checkUpdate();
  window.addEventListener('online',()=>void checkUpdate());
  document.addEventListener('visibilitychange',()=>{
   if(!document.hidden)void checkUpdate();
  });
 }catch{
  offline='离线资源尚未准备好，请联网后重试';
  if(page==='settings'&&layer.hidden)render(false);
 }
}

try{
 book=await S.read()||await S.initialize(today());
 render();
 void syncDueFixedCharges().catch(error);
 navigator.storage?.persist?.().then(ok=>{
  persistent=ok?'已获得持久存储许可；仍请定期备份':'本地存储可用，系统仍可能清理，请定期备份';
  if(page==='settings')render(false);
 }).catch(()=>{});
 void prepareOffline();
}catch(e){
 app.innerHTML=`<p class="empty">${esc(e.message)}<br>请使用 Safari 正常浏览模式打开，保留已有数据后再重试。</p>`;
}
