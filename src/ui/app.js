import {uuid} from '../runtime/safe-crypto.js';
import {cashOptions,openingPresets,applyOpeningPreset} from './opening-presets.js';
import {contactPresets,contactPresetValues,installFieldOptions,fieldOptions} from './setup-options.js';
import {createScreens} from './screens.js';
import {setupDraftStore} from './setup-draft.js';
import {SETUP_FIELD_HINTS,validateField,validateStep,STEP_FIELDS,SETUP_FIELD_RULES,normalizeNumericInput,normalizeTextInput,clampInteger,parseDecimal,validateAssetDraft,validateContactDraft,validateDraftAsset,validateDraftContact,findFirstDraftIssue,sanitizeLoadedDraft,errorTextFor} from './setup-required.js';
import {BEAUTY_HINT,PROWESS_HINT,DRAFT_WARN_TEXT,DRAFT_WARN_BTN,BODY_EMPTY_TEXT,BODY_MISSING_TPL} from './opening-copy.generated.js';
import {RENAME as RENAME_COPY} from './rc56b-copy.generated.js';
import {WHEEL_POOL_BY_ID} from '../core/wheel-pool.js';
import {CASINO_UI,ABILITY_BY_ID,SURREAL_ITEM_BY_ID,ABILITIES,SURREAL_ITEMS} from '../core/casino-catalog.js';
import {CARD_CODES} from './card-art.js';
import {renderCardFace,resolveCardTitle} from './card-face.js';
import {WHEEL_COPY,fill} from '../core/wheel-ui-copy.js';
import {CACHE_COPY} from '../core/cache-copy.js';
import {setupStatus} from './setup-status.js';
import {assignAll,findItem} from './avatar-pool.js';
import {loadManifest,avatarUrl} from '../runtime/avatar-manifest.js';
import {cents,validateDraft,userProfileTags,PROFILE_KEYS,PROFILE_LABELS,poolParts,totals,stage,canWithdraw,wealthTier,beautyTier,prowessTier,withdrawalQuote,assetDescription,ASSET_TIER_TABLE,resolveCustomAssetKind,formatYuanReadable} from '../core/engine.js';
import {CHOKER_STYLE_BY_ID} from '../core/device-catalog.js';
import {composeChoker} from './imprint-art.js';
const $=id=>document.getElementById(id);
const esc=v=>String(v ?? '').replace(/[&<>"']/g,c=>String.fromCharCode(38)+({'&':'amp;','<':'lt;','>':'gt;','"':'quot;',"'":'#39;'}[c]));
const yuan=n=>'¥'+new Intl.NumberFormat('zh-CN',{minimumFractionDigits:n%100?2:0,maximumFractionDigits:2}).format(n/100);
const uid=()=>uuid();
const setup=document.body.dataset.surface==='setup';
const draftStore=setup?setupDraftStore(window.parent):null;
let draftEdited=false,connectionExpired=false;
const fieldOptionsUI=installFieldOptions({enabled:setup,options:key=>fieldOptions(key,{gender:$('f_gender')?.value??draft?.gender??''})});
let mineExpanded=new Set();
let editingContactId=null,editingAssetId=null,consumptionPage=0,withdrawalPreview=null;
// rc.33 修复：熟人弹窗会话令牌。AI 补全回来时若弹窗已换人/已关闭，结果直接丢弃，避免幽灵回填。
let contactToken=0;
// rc.33：AI 补全返回的 hiddenScar 不进表单（保持知识边界），用内存暂存到保存那一刻。
let pendingHiddenScar='';
let reviewedUpdate=null,calendarOpen=false,calendarMonth='',selectedDate='';
let api=null,view=null,tab='scene',detail=null,section=null,privateSection=null,settings=false,hidden=false,assetTab='ALL',folded=true,expanded=new Set(),sceneSection=new Map(),seen=new Set(),imageCache={},currentMedia='',modalReturn=null,lastSignature='',activeChat='',dragged=false,dragCancel=null,pendingOperation=null,draft=null,step=0,preview=false,unsubscribe=null,toastTimer=null,fxTimer=null,buildTimer=null,buildingProfile=false,binderOpen=false,binderFilter='all',expandedStacks=new Set(),rosterTab='women',collapsedCats=new Set(),relDetail=null,dismissedPromos=new Set();
// rc.46：项圈工坊路由（'choker' | null），与卡册/日历同范式，走手机内全屏页；印记工坊已迁入独立全屏 iframe。
let workshopOpen=null,workshopUi=null;
// rc.50：TOY·LINK 子页的 tick 订阅与重绘。tick 只走局部更新，重绘时保留 .tl-scroll 位置。
function wsWomen(){
  const s=view?.state;if(!s)return [];
  return Object.values(s.characters||{}).filter(c=>c.trackingState==='RECORDED');
}
function wsOpen(kind){
  if(kind!=='choker')return;
  const list=wsWomen(),first=list[0]||null;
  workshopUi={kind:'choker',charId:first?.id||null,chokerDraft:{styleId:first?.choker?.styleId||'obsidian_velvet',inscription:first?.choker?.inscription||''},fillInput:true,error:''};
  workshopOpen='choker';
}
function wsSelectChar(personRef){
  if(!workshopUi)return;
  workshopUi.charId=personRef;
  const c=view?.state?.characters?.[personRef];
  workshopUi.chokerDraft={styleId:c?.choker?.styleId||workshopUi.chokerDraft?.styleId||'obsidian_velvet',inscription:c?.choker?.inscription||''};
}
function wsCharName(){return view?.state?.characters?.[workshopUi?.charId]?.name||'';}
// rc.53：TOY·LINK 极简版（手机内嵌面板）。我的页卡片与背包 it_toylink 唯一入口都进这里，
// 实验版宽屏只能从极简版底部入口进入；两版的锁由宿主 bridge 持有，UI 只读快照。
function toyModeOf(){try{return window.parent?.__CJ_SHENGHAO_V2__?.toyLinkState?.()?.activeMode||null;}catch{return null;}}
function toyLiteCopy(){return WHEEL_COPY.workshop.toylinkLite;}
function gearLabelOf(g){const list=toyLiteCopy().gears;return list[Math.max(1,Math.min(3,Number(g)||1))-1].label;}
function openToyLite(){
  const unlocked=!!view?.state?.wheel?.toyLinkUnlocked;
  try{api?.openToyLite?.({preview:!unlocked});}catch{}
  workshopUi=null;
  workshopOpen='toylink-lite';
  detail=null;calendarOpen=false;binderOpen=false;settings=false;hidden=false;
  closeModal();
  phone();
}
function closeWorkshop(){
  if(workshopOpen==='toylink-lite'){try{api?.closeToyLite?.();}catch{}}
  workshopOpen=null;workshopUi=null;phone();
}
function toyLiteResult(r,okToast){
  if(!r?.ok){notify(errorText({message:r?.code||'UNKNOWN_ITEM'}));phone();return false;}
  if(okToast)notify(okToast);
  phone();
  return true;
}
function wsConfirm(title,body,attr,value,okLabel){
  showModal(`<h3>${esc(title)}</h3><p>${esc(body)}</p>
    <div class="row"><button class="btn secondary" data-act="cancel">${esc(WHEEL_COPY.bag.common.undoBtnCancel)}</button><button class="btn" ${attr}="${esc(value)}">${esc(okLabel)}</button></div>`);
}
const defaultDraft=()=>({name:'',age:24,beautyScore:60,prowessScore:70,genitals:{length:'18cm',girth:'4.8cm',traits:'形态饱满挺拔，青筋分明，热度惊人'},gender:'',appearance:'',body:'',occupation:'',background:'',startDate:'2026-01-05',startTime:'09:00',weather:'晴',initialCashCents:1000000,city:'云澜市',currentLocation:'江城区·公寓',workLifeDescription:'',initialAssets:[],contacts:[],relations:[]});
function notify(t){$('toast').textContent=t;$('toast').style.display='block';clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').style.display='none',3500);}
// rc.56-formA：聚焦到出问题的字段——先切到它所属的那一步，再 focus + 平滑滚到视口中间（方案 §2.2 提交拦截行）。
function focusSetupField(field){
  if(!field)return;
  const owner=[0,1,2].find(s=>(STEP_FIELDS[s]||[]).includes(field));
  if(owner!==undefined&&(step!==owner||preview)){step=owner;preview=false;saveDraft();wizard();}
  const byId={beautyScore:'beautyNumber',prowessScore:'prowessNumber'};
  const el=byId[field]?$(byId[field]):document.getElementById('f_'+field);
  if(!el)return;el.focus?.();el.scrollIntoView?.({block:'center',behavior:'smooth'});
}
function cardFxQualityOf(v=view){return ['high','medium','low'].includes(v?.prefs?.cardFxQuality)?v.prefs.cardFxQuality:'medium';}
// rc.41：入口徽章的三档降级也吃同一份画质偏好。
function wheelFxQualityOf(v=view){return ['high','medium','low'].includes(v?.prefs?.wheelFxQuality)?v.prefs.wheelFxQuality:'medium';}
function theme(){const size=view?.prefs.fontSize||(view?.prefs.phoneSize==='standard'?'small':'medium');document.documentElement.style.setProperty('--cj-font-scale',setup?'1':({small:1,medium:1.15,large:1.3}[size]||1));document.documentElement.classList.toggle('theme-gold',view?.prefs.theme==='gold');document.documentElement.classList.toggle('theme-purple',view?.prefs.theme==='purple');document.documentElement.dataset.cfxq=cardFxQualityOf();document.documentElement.dataset.wfxq=wheelFxQualityOf();}
// rc.41 §1.1.4 定稿：存储满时给玩家看得懂的解释（逐字照抄方案）。
const STORAGE_QUOTA_TEXT='浏览器本地存储已满，本次设置已即时生效但刷新后可能还原，请点击顶部「清理旧缓存」或清理酒馆缓存。';
function errorText(e){const known=WHEEL_COPY.errors?.[e?.message];if(known)return known;return ({PROFILE_FACT_CONFLICT:'生成资料与基础信息不一致，请重试建档。',PROFILE_ALREADY_BUILT:'该人物已经完成建档。',INVALID_BASIC_PROFILE:'请检查身体数据范围与性格标签（最多6个，每个最多12字）。',MONEY_OVERFLOW:'金额超出安全计算范围，本次操作未入账。',WITHDRAWAL_REVIEW_REQUIRED:'余额、倍率或奖池已变化，请重新确认提现。',INVALID_MONEY:'金额最多填写两位小数，可填写万或亿。',INVALID_DRAFT:'请完整填写开局信息。',INVALID_TEXT:'请检查必填内容和文字长度。',INVALID_INTEGER:'请检查年龄、好感及金额。',DRAFT_LIMIT:'最多20位初始熟人、100项开局资产。',PROFILE_INCOMPLETE:'人物资料尚未完整，请保留设定后重试。',INSUFFICIENT_CASH:'可用余额不足。',STALE_SOURCE:'故事已经变化，请重新确认。',STALE_REVISION:'记录已经变化，请重新确认。',GENERATION_BUSY:'请等本次故事记录完成。',WITHDRAWAL_LOCKED:'当前尚不能提现。',OPENING_ALREADY_STARTED:'故事已经开始，请回到聊天继续。',MODEL_TIMEOUT:'档案生成没有完成，请点击重试。',INVALID_PROFILE:'模型返回的档案格式有误，请点击重试。',BUILD_CANCELLED:'已取消本次人物建档。',UPDATE_UNAVAILABLE:'暂时无法检测更新。',STORAGE_QUOTA:STORAGE_QUOTA_TEXT,CONTACT_NAME_REQUIRED:'请先点击「模型一键补全设定」，或点开「自定义全部设定」填写姓名与年龄。',CONTACT_BRIEF_REQUIRED:'请先在主框里写一句角色描述（至少两个字），再点模型补全。'})[e?.message] || fallbackErrorText(e);}
// rc.41：不再把所有未知异常都吞成「本次记录尚未完成」——那会把真实的存储/跨帧错误盖掉。
function fallbackErrorText(e){
  if(e?.name==='QuotaExceededError'||/quota/i.test(String(e?.message||'')))return STORAGE_QUOTA_TEXT;
  const code=e?.name&&e.name!=='Error'?e.name:(typeof e?.message==='string'&&/^[A-Z0-9_]{3,40}$/.test(e.message)?e.message:'');
  return code?`操作未能完成（${code}），请稍后重试。`:'操作未能完成，请稍后重试。';
}
// rc.56-formA（4N 方案 §2.6）：字段统一输出「标签 + 控件 + 常驻限制说明」，DOM 与类名照抄方案。
// 数字框按方案改为 type=text + inputmode（弃用 type=number，避免移动端 e/+/- 键与吞值）。
function field(label,key,value,{type='text',area=false,required=false,placeholder='',maxlength,hint,inputmode}={}){
  const rule=SETUP_FIELD_RULES[key];
  if(setup&&['date','time'].includes(type))type='text';
  if(type==='number'){inputmode=inputmode||(rule?.kind==='decimal'?'decimal':'numeric');type='text';}
  if(!inputmode&&rule?.kind==='decimal')inputmode='decimal';
  if(!inputmode&&rule?.kind==='int')inputmode='numeric';
  if(!maxlength)maxlength=rule?.max??(area?1200:500);
  const fid='f_'+key,msgId='f_'+key+'_msg';
  const hintText=hint===undefined?(SETUP_FIELD_HINTS[key]||''):hint;
  const ph=placeholder?` placeholder="${esc(placeholder)}"`:'';
  const im=inputmode?` inputmode="${inputmode}"`:'';
  const ctl=area
    ?`<textarea id="${fid}" data-field="${key}" maxlength="${maxlength}"${ph} aria-describedby="${msgId}">${esc(value)}</textarea>`
    :`<input id="${fid}" data-field="${key}" value="${esc(value)}" type="${type}"${im} autocomplete="off" maxlength="${maxlength}" ${required?'required':''}${ph} aria-describedby="${msgId}">`;
  const msg=hintText?`<div id="${msgId}" class="field-msg field-hint" data-default-hint="${esc(hintText)}">${esc(hintText)}</div>`:'';
  return `<div class="field" data-field-wrap="${key}"><label for="${fid}">${label}${required?' <span class="required">*</span>':''}</label>${ctl}${msg}</div>`;
}
// 想法池 07：开局表单必填校验，规则在 setup-required.js；拦截点统一放在「下一步」。

// ---- rc.56-formA：错误态 / 输入清洗 / 失焦钳位（方案 §2.2 §2.5） ----
const isSetupTarget=el=>!!el?.dataset&&el.dataset.field!==undefined;
function setFieldError(key,code){
  if(!key)return;
  const wrap=document.querySelector(`[data-field-wrap="${key}"]`);
  if(!wrap)return;
  const msg=document.getElementById('f_'+key+'_msg');
  const ctl=wrap.querySelector('input,textarea,select');
  if(code){
    wrap.classList.add('is-invalid');
    ctl?.setAttribute('aria-invalid','true');
    if(msg){msg.className='field-msg field-error';msg.textContent=errorTextFor(code);}
  }else{
    wrap.classList.remove('is-invalid');
    ctl?.removeAttribute('aria-invalid');
    if(msg){msg.className='field-msg field-hint';msg.textContent=msg.dataset.defaultHint??SETUP_FIELD_HINTS[key]??'';}
  }
}
function guardValue(el){
  const rule=SETUP_FIELD_RULES[el.dataset.field];
  if(!rule)return;
  const before=el.value;let after=before;
  if(rule.kind==='int')after=normalizeNumericInput(before);
  else if(rule.kind==='decimal')after=normalizeNumericInput(before,{allowDecimal:true});
  else if(rule.kind==='date'||rule.kind==='time'||rule.kind==='money')after=normalizeTextInput(before);
  if(after===before)return;
  const at=el.selectionStart??after.length;
  el.value=after;
  try{el.setSelectionRange(Math.min(at,after.length),Math.min(at,after.length));}catch{}
}
function onGuardInput(el){
  if(el.dataset.composing==='1')return;
  guardValue(el);
  setFieldError(el.dataset.field,validateField(el.dataset.field,el.value));
}
function onGuardBlur(el){
  const key=el.dataset.field,rule=SETUP_FIELD_RULES[key];
  if(!rule)return;
  guardValue(el);
  if((rule.kind==='int'||rule.kind==='decimal')&&String(el.value).trim()!==''){
    const fixed=rule.kind==='int'?clampInteger(el.value,rule.min,rule.max):parseDecimal(el.value,rule.min,rule.max);
    if(fixed!==null)el.value=String(fixed);
  }
  setFieldError(key,validateField(key,el.value));
  try{collect();saveDraft();}catch{}
}
let setupGuardsBound=false;
function bindSetupGuards(){
  if(setupGuardsBound||!setup)return;
  setupGuardsBound=true;
  document.addEventListener('input',e=>{if(isSetupTarget(e.target))onGuardInput(e.target);},true);
  document.addEventListener('blur',e=>{if(isSetupTarget(e.target))onGuardBlur(e.target);},true);
  document.addEventListener('compositionstart',e=>{if(isSetupTarget(e.target))e.target.dataset.composing='1';},true);
  document.addEventListener('compositionend',e=>{if(!isSetupTarget(e.target))return;delete e.target.dataset.composing;onGuardInput(e.target);},true);
}
// 进入某一步时把草稿里「已填但越界」的旧值立即标红（方案 §6）；空字段不标红，等玩家失焦或提交再提示。
function markStepIssues(){
  if(!setup||!$('wizard'))return;
  for(const key of STEP_FIELDS[step]||[]){
    const raw=draft?.[key];
    const empty=raw===null||raw===undefined||String(raw).trim()==='';
    setFieldError(key,empty?'':validateField(key,raw));
  }
}
// 把「首个问题」交给界面：切步 → 重绘 → 标红 → 聚焦（方案 §2.2 提交拦截行）
function jumpToIssue(issue){
  if(!issue)return false;
  if(issue.scope==='field'&&(step!==issue.step||preview)){step=issue.step;preview=false;saveDraft();wizard();}
  if(issue.scope==='field'){setFieldError(issue.key,issue.code);focusSetupField(issue.key);}
  else if(issue.scope==='asset'||issue.scope==='contact'){step=issue.step;preview=false;saveDraft();wizard();notify(issue.message);}
  return true;
}
// 带玩家文案的错误：catch 用 userMessage 精准点名，不再吞成通用提示
function fieldIssue(issue,{stayInModal=false}={}){
  const error=Error(issue?.code||'INVALID_TEXT');
  error.field=issue?.key||'';error.codeKey=issue?.code||'';error.userMessage=issue?.message||'';
  error.stayInModal=stayInModal;return error;
}
// rc.36：轮盘搬到顶层全屏 iframe，由 host 托管；手机这边只负责发起与结算后刷新。
async function runWheelOp(op){
  const payload={...op,operationId:uid(),expectedRevision:view.state.meta.revision};
  const next=await api.action(payload,view.lineage);
  view=next;
  const hist=next.state?.operationHistory?.[payload.operationId];
  return {view:next,result:hist?.result||{}};
}
let bagTab = 'prizes', shopTab = 'ability';
function segTabs(list, active, attr) {
  return `<div class="seg-tabs" role="tablist">${list.map(([id, label]) => `<button class="seg-tab ${active === id ? 'on' : ''}" role="tab" aria-selected="${active === id}" data-${attr}="${id}">${esc(label)}</button>`).join('')}</div>`;
}
function sortUsedDesc(list) {
  return [...list].sort((a, b) => String(b.usedDate || '').localeCompare(String(a.usedDate || '')) || String(b.itemId).localeCompare(String(a.itemId)));
}
function bagModal() {
  const s = view.state, items = Object.values(s.inventory || {});
  if (bagTab !== 'prizes' && bagTab !== 'surreal') bagTab = 'prizes';
  const prizes = items.filter((i) => i.category === 'WHEEL_PRIZE');
  const surreal = items.filter((i) => i.category === 'SURREAL_ITEM');

  const renderPrizeItem = (it) => {
    const prize = WHEEL_POOL_BY_ID[it.refId] || { name: it.refId, summary: '' };
    const st = it.status === 'USED' ? WHEEL_COPY.bag.prizes.statusUsed : it.status === 'SCHEDULED' ? WHEEL_COPY.bag.prizes.statusScheduled : WHEEL_COPY.bag.prizes.statusReady;
    const isFinalWish = it.refId === 'w53';
    const acts = it.status === 'READY'
      ? (isFinalWish
          ? `<button class="cj-act primary is-wish-cta" data-use-now="${esc(it.itemId)}" ${view.busy ? 'disabled' : ''}>${esc(WHEEL_COPY.bag.prizes.btnWishNow)}</button>`
          : `<button class="cj-act primary" data-use-now="${esc(it.itemId)}" ${view.busy ? 'disabled' : ''}>${esc(WHEEL_COPY.bag.prizes.btnUseNow)}</button><button class="cj-act" data-use-prize="${esc(it.itemId)}" ${view.busy ? 'disabled' : ''}>${esc(WHEEL_COPY.bag.prizes.btnSchedule)}</button>`)
      : it.status === 'SCHEDULED'
        ? `<button class="cj-act" data-view-schedule="${esc(it.scheduledAppointmentId || '')}">${esc(WHEEL_COPY.bag.prizes.btnViewCal)}</button><button class="cj-act" data-cancel-schedule="${esc(it.scheduledAppointmentId || '')}">${esc(WHEEL_COPY.bag.prizes.btnCancelSchedule)}</button>`
        : '';
    const delBtn = `<button class="cj-act danger" data-delete-item="${esc(it.itemId)}" ${view.busy ? 'disabled' : ''}>${esc(WHEEL_COPY.bag.common.btnDelete)}</button>`;
    const wishNote = it.wishText ? `<div class="bag-wish-note">✦ 许愿：「${esc(it.wishText)}」</div>` : '';
    return `<div class="bag-item" data-item-id="${esc(it.itemId)}" data-status="${esc(it.status)}" data-rarity="${esc(it.rarity)}"><div class="bag-main"><div class="bag-title"><b>NO.${esc(prize.no || '')} ${esc(prize.name)}</b><span class="bag-chip">${esc(st)}</span>${it.usedDate ? `<small class="muted">${esc(it.usedDate)}</small>` : ''}</div><div class="bag-text">${esc(prize.summary || '')}</div>${wishNote}<div class="bag-actions">${it.pendingUndo?`<button class="cj-act primary" data-undo-use="${esc(it.itemId)}">${esc(WHEEL_COPY.bag.common.btnUndoUse)}</button>`:''}${acts}${delBtn}</div></div></div>`;
  };

  const renderSurrealItem = (it) => {
    const d = SURREAL_ITEM_BY_ID[it.refId] || { name: it.refId, effect: '', consumable: false };
    const used = it.status === 'USED';
    const tag = used ? WHEEL_COPY.bag.surreal.tagUsed : d.consumable ? WHEEL_COPY.bag.surreal.tagConsumable : WHEEL_COPY.bag.surreal.tagPermanent;
    const act = used ? ''
      : d.consumable ? `<button class="cj-act primary" data-use-item="${esc(it.itemId)}" ${view.busy ? 'disabled' : ''}>${esc(WHEEL_COPY.bag.surreal.btnUse)}</button>`
        : it.refId === 'it_toylink' ? `<button class="cj-act primary" data-toylink>${esc(WHEEL_COPY.bag.surreal.btnToyLink)}</button>`
          : `<button class="cj-act" data-use-prompt="${esc(it.itemId)}">${esc(WHEEL_COPY.bag.surreal.btnPrompt)}</button>`;
    // rc.41：TOY·LINK 是永久解锁凭据，不给删除入口（引擎侧同样拒绝）。
    const delBtn = it.refId === 'it_toylink' ? '' : `<button class="cj-act danger" data-delete-item="${esc(it.itemId)}" ${view.busy ? 'disabled' : ''}>${esc(WHEEL_COPY.bag.common.btnDelete)}</button>`;
    return `<div class="bag-item" data-item-id="${esc(it.itemId)}" data-status="${esc(it.status)}" data-rarity="${esc(it.rarity)}"><div class="bag-main"><div class="bag-title"><b>${esc(d.name)}</b><span class="bag-chip">${esc(tag)}</span>${it.usedDate ? `<small class="muted">${esc(it.usedDate)}</small>` : ''}</div><div class="bag-text">${esc(d.effect || '')}</div><div class="bag-actions">${it.pendingUndo?`<button class="cj-act primary" data-undo-use="${esc(it.itemId)}">${esc(WHEEL_COPY.bag.common.btnUndoUse)}</button>`:''}${act}${delBtn}</div></div></div>`;
  };

  const list = bagTab === 'prizes' ? prizes : surreal;
  // rc.43：待撤项（正文生成前还能撤回）必须留在主列表里可见，不能藏进「已用」折叠栏。
  const usedList = sortUsedDesc(list.filter((i) => i.status === 'USED' && i.pendingUndo !== true));
  const activeList = list.filter((i) => i.status !== 'USED' || i.pendingUndo === true);
  const renderOne = bagTab === 'prizes' ? renderPrizeItem : renderSurrealItem;
  const foldTitle = bagTab === 'prizes'
    ? fill(WHEEL_COPY.bag.prizes.usedFoldTitle, { count: usedList.length })
    : fill(WHEEL_COPY.bag.surreal.usedFoldTitle, { count: usedList.length });

  const usedFold = usedList.length
    ? `<details class="bag-used-fold" data-bag-used-fold><summary><span>${esc(foldTitle)}</span><span class="fold-caret" aria-hidden="true">›</span></summary><div class="bag-list">${usedList.map(renderOne).join('')}</div></details>`
    : '';

  const emptyHtml = bagTab === 'prizes'
    ? `<div class="empty-card"><b>${esc(WHEEL_COPY.bag.prizes.emptyTitle)}</b><p class="muted">${esc(WHEEL_COPY.bag.prizes.emptySub)}</p><button class="cj-act primary" data-open-wheel="play">${esc(WHEEL_COPY.bag.prizes.emptyCta)}</button></div>`
    : `<div class="empty-card"><b>${esc(WHEEL_COPY.bag.surreal.emptyTitle)}</b><p class="muted">${esc(WHEEL_COPY.bag.surreal.emptySub)}</p><button class="cj-act primary" data-act="open-shop">${esc(WHEEL_COPY.bag.surreal.emptyCta)}</button></div>`;

  const body = list.length
    ? `${usedFold}${activeList.length ? `<div class="bag-list">${activeList.map(renderOne).join('')}</div>` : ''}`
    : emptyHtml;

  showModal(`<h3>${esc(WHEEL_COPY.wheels.hub.bagTitle)}</h3>
    ${segTabs([['prizes', WHEEL_COPY.bag.tabs.prizes], ['surreal', WHEEL_COPY.bag.tabs.surreal]], bagTab, 'bag-tab')}
    ${body}<div class="row"><button class="cj-act wfull" data-act="cancel">关闭</button></div>`);
}
function itemDeleteConfirmModal(itemId) {
  const it = view.state.inventory?.[itemId];
  if (!it) return bagModal();
  const name = it.category === 'WHEEL_PRIZE'
    ? (WHEEL_POOL_BY_ID[it.refId]?.name || it.refId)
    : (SURREAL_ITEM_BY_ID[it.refId]?.name || it.refId);
  const msg = it.status === 'USED'
    ? fill(WHEEL_COPY.bag.common.deleteUsedText, { name })
    : it.status === 'SCHEDULED'
      ? fill(WHEEL_COPY.bag.common.deleteScheduledText, { name })
      : fill(WHEEL_COPY.bag.common.deleteReadyText, { name });
  showModal(`<h3>${esc(WHEEL_COPY.bag.common.deleteTitle)}</h3>
    <p>${esc(msg)}</p>
    <div class="row">
      <button type="button" class="btn secondary" data-act="open-bag">${esc(WHEEL_COPY.bag.common.btnCancel)}</button>
      <button type="button" class="btn danger" data-confirm-delete-item="${esc(itemId)}">${esc(WHEEL_COPY.bag.common.btnDeleteConfirm)}</button>
    </div>`);
}
function shopModal() {
  const s = view.state, pts = s.wheel?.starPoints || 0;
  const owned = new Set((s.user.abilities || []).map((a) => a.abilityId));
  // rc.42：异能不再升级 —— 商城只有「未觉醒 / 已觉醒」两态，不再画三段进度条。
  const abilityRow = (a) => {
    const has = owned.has(a.abilityId);
    return `<div class="shop-item" data-rarity="${esc(a.rarity)}"><div class="shop-main"><div class="shop-title"><b>${esc(a.name)}</b><span class="bag-chip">${esc(a.tag)}</span></div><div class="shop-sub">${esc(a.effect)}</div></div>${has ? `<span class="shop-owned">${esc(WHEEL_COPY.shop.btnOwned)}</span>` : `<button class="cj-act primary" data-shop-buy="${esc(a.abilityId)}" data-price="${a.price}">${esc(fill(WHEEL_COPY.shop.btnBuy, { price: a.price }))}</button>`}</div>`;
  };
  // rc.41：已解锁 TOY·LINK 后不再摆一个还能点的购买键，直接显示已拥有。
  const itemRow = (i) => {
    // rc.47：两张持久装置都按各自解锁位判「已解锁」——此前 it_choker 兑换后仍显示购买键
    const already = (i.itemId === 'it_toylink' && view.state?.wheel?.toyLinkUnlocked) || (i.itemId === 'it_choker' && view.state?.wheel?.chokerUnlocked) || (i.itemId === 'it_imprint' && view.state?.wheel?.imprintUnlocked);
    const action = already
      ? `<span class="shop-owned">${esc(WHEEL_COPY.shop.btnUnlocked)}</span>`
      : `<button class="cj-act primary" data-shop-buy="${esc(i.itemId)}" data-price="${i.price}">${esc(fill(WHEEL_COPY.shop.btnBuy, { price: i.price }))}</button>`;
    const note = i.consumable === true ? '' : `<div class="shop-threshold-note">${esc(WHEEL_COPY.shop.permanentThresholdNote)}</div>`;
    return `<div class="shop-item" data-rarity="${esc(i.rarity)}"><div class="shop-main"><div class="shop-title"><b>${esc(i.name)}</b><span class="bag-chip">${esc(i.tag)}</span></div><div class="shop-sub">${esc(i.effect)}</div>${note}</div>${action}</div>`;
  };
  const rows = shopTab === 'ability'
    ? ABILITIES.map(abilityRow).join('')
    : SURREAL_ITEMS.filter((i) => (shopTab === 'consumable' ? i.consumable === true : i.consumable !== true)).map(itemRow).join('');
  showModal(`<h3>${esc(WHEEL_COPY.wheels.hub.shopTitle)}</h3><p class="muted">✦ ${pts} ${esc(CASINO_UI.currencyName)}</p>
    ${segTabs([['ability', WHEEL_COPY.shop.tabs.ability], ['consumable', WHEEL_COPY.shop.tabs.consumable], ['permanent', WHEEL_COPY.shop.tabs.permanent]], shopTab, 'shop-tab')}
    ${shopTab === 'permanent' ? `<div class="shop-threshold-banner">${esc(WHEEL_COPY.shop.permanentThresholdBanner)}</div>` : ''}
    <div class="shop-list">${rows}</div><div class="row"><button class="cj-act wfull" data-act="cancel">关闭</button></div>`);
}
function saveDraft(){draftEdited=true;const patch={setupDraft:draft,setupStep:step};if(api&&api.read().chatKey===activeChat)api.preferences(patch);else draftStore?.write(activeChat,patch);}
// rc.38 想法 18：玩法券 / 奇物的"立即使用 → 确认 → 塞进聊天输入框"通道。
// 引导词模板逐字取自方案 C.5，脚本不再另写文案。
function buildItemInputDraft({ category, name, summary, hint, targetName }) {
  const who = targetName ? `（作用对象／同行：${targetName}）` : '';
  if (category === 'WHEEL_PRIZE') {
    return `【使用玩法券：${name}】${who}我现在启用命运轮盘玩法券「${name}」——${summary}${hint ? '（' + hint + '）' : ''}。请紧接当前场景，在正文中详细描写启用该玩法券的完整经过与人物反应。`;
  }
  return `【使用奇物：${name}】${who}我现在启用超现实奇物「${name}」（效果：${summary}）。请紧接当前场景，在正文中正面描写该奇物生效时的感官细节、氛围变化与人物反应。`;
}
// rc.41：使用弹窗里换人时，输入框里的引导词要跟着换成对应女性姓名。
let useFormCtx=null;
function refreshUseDraft(){
  if(!useFormCtx)return;
  const whoId=(useFormCtx.kind==='prize'?$('pzn_who'):$('ui_target'))?.value||'';
  const targetName=whoId?(view?.state?.characters?.[whoId]?.name||''):'';
  const it=view?.state?.inventory?.[useFormCtx.itemId];
  if(useFormCtx.kind==='prize'){
    const prize=WHEEL_POOL_BY_ID[it?.refId]||{},box=$('pzn_draft');
    const extra=String($('pzn_wish')?.value||'').trim();
    if(box)box.value=buildItemInputDraft({category:'WHEEL_PRIZE',name:prize.name||'',summary:prize.summary||'',hint:prize.hint||'',targetName})+(extra?`（我补充的细节：${extra}）`:'');
    return;
  }
  const def=SURREAL_ITEM_BY_ID[it?.refId]||{},box=$('ui_draft');
  if(box)box.value=buildItemInputDraft({category:'SURREAL_ITEM',name:def.name||'',summary:def.effect||'',targetName});
}
// rc.58（4A 方案 A §6.2 + 原型 第四部分 §1.2）：人物资料纠错弹窗。DOM、类名与文案逐字照抄方案。
function profileEditForm(personRef){
  const c=view?.state?.characters?.[personRef];
  if(!c)return;
  const P=WHEEL_COPY.profileEdit;
  showModal(`<h3>${esc(fill(P.modalTitle, { name: c.name }))}</h3>
<p class="notice">${esc(P.modalNotice)}</p>
<div class="profile-edit-form" data-profile-edit-root="${esc(c.id)}">
  <div class="pe-section-title">${esc(P.secBasic)}</div>
  <div class="form-row">
    <div class="field" data-pe-wrap="age">
      <label for="pe_age">${esc(P.lblAge)} <span class="required">*</span></label>
      <input id="pe_age" data-pe-field="age" type="text" inputmode="numeric" autocomplete="off" maxlength="2" value="${esc(c.age)}" placeholder="${esc(P.phAge)}">
      <div class="field-msg field-hint" id="pe_age_msg">${esc(P.hintAge)}</div>
    </div>
    <div class="field" data-pe-wrap="beautyScore">
      <label for="pe_beautyScore">${esc(P.lblBeauty)} <span class="required">*</span></label>
      <input id="pe_beautyScore" data-pe-field="beautyScore" type="text" inputmode="numeric" autocomplete="off" maxlength="3" value="${esc(c.beautyScore ?? 70)}" placeholder="${esc(P.phBeauty)}">
    </div>
  </div>
  <div class="form-row">
    <div class="field" data-pe-wrap="occupation">
      <label for="pe_occupation">${esc(P.lblOccupation)}</label>
      <input id="pe_occupation" data-pe-field="occupation" type="text" autocomplete="off" maxlength="100" value="${esc(c.occupation || '')}" placeholder="${esc(P.phOccupation)}">
    </div>
    <div class="field" data-pe-wrap="relationshipLabel">
      <label for="pe_relationshipLabel">${esc(P.lblRelation)} <span class="required">*</span></label>
      <input id="pe_relationshipLabel" data-pe-field="relationshipLabel" type="text" autocomplete="off" maxlength="12" value="${esc(c.relationshipLabel || '熟人')}" placeholder="${esc(P.phRelation)}">
    </div>
  </div>
  <div class="form-row">
    <div class="field" data-pe-wrap="addressing">
      <label for="pe_addressing">${esc(P.lblAddressing)}</label>
      <input id="pe_addressing" data-pe-field="addressing" type="text" autocomplete="off" maxlength="20" value="${esc(c.addressing || '')}" placeholder="${esc(P.phAddressing)}">
    </div>
    <div class="field" data-pe-wrap="cupSize">
      <label for="pe_cupSize">${esc(P.lblCup)}</label>
      <select id="pe_cupSize" data-pe-field="cupSize">
        <option value="" ${!c.cupSize ? 'selected' : ''}>${esc(P.cupAuto)}</option>
        ${['A','B','C','D','E','F','G'].map(cup => `<option value="${cup}" ${c.cupSize === cup ? 'selected' : ''}>${cup} 罩杯</option>`).join('')}
      </select>
    </div>
  </div>
  <div class="field" data-pe-wrap="personalityTags">
    <label for="pe_personalityTags">${esc(P.lblTags)}</label>
    <input id="pe_personalityTags" data-pe-field="personalityTags" type="text" autocomplete="off" maxlength="90" value="${esc((c.personalityTags || []).join('、'))}" placeholder="${esc(P.phTags)}">
  </div>
  <div class="field" data-pe-wrap="recentGoal">
    <label for="pe_recentGoal">${esc(P.lblRecentGoal)}</label>
    <textarea id="pe_recentGoal" data-pe-field="recentGoal" rows="2" maxlength="200" placeholder="${esc(P.phRecentGoal)}">${esc(c.recentGoal || '')}</textarea>
  </div>
  <div class="field" data-pe-wrap="longTermDream">
    <label for="pe_longTermDream">${esc(P.lblLongTermDream)}</label>
    <textarea id="pe_longTermDream" data-pe-field="longTermDream" rows="2" maxlength="200" placeholder="${esc(P.phLongTermDream)}">${esc(c.longTermDream || '')}</textarea>
  </div>

  <button type="button" class="pe-fold-btn" data-toggle-edit-body="1" aria-expanded="false">${esc(P.secBodyToggleClosed)}</button>
  <div id="peBodyDrawer" class="pe-body-drawer" hidden>
    <div class="pe-grid-3">
      <div class="field" data-pe-wrap="heightCm"><label for="pe_heightCm">${esc(P.lblHeight)}</label><input id="pe_heightCm" data-pe-field="heightCm" type="text" inputmode="decimal" autocomplete="off" maxlength="5" value="${esc(c.heightCm ?? '')}" placeholder="${esc(P.phHeight)}"></div>
      <div class="field" data-pe-wrap="weightKg"><label for="pe_weightKg">${esc(P.lblWeight)}</label><input id="pe_weightKg" data-pe-field="weightKg" type="text" inputmode="decimal" autocomplete="off" maxlength="5" value="${esc(c.weightKg ?? '')}" placeholder="${esc(P.phWeight)}"></div>
      <div class="field" data-pe-wrap="shoeSizeEu"><label for="pe_shoeSizeEu">${esc(P.lblShoe)}</label><input id="pe_shoeSizeEu" data-pe-field="shoeSizeEu" type="text" inputmode="decimal" autocomplete="off" maxlength="4" value="${esc(c.shoeSizeEu ?? '')}" placeholder="${esc(P.phShoe)}"></div>
    </div>
    <div class="pe-grid-3">
      <div class="field" data-pe-wrap="bustCm"><label for="pe_bustCm">${esc(P.lblBust)}</label><input id="pe_bustCm" data-pe-field="bustCm" type="text" inputmode="decimal" autocomplete="off" maxlength="5" value="${esc(c.bustCm ?? '')}" placeholder="${esc(P.phBust)}"></div>
      <div class="field" data-pe-wrap="waistCm"><label for="pe_waistCm">${esc(P.lblWaist)}</label><input id="pe_waistCm" data-pe-field="waistCm" type="text" inputmode="decimal" autocomplete="off" maxlength="5" value="${esc(c.waistCm ?? '')}" placeholder="${esc(P.phWaist)}"></div>
      <div class="field" data-pe-wrap="hipCm"><label for="pe_hipCm">${esc(P.lblHip)}</label><input id="pe_hipCm" data-pe-field="hipCm" type="text" inputmode="decimal" autocomplete="off" maxlength="5" value="${esc(c.hipCm ?? '')}" placeholder="${esc(P.phHip)}"></div>
    </div>
    <div class="field" data-pe-wrap="appearance">
      <label for="pe_appearance">${esc(P.lblAppearance)}</label>
      <textarea id="pe_appearance" data-pe-field="appearance" rows="2" maxlength="500" placeholder="${esc(P.phAppearance)}">${esc(c.appearance || '')}</textarea>
    </div>
    <div class="field" data-pe-wrap="body">
      <label for="pe_body">${esc(P.lblBody)}</label>
      <textarea id="pe_body" data-pe-field="body" rows="2" maxlength="500" placeholder="${esc(P.phBody)}">${esc(c.body || '')}</textarea>
    </div>
  </div>
  <p class="error-note" id="peErrorNote" hidden></p>
</div>
<div class="row">
  <button type="button" class="btn secondary" data-act="cancel">${esc(P.btnCancel)}</button>
  <button type="button" class="btn" data-confirm-edit-profile="${esc(c.id)}">${esc(P.btnSave)}</button>
</div>`);
}
function prizeUseNowForm(itemId) {
  const it = view.state.inventory?.[itemId];
  const prize = WHEEL_POOL_BY_ID[it?.refId] || { name: it?.refId || '', summary: '', hint: '' };
  const people = Object.values(view.state.characters).filter((c) => c.trackingState === 'RECORDED');
  const draftText = buildItemInputDraft({ category: 'WHEEL_PRIZE', name: prize.name, summary: prize.summary || '', hint: prize.hint || '', targetName: '' });
  useFormCtx = { kind: 'prize', itemId };
  showModal(`<h3>${esc(WHEEL_COPY.bag.prizes.useNowTitle)}</h3>
    <p><b>NO.${esc(prize.no || '')} ${esc(prize.name)}</b></p>
    <p class="muted">${esc(prize.summary || '')}</p>
    <div class="field"><label for="pzn_who">${esc(WHEEL_COPY.bag.prizes.useTargetLabel)}</label><select id="pzn_who"><option value="">不指定（当前在场或独享）</option>${people.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></div>
    <div class="field"><label for="pzn_wish">${esc(WHEEL_COPY.bag.prizes.optWishLabel)}</label><input id="pzn_wish" type="text" maxlength="120" placeholder="${esc(WHEEL_COPY.bag.prizes.optWishPlaceholder)}"></div>
    <p class="notice">${esc(WHEEL_COPY.bag.prizes.useNowNotice)}</p>
    <textarea class="story-draft" id="pzn_draft">${esc(draftText)}</textarea>
    <div class="row">
      <button class="btn secondary" data-act="cancel">取消</button>
      <button class="btn" data-confirm-use-prize="${esc(itemId)}">${esc(WHEEL_COPY.bag.prizes.useNowConfirm)}</button>
    </div>`);
}
// rc.58（4A 方案 B 第四部分 §2.2）：NO.53「终端最终愿望 · 许愿台」。DOM、类名与文案逐字照抄方案。
const ASSET_KIND_CN = {HOUSE: '房产', CAR: '座驾', BUSINESS: '产业', YACHT_JET: '游艇专机', LUXURY: '奢品', COLLECTIBLE: '藏品', OTHER: '其他'};
function wishAssetPreview(assetName, wishText) {
  if (!String(assetName || '').trim()) return '';
  const kind = resolveCustomAssetKind(assetName, `${wishText || ''} ${assetName}`);
  const value = ASSET_TIER_TABLE[kind].TOP;
  return fill(WHEEL_COPY.bag.prizes.wishModal.assetPreviewTpl, {kindLabel: ASSET_KIND_CN[kind] || '资产', value: formatYuanReadable(value)});
}
function buildWishInputDraft({kind, wishText, assetName, targetName}) {
  const W = WHEEL_COPY.bag.prizes.wishModal;
  const tpl = W['draftTpl' + (kind || 'CUSTOM')] || W.draftTplCUSTOM;
  const kindGuess = resolveCustomAssetKind(assetName || '资产', `${wishText || ''} ${assetName || ''}`);
  return fill(tpl, {
    who: targetName ? `（作用对象／同行：${targetName}）` : '',
    wishText: wishText || '',
    assetName: assetName || '',
    kindLabel: ASSET_KIND_CN[kindGuess] || '资产',
    value: formatYuanReadable(ASSET_TIER_TABLE[kindGuess].TOP),
  });
}
let wishCtx = null;
function refreshWishDraft() {
  if (!wishCtx) return;
  const box = $('pzn_draft'), wishText = $('w53_wish_text')?.value || '', assetName = $('w53_asset_name')?.value || '';
  const whoId = $('pzn_who')?.value || '', targetName = whoId ? (view?.state?.characters?.[whoId]?.name || '') : '';
  if (box) box.value = buildWishInputDraft({kind: wishCtx.kind, wishText, assetName, targetName});
  const preview = $('w53_asset_preview');
  if (preview) preview.textContent = wishAssetPreview(assetName, wishText);
}
function wishPrizeUseForm(itemId, kind = 'CUSTOM', wishText = '', assetName = '') {
  const W = WHEEL_COPY.bag.prizes.wishModal;
  const people = Object.values(view.state.characters).filter((c) => c.trackingState === 'RECORDED');
  wishCtx = {kind, itemId};
  const draftText = buildWishInputDraft({kind, wishText, assetName, targetName: ''});
  showModal(`<h3>${esc(W.title)}</h3>
<div class="wish-modal-root" data-wish-modal="${esc(itemId)}" data-wish-kind="${esc(kind)}">
  <div class="wish-hero-card">
    <div class="wish-hero-kicker">${esc(W.kicker)}</div>
    <p class="wish-hero-sub">${esc(W.sub)}</p>
  </div>

  <div class="pe-section-title">${esc(W.secKind)}</div>
  <div class="wish-kind-grid" role="radiogroup" aria-label="${esc(W.secKind)}">
    ${['ASSET', 'ROMANCE', 'POWER', 'CUSTOM'].map(k => {
      const kd = W.kinds[k];
      const on = kind === k;
      return `<button type="button" class="wish-kind-btn ${on ? 'on' : ''}" role="radio" aria-checked="${on}" data-wish-kind-pick="${k}">
        <span class="wk-top"><b>${esc(kd.title)}</b><span class="wk-badge">${esc(kd.badge)}</span></span>
        <small class="wk-desc">${esc(kd.desc)}</small>
      </button>`;
    }).join('')}
  </div>

  <div id="wishAssetBox" class="wish-asset-box" ${kind === 'ASSET' ? '' : 'hidden'}>
    <div class="field" data-wish-wrap="assetName">
      <label for="w53_asset_name">${esc(W.lblAssetName)} <span class="required">*</span></label>
      <input id="w53_asset_name" type="text" autocomplete="off" maxlength="40" value="${esc(assetName)}" placeholder="${esc(W.phAssetName)}">
    </div>
    <div class="wish-asset-preview" id="w53_asset_preview">${esc(wishAssetPreview(assetName, wishText))}</div>
  </div>

  <div class="field">
    <label for="pzn_who">${esc(W.lblTarget)}</label>
    <select id="pzn_who">
      <option value="">${esc(W.optTargetNone)}</option>
      ${people.map(c => `<option value="${esc(c.id)}">${esc(c.name)}（${esc(c.relationshipLabel)} · ♥${c.affection}）</option>`).join('')}
    </select>
  </div>

  <div class="field" data-wish-wrap="wishText">
    <label for="w53_wish_text">${esc(W.lblWishText)} <span class="required">*</span></label>
    <textarea id="w53_wish_text" rows="3" maxlength="120" placeholder="${esc(W['phWish' + kind] || W.phWishCUSTOM)}">${esc(wishText)}</textarea>
  </div>

  <div class="field">
    <label for="pzn_draft">${esc(W.lblDraftPreview)}</label>
    <textarea class="story-draft" id="pzn_draft" rows="4">${esc(draftText)}</textarea>
  </div>

  <p class="notice">${esc(W.notice)}</p>
  <p class="error-note" id="w53_error" hidden></p>
</div>
<div class="row">
  <button type="button" class="btn secondary" data-act="cancel">${esc(W.btnCancel)}</button>
  <button type="button" class="btn gold" data-confirm-use-prize="${esc(itemId)}">${esc(W.btnConfirm)}</button>
</div>`);
}
// rc.37 使用通道：玩法券排进日程 / 奇物使用 / 奇物叙事引导。
function prizeScheduleForm(itemId){
  const it=view.state.inventory?.[itemId];const prize=WHEEL_POOL_BY_ID[it?.refId]||{};
  const people=Object.values(view.state.characters).filter(c=>c.trackingState==='RECORDED');
  showModal(`<h3>${esc(WHEEL_COPY.bag.prizes.scheduleTitle)}</h3><p class="muted">NO.${esc(prize.no||'')} ${esc(prize.name||'')}</p>
    <div class="form-row">${field('日期','pz_date',view.state.world.date,{type:'date'})}${field('时间','pz_time',view.state.world.time,{type:'time'})}</div>
    ${field('地点','pz_location',view.state.scene.location)}
    <div class="field"><label for="pz_who">同行人物（可不选）</label><select id="pz_who">${'<option value="">不指定</option>'}${people.map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></div>
    ${field('备注','pz_notes',prize.hint||'',{area:true})}
    <div class="row"><button class="btn secondary" data-act="cancel">取消</button><button class="btn" data-save-prize="${esc(itemId)}">${esc(WHEEL_COPY.bag.prizes.scheduleSubmit)}</button></div>`);
}
function useItemForm(itemId){
  const it=view.state.inventory?.[itemId];const def=SURREAL_ITEM_BY_ID[it?.refId]||{name:it?.refId||'',effect:''};
  const people=Object.values(view.state.characters).filter(c=>c.trackingState==='RECORDED');
  const needTarget=it?.refId==='it_mirror';
  const draftText=buildItemInputDraft({category:'SURREAL_ITEM',name:def.name,summary:def.effect||'',targetName:''});
  useFormCtx={kind:'item',itemId};
  showModal(`<h3>${esc(WHEEL_COPY.bag.surreal.useTitle)}</h3><p class="muted">${esc(def.name)}</p>
    ${needTarget?`<div class="field"><label for="ui_target">${esc(WHEEL_COPY.bag.surreal.useTargetLabel)}</label><select id="ui_target">${people.map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></div>`:''}
    <p class="notice">${esc(def.consumable?WHEEL_COPY.bag.surreal.useNoticeConsumable:WHEEL_COPY.bag.surreal.useNoticePermanent)}</p>
    <textarea class="story-draft" id="ui_draft">${esc(draftText)}</textarea>
    <div class="row"><button class="btn secondary" data-act="cancel">取消</button><button class="btn" data-confirm-use-item="${esc(itemId)}">${esc(WHEEL_COPY.bag.surreal.useConfirmInput)}</button></div>`);
}
function promptForm(itemId){
  const it=view.state.inventory?.[itemId];const def=SURREAL_ITEM_BY_ID[it?.refId]||{name:it?.refId||'',effect:''};
  const draftText=buildItemInputDraft({category:'SURREAL_ITEM',name:def.name,summary:def.effect||'',targetName:''});
  showModal(`<h3>${esc(WHEEL_COPY.bag.surreal.promptTitle)}</h3><p class="muted">${esc(WHEEL_COPY.bag.surreal.promptSub)}</p><textarea class="story-draft" readonly>${esc(def.effect||'')}</textarea><textarea class="story-draft" id="ui_draft2">${esc(draftText)}</textarea><div class="row"><button class="btn secondary" data-act="cancel">关闭</button><button class="btn" data-fill-prompt="${esc(itemId)}">${esc(WHEEL_COPY.bag.surreal.useConfirmInput)}</button></div>`);
}
// rc.56-formA（方案 §5 L452）：collect 不再抛错中断草稿；数字串按规则归一到 number|null，非法字符串原样留给校验器标错。
function collect(){
  draft.city='云澜市';
  let changed=false;
  document.querySelectorAll('#wizard [data-field]').forEach(el=>{
    const k=el.dataset.field;if(k.startsWith('_'))return;
    const rule=SETUP_FIELD_RULES[k],raw=el.value;let value=raw;
    if(rule?.kind==='int'){const digits=normalizeNumericInput(raw);value=digits===''?null:Number(digits);}
    else if(rule?.kind==='decimal'){
      const s=normalizeNumericInput(raw,{allowDecimal:true});
      if(s===''||s==='.')value=null;
      else{
        const n=Number(s);
        // 方案 §6：合法值才归一（一位小数）；越界值一律原样保留，让界面把它标红给玩家改
        value=(Number.isFinite(n)&&n>=rule.min&&n<=rule.max)?Math.round(n*10)/10:raw;
      }
    }
    if(draft[k]!==value&&k!=='name'&&k!=='age')changed=true;
    draft[k]=value;
  });
  if($('f__gen_length'))draft.genitals={length:$('f__gen_length').value.trim()||'18cm',girth:$('f__gen_girth').value.trim()||'4.8cm',traits:$('f__gen_traits').value.trim()};
  const beauty=$('beautyNumber');if(beauty){const v=clampInteger(beauty.value,1,100);if(v!==null)draft.beautyScore=v;}
  const prowess=$('prowessNumber');if(prowess){const v=clampInteger(prowess.value,1,100);if(v!==null)draft.prowessScore=v;}
  if(changed)delete draft.openingPresetId;
}
function wizard(){fieldOptionsUI.close();
  if(view?.state){$('app').innerHTML=`<section class="setup"><div class="narrative"><h2>你的人生已启程</h2><p>${esc(view.state.user.name)} · ${esc(view.state.scene.location)}</p><p>本次开局已保留，可从聊天继续。打开右下角终端，查看此刻、她们和我的。</p>${view.error?`<p class="error-note">${esc(view.error)}</p>`:''}</div></section>`;return;}
  const d=draft;
  let body='';
  if(preview){body=`<h2 class="sec-title">确认你的起点</h2><p>${esc(d.name)}，${esc(d.age)}岁 · ${esc(d.city)}</p><p>初始现金 <b>${yuan(d.initialCashCents)}</b> · 已有资产 ${d.initialAssets.length} 项 · 初始熟人 ${d.contacts.length} 位</p><p class="notice">开始后将保存这次开局，并从你的设定展开故事。初始熟人缺失的简易资料会随开场正文一起补齐，九大档案可在人物详情中手动建档。</p><div class="card" style="margin:12px 0"><div class="settingrow" style="border-bottom:0;padding:2px 0 8px"><div><b>随机头像</b><div class="muted">开局起为新认识的女性自动配一张脸</div></div><div class="choice-row" role="group" aria-label="是否启用随机头像"><button type="button" class="chip ${view?.prefs?.randomAvatar!==false?'on':''}" data-setup-random-avatar="on" aria-pressed="${view?.prefs?.randomAvatar!==false}">开启（推荐）</button><button type="button" class="chip ${view?.prefs?.randomAvatar===false?'on':''}" data-setup-random-avatar="off" aria-pressed="${view?.prefs?.randomAvatar===false}">关闭</button></div></div><p class="notice" style="margin:0"><b>开启</b>：按颜值从图库随机配一张脸，配好后固定不变，第一次看图要联网。<br><b>关闭</b>：显示姓名首字，可以自己上传头像。<br>进游戏后可以在「终端设置」里改。</p></div><details><summary>查看完整设定</summary><pre style="white-space:pre-wrap;font:inherit">${esc(setupSummary(d))}</pre></details>`;}
  else if(step===0)body=`<div class="opening-presets" role="group" aria-label="开局预设">${openingPresets.map(p=>`<button type="button" class="mini-btn ${d.openingPresetId===p.id?'selected':''}" data-opening-preset="${p.id}" aria-pressed="${d.openingPresetId===p.id}"><b>${p.label}</b><small>${yuan(p.cashYuan*100)}</small></button>`).join('')}</div><p class="notice">一键填写其他设定、资产与熟人，姓名和年龄保留；填写后仍可修改。带下拉建议的输入框点击即可选用预设词条。</p><h2 class="sec-title">你是谁？</h2><p class="sub">从你的名字开始，定义自己的都市人生。</p><div class="form-row">${field('姓名','name',d.name,{required:true,placeholder:'输入你的名字（如：陆时行、陈默）'})}${field('年龄','age',d.age,{type:'number',min:18,max:80,required:true,placeholder:'18–80 整数（如：24）'})}</div><div class="form-row">${field('性别','gender',d.gender,{required:true,placeholder:'如：男（点击可选，或自由填写）'})}${field('职业','occupation',d.occupation,{required:true,placeholder:'当前身份或行业（如：独立建筑师、投行合伙人）'})}</div><div class="form-row">${field('身高（CM，选填）','heightCm',d.heightCm??'',{type:'number',min:140,max:230,placeholder:'可留空，由模型自动补全（如：183）'})}${field('体重（KG，选填）','weightKg',d.weightKg??'',{type:'number',min:35,max:200,placeholder:'可留空，由模型自动补全（如：75）'})}</div>${field('鞋码（欧码，选填）','shoeSizeEu',d.shoeSizeEu??'',{type:'number',min:34,max:52,placeholder:'可留空，由模型自动补全（如：43）'})}${beautyControl(d.beautyScore)}${prowessControl(d.prowessScore??70)}<div class="form-row">${field('性器长度','_gen_length',d.genitals?.length||'18cm',{placeholder:'带单位（如：18cm、20cm）'})}${field('性器粗度','_gen_girth',d.genitals?.girth||'4.8cm',{placeholder:'直径或周长（如：4.8cm、5.2cm）'})}</div>${genitalTraits(d.genitals?.traits||'')}${field('外貌与气质','appearance',d.appearance,{area:true,required:true,placeholder:'写发型五官、穿衣风格与给人的第一印象（如：黑色短发利落，鼻梁高挺，常戴金丝半框眼镜，眼神沉稳内敛）'})}${field('身材','body',d.body,{area:true,required:true,placeholder:'写体型骨架与锻炼痕迹（如：宽肩窄腰体型匀称，常年游泳保持着紧实流畅的胸腹肌理）'})}${field('背景经历','background',d.background,{area:true,required:true,placeholder:'写来云澜市的经历、目前的经济境遇与人生念想（如：在云澜市打拼三年的青年设计师，刚独立接手工作室，渴望在东岸站稳脚跟）'})}`;
  else if(step===1)body=`<h2 class="sec-title">选择生活的起点</h2><p class="sub">初始现金与你们未来的专属奖池分别计算。</p><div class="field"><label>初始现金（元）</label><div class="choice-row" role="group" aria-label="初始现金">${cashOptions.map(n=>`<button type="button" class="chip ${d.initialCashCents===n*100?'on':''}" data-cash="${n}" aria-pressed="${d.initialCashCents===n*100}">${yuan(n*100)}</button>`).join('')}</div></div><p class="notice">开局城市：云澜市</p>${field('当前地点','currentLocation',d.currentLocation,{required:true,placeholder:'格式：城区·具体场所（如：江城区·翠湖公寓客厅、东岸商业区·写字楼下咖啡座）'})}${field('工作与生活','workLifeDescription',d.workLifeDescription,{area:true,placeholder:'写日常作息、工作节奏与闲暇爱好（如：平时居家画图办公，周末喜欢逛独立书店、健身或约熟人小酌）'})}<div class="form-row">${field('起始日期','startDate',d.startDate,{type:'date',required:true,placeholder:'YYYY-MM-DD（如：2026-01-05）'})}${field('起始时间','startTime',d.startTime,{type:'time',required:true,placeholder:'HH:mm（如：09:00）'})}</div>${field('天气','weather',d.weather,{placeholder:'写天气与体感（如：晴，微风、雨后初霁，空气微凉）'})}<div class="section-head"><h3>已有资产</h3><button class="mini-btn" data-act="add-asset">＋ 登记资产</button></div>${d.initialAssets.map(a=>`<div class="person-preview"><b>${esc(a.name)}</b><span>${yuan(a.bookValueCents)} · ${esc(a.ownershipNote)}<br>${esc(assetDescription(a))}</span><div class="choice-row"><button class="mini-btn" data-edit-asset="${esc(a.assetId)}">编辑</button><button class="mini-btn" data-remove-asset="${esc(a.assetId)}">移除</button></div></div>`).join('')||'<p class="notice">开局资产按既有财产登记，不形成新的收入或支出。</p>'}`;
  else body=`<h2 class="sec-title">生活里熟悉的人</h2><p class="sub">可不添加。只有当下同场景的人才会显示在「此刻」。</p>${d.contacts.map(c=>`<div class="person-preview"><b>${esc(c.name)} · ${c.age}岁</b><span>${esc(c.relationshipLabel)} · 好感 ${c.affection} · ${c.present?'此刻在场':'暂不在场'}</span><div class="choice-row"><button class="mini-btn" data-edit-contact="${esc(c.id)}">编辑</button><button class="mini-btn" data-remove-contact="${esc(c.id)}">移除</button></div></div>`).join('')}<div class="field"><label for="setupContactPreset">预设熟人</label><select id="setupContactPreset" data-contact-preset-picker><option value="">选择人物后编辑资料…</option>${contactPresets.map(p=>`<option value="${esc(p.presetId)}">${esc(p.label)} · ${p.age}岁 · ${esc(p.occupation)}</option>`).join('')}</select></div><button class="btn secondary full" data-act="add-contact">＋ 添加初始熟人</button><p class="notice">每位正式熟人的奖池从零累积，实际消费与重要互动会形成待领奖励。最多20位，缺失的简易资料随开场正文补齐，九大档案按需手动建档。</p><div class="section-head"><h3>${esc(RROSTER.setupRelHead)}</h3><span class="muted">${(d.relations||[]).length} 位</span></div><p class="notice">${esc(RROSTER.setupRelSub)}</p>${(d.relations||[]).map(r=>`<div class="person-preview"><b>${esc(r.name)} · ${esc(r.age)}岁 · ${esc(r.gender==='female'?'女':r.gender==='male'?'男':'其他')}</b><span>${esc(r.relationshipLabel||'')}${r.occupation?' · '+esc(r.occupation):''} · ${r.present?'此刻在场':'暂不在场'}</span><div class="choice-row"><button class="mini-btn" data-edit-relation-setup="${esc(r.id)}">编辑</button><button class="mini-btn" data-remove-relation="${esc(r.id)}">移除</button></div></div>`).join('')}<button class="btn secondary full" data-act="add-relation">${esc(RROSTER.setupRelBtnAdd)}</button>`;
  // rc.56-formA（方案 §4.4 / §6）：旧草稿在别的步骤存在非法项时，顶部给一条提醒 +「去修改」。
  const firstIssue=findFirstDraftIssue(d);
  const banner=firstIssue&&firstIssue.step!==step?`<div class="draft-warn-banner" role="alert"><span>${esc(DRAFT_WARN_TEXT)}</span><button type="button" class="mini-btn" data-act="jump-first-error">${esc(DRAFT_WARN_BTN)}</button></div>`:'';
  $('app').innerHTML=`<main class="setup"><section id="wizard" class="wizard"><div class="wizard-hero"><div class="eyebrow">神豪终端 / 自由人生</div><h1>你的故事，由你定义。</h1><p>身份、财富和熟悉的人，都由你书写。</p><div class="steps">${[0,1,2].map(i=>`<div class="${i<=step?'active':''}"></div>`).join('')}</div><div class="step-label">${preview?'最后一步 · 确认起点':['01 · 塑造身份','02 · 设定起点','03 · 已有关系'][step]}</div></div><div class="wizard-body">${banner}${body}${view.error?`<p class="error-note">${esc(view.error)}</p>`:''}<div class="wizard-actions"><button class="btn secondary" data-act="back" ${step===0&&!preview||view.busy?'disabled':''}>返回</button><button class="btn" data-act="next" ${view.busy||!view.nativeReady?'disabled':''}>${preview?'开始我的人生':step===2?'预览开局':'下一步'}</button></div></div></section></main>`;
  // rc.56-formA（方案 §2.2）：颜值/性能力数字框同样禁非数字、失焦钳位并同步滑块
  const scorePair=(numId,sliderId,hintId,key,fallback,label)=>{
    const num=$(numId),slider=$(sliderId),hint=$(hintId);
    if(!num||!slider)return;
    const paint=v=>{
      slider.value=String(v);num.value=String(v);draft[key]=v;
      const tier=key==='beautyScore'?beautyTier(v):prowessTier(v);
      if(hint)hint.textContent=tier.label+' · '+(key==='beautyScore'?'好感':'堕落')+'加成 '+(tier.modifier>0?'+':'')+tier.modifier;
      saveDraft();
    };
    num.addEventListener('input',()=>{const clean=normalizeNumericInput(num.value);if(num.value!==clean)num.value=clean;const v=Number(clean);if(Number.isInteger(v)&&v>=1&&v<=100)paint(v);});
    num.addEventListener('blur',()=>paint(clampInteger(num.value,1,100)??fallback));
    // 滑块 ↔ 数字框双向：拖滑块必须回写数字与草稿（上一版只写了数字框一侧，滑块被拖也不生效）
    slider.addEventListener('input',()=>{const v=clampInteger(slider.value,1,100);if(v!==null)paint(v);});
  };
  scorePair('beautyNumber','beautySlider','beautyHint','beautyScore',60,'颜值');
  scorePair('prowessNumber','prowessSlider','prowessHint','prowessScore',70,'性能力');
  document.querySelectorAll('[data-field]').forEach(el=>el.addEventListener('input',()=>{try{collect();saveDraft();}catch{}}));
  bindSetupGuards();
  markStepIssues();
  updateSetupConnection();
}
function updateSetupConnection(){
  if(!setup||!$('wizard'))return;
  let status=$('setupConnection');
  if(!status){status=document.createElement('p');status.id='setupConnection';status.className='notice';status.setAttribute('role','status');document.querySelector('.wizard-actions').before(status);}
  const stopped=window.parent.__CJ_SHENGHAO_SCRIPT_LOADER__?.inspect?.().off;
  status.textContent=view.busy?setupStatus(view):view.nativeReady?'':stopped?'终端暂时停用：'+stopped+'。仍可填写并保存草稿。':connectionExpired?'连接尚未完成，可继续填写；开始前请检查角色脚本与网络，页面会自动重连。':'可先填写设定，终端正在后台连接；连接完成后即可开始。';
  status.hidden=!status.textContent;
  document.querySelector('[data-act="next"]').disabled=!!view.busy||(preview&&(!api||!view.nativeReady||!!stopped));
  document.querySelector('[data-act="back"]').disabled=!!view.busy||(step===0&&!preview);
}
// rc.56-formA（方案 §5 L454）：渲染前安全钳位，防旧草稿越界把 beautyTier/prowessTier 抛错导致白屏；
// 数字框改 type=text + inputmode（方案 §2.5），小字说明用方案 §4.2 定稿文案。
const safeScore=(score,fallback)=>{const n=Number(score);return Number.isFinite(n)?Math.min(100,Math.max(1,Math.round(n))):fallback;};
function prowessControl(score){const safe=safeScore(score,70),t=prowessTier(safe);return `<div class="field beauty-control"><label for="prowessSlider">性能力 · 1–100</label><div class="beauty-inputs"><input id="prowessSlider" type="range" min="1" max="100" step="1" value="${safe}" aria-describedby="prowessHint"><input id="prowessNumber" type="text" inputmode="numeric" autocomplete="off" value="${safe}" aria-label="性能力数值"></div><p id="prowessHint" class="notice">${t.label} · 堕落加成 ${t.modifier>0?'+':''}${t.modifier}</p><small class="muted">${PROWESS_HINT}</small></div>`;}
function genitalTraits(value){return `<div class="field"><label for="f__gen_traits">性器特征</label><textarea id="f__gen_traits" data-field="_gen_traits" rows="2" maxlength="300" placeholder="写形状、青筋脉络、温度或实战特质（点击可选预设，如：柱身粗壮笔直，青筋分明，充血后热度惊人）">${esc(value)}</textarea></div>`;}
function beautyControl(score){const safe=safeScore(score,60),t=beautyTier(safe);return `<div class="field beauty-control"><label for="beautySlider">颜值 · 1–100</label><div class="beauty-inputs"><input id="beautySlider" type="range" min="1" max="100" step="1" value="${safe}" aria-describedby="beautyHint"><input id="beautyNumber" type="text" inputmode="numeric" autocomplete="off" value="${safe}" aria-label="颜值数值"></div><p id="beautyHint" class="notice">${t.label} · 好感加成 ${t.modifier>0?'+':''}${t.modifier}</p><small class="muted">${BEAUTY_HINT}</small></div>`;}
function setupSummary(d){const bodyParts=[],bodyMissing=[];if(d.heightCm)bodyParts.push(`身高${d.heightCm}CM`);else bodyMissing.push('身高');if(d.weightKg)bodyParts.push(`体重${d.weightKg}KG`);else bodyMissing.push('体重');if(d.shoeSizeEu)bodyParts.push(`鞋码${d.shoeSizeEu}码`);else bodyMissing.push('鞋码');const bodyNums=bodyParts.length?bodyParts.join(' / ')+(bodyMissing.length?fill(BODY_MISSING_TPL,{missingLabels:bodyMissing.join('、')}):''):BODY_EMPTY_TEXT;const tags=userProfileTags({user:{...d,cashCents:d.initialCashCents}}).map(t=>t.text).join(' · ');return `姓名：${d.name}\n年龄：${d.age}\n个人标签：${tags}\n身体数据：${bodyNums}\n颜值：${d.beautyScore}/100\n性能力：${d.prowessScore??70}/100（${d.genitals?.length||'18cm'} / ${d.genitals?.girth||'4.8cm'}）\n性别：${d.gender}\n外貌：${d.appearance}\n身材：${d.body}\n职业：${d.occupation}\n经历：${d.background}\n城市：${d.city}\n地点：${d.currentLocation}\n生活：${d.workLifeDescription}\n资产：${d.initialAssets.map(a=>a.name+' '+yuan(a.bookValueCents)+' · '+assetDescription(a)).join('、')||'无'}\n熟人：${d.contacts.map(c=>c.name+' '+c.relationshipLabel+' '+c.affection+'好感').join('、')||'无'}\n随机头像：${view?.prefs?.randomAvatar===false?'关闭（显示姓名首字或自行上传）':'开启（按颜值档抽卡随机配图）'}`;}
function showModal(html){fieldOptionsUI.close();modalReturn=document.activeElement;const match=html.match(/^<h3>([\s\S]*?)<\/h3>/);$('modal').innerHTML='<div class="modal-head"><h3>'+(match?match[1]:'查看详情')+'</h3><button class="modal-close" data-act="cancel" aria-label="关闭弹窗"><span>×</span></button></div><div class="modal-body">'+(match?html.slice(match[0].length):html)+'</div>';$('modalOverlay').style.display='flex';$('modal').focus();syncBottomHeight();}
function closeModal(){contactToken+=1;useFormCtx=null;api?.cancelExpandContact?.();fieldOptionsUI.close();$('modalOverlay').style.display='none';$('modal').innerHTML='';modalReturn?.focus?.();syncBottomHeight();}
// rc.29：建档期间给读秒、可中止、失败在弹窗里说明原因，不再只留一个死按钮。
function stopBuildTimer(){clearInterval(buildTimer);buildTimer=null;}
function startBuildUI(){
  buildingProfile=true;stopBuildTimer();
  const modal=$('modal'),body=modal?.querySelector('.modal-body');
  if(body&&!body.querySelector('#buildStatusNote'))body.insertAdjacentHTML('beforeend','<p class="notice" id="buildStatusNote">正在结合基础设定与过往经历生成九大档案，请勿关闭页面…</p>');
  for(const el of modal?.querySelectorAll('[data-act="cancel"]')||[]){el.dataset.act='cancel-build';if(el.classList.contains('btn'))el.textContent='中止建档';}
  const t0=Date.now();
  const tick=()=>{const sec=Math.floor((Date.now()-t0)/1000);const live=$('modal')?.querySelector('[data-confirm-build]');if(!live)return;live.disabled=true;live.textContent='正在建档… ('+sec+'s)';};
  tick();buildTimer=setInterval(tick,500);
}
function failBuildUI(error){
  stopBuildTimer();buildingProfile=false;
  const modal=$('modal'),body=modal?.querySelector('.modal-body');
  body?.querySelector('#buildStatusNote')?.remove();
  if(body&&!body.querySelector('.error-note'))body.insertAdjacentHTML('beforeend','<p class="error-note">'+esc(errorText(error))+'</p>');
  const confirm=modal?.querySelector('[data-confirm-build]');
  if(confirm){confirm.disabled=false;confirm.textContent='重试建档';}
  for(const el of modal?.querySelectorAll('[data-act="cancel-build"]')||[]){el.dataset.act='cancel';if(el.classList.contains('btn'))el.textContent='关闭';}
}
const rowButtons=(text,action)=>`<div class="row"><button class="btn secondary" data-act="cancel">取消</button><button class="btn" data-act="${action}">${text}</button></div>`;
// rc.56b（方案 B §2.2）：改称呼弹窗。文案取自 rc56b-copy.generated.js（脚本从方案 §5.6 抠取）。
function addressingForm(personRef){
  const c=woman(personRef);if(!c)return;
  showModal(`<h3>${esc(RENAME_COPY.title)}</h3><p class="muted">${esc(RENAME_COPY.note)}</p><div class="field"><label for="f_addressing">${esc(RENAME_COPY.title)}</label><input id="f_addressing" maxlength="20" autocomplete="off" value="${esc(c.addressing||'')}" placeholder="${esc(RENAME_COPY.placeholder)}"></div><div class="row"><button class="btn secondary" data-act="cancel">${esc(RENAME_COPY.cancel)}</button><button class="btn" data-confirm-addressing="${esc(personRef)}">${esc(RENAME_COPY.save)}</button></div>`);
}function assetForm(assetId=null){
  editingAssetId=assetId;
  const existing=assetId?draft.initialAssets.find(x=>x.assetId===assetId):null;
  const kind=existing?.kind||'HOUSE';
  const yuanVal=existing?String(Math.round((existing.bookValueCents||0)/100)):'0';
  showModal(`<h3>${existing?'编辑已有资产':'登记已有资产'}</h3><div class="field"><label for="a_kind">类别</label><select id="a_kind">${[['HOUSE','房产'],['CAR','座驾'],['BUSINESS','产业（商铺／股权／公司／会所）'],['YACHT_JET','游艇专机'],['LUXURY','奢品（名表／珠宝／箱包）'],['COLLECTIBLE','藏品（名画／古董／名酒）'],['OTHER','其他']].map(([k,label])=>`<option value="${k}" ${kind===k?'selected':''}>${label}</option>`).join('')}</select></div>${field('名称','a_name',existing?.name||'',{placeholder:'如：翠湖公寓两居室、保时捷911、百达翡丽鹦鹉螺'})}${field('估值（元）','a_value',yuanVal,{placeholder:'支持数字或带万/亿（如：1500000 或 150万）'})}${field('位置／存放地点','a_note',existing?.locationNote||'',{placeholder:'如：江城区临江住宅区、住宅地下车库、本人随身佩戴'})}${field('简易描述（50字内）','a_description',existing?.description||'',{area:true,placeholder:'写核心规格与亮点（如：约180㎡南向江景平层，胡桃木精装带私人车位；留空将自动生成）'})}<p class="notice">描述写核心亮点即可：房产写面积与地段，座驾写型号与内饰，奢品与藏品写材质与来历。留空会按资产设定补全。</p>${field('产权说明','a_owner',existing?.ownershipNote||'本人全额所有，无债务',{placeholder:'如：本人全额所有，无债务'})}<p class="notice">本版登记本人全额拥有的资产；份额与负债暂不计入。</p>${rowButtons(existing?'保存修改':'登记','save-asset')}`);
}
// rc.59 §3.3：开局「初始因果」精简弹窗。不含好感/堕落/颜值/三围/私密字段。
let editingRelationId=null;
function setupRelationForm(relId=''){
  editingRelationId=relId||null;
  const r=(draft.relations||[]).find(x=>x.id===relId)||{name:'',gender:'male',age:10,birthday:'',relationshipLabel:'',addressing:'',occupation:'',personalityTags:'',appearance:'',body:'',recentGoal:'',knownFacts:'',present:true};
  const genderOpt=(v,label)=>`<option value="${v}" ${r.gender===v?'selected':''}>${label}</option>`;
  showModal(`<h3>${esc(relId?RROSTER.setupRelModalEdit:RROSTER.setupRelModalAdd)}</h3><div class="field"><label for="f_sr_brief">一句话描述（可选）</label><div class="row" style="justify-content:flex-start"><input id="f_sr_brief" placeholder="如：10 岁的女儿，读小学四年级" style="flex:1"><button type="button" class="mini-btn" data-act="rel-ai">${esc(RROSTER.setupRelAiBtn)}</button></div></div><p class="muted" id="relAiStatus">${esc(RROSTER.setupRelAiHint)}</p><div class="form-row">${field('姓名','sr_name',r.name,{required:true})}<div class="field"><label for="f_sr_gender">性别</label><select id="f_sr_gender">${genderOpt('male',RROSTER.relGenderMale)}${genderOpt('female',RROSTER.relGenderFemale)}${genderOpt('other',RROSTER.relGenderOther)}</select></div></div><div class="form-row">${field('年龄（0–120）','sr_age',r.age,{type:'number',min:0,max:120})}${field('生日（MM-DD，选填）','sr_birthday',r.birthday||'',{maxlength:5,placeholder:'如：06-15'})}</div>${field('与你的关系','sr_label',r.relationshipLabel,{placeholder:'如：女儿、亲妹妹、发小、生意伙伴'})}${field('对你的称呼','sr_addressing',r.addressing||'',{placeholder:'如：爸爸、哥、老陆'})}${field('身份/职业','sr_occupation',r.occupation||'',{placeholder:'如：小学四年级、高二学生、建筑师'})}${field('性格标签','sr_tags',r.personalityTags||'',{placeholder:'顿号或逗号分隔，最多 6 个'})}${field('外貌','sr_appearance',r.appearance||'',{area:true})}${field('体型','sr_body',r.body||'',{area:true})}${field('近期目标','sr_goal',r.recentGoal||'',{area:true})}${field('已知设定','sr_notes',r.knownFacts||'',{area:true})}<label class="settingrow" style="border-bottom:0"><span>${esc(RROSTER.setupRelPresent)}</span><input type="checkbox" id="f_sr_present" ${r.present?'checked':''}></label><div class="field-msg field-error" id="relErr" hidden></div><div class="row"><button class="btn secondary" data-act="cancel">取消</button><button class="btn" data-act="save-relation">保存</button></div>`);
}
function contactForm(presetId='',contactId=null){contactToken+=1;editingContactId=contactId;pendingHiddenScar='';showModal(`<h3>${contactId?'编辑初始熟人':'添加初始熟人'}</h3>
<div class="field"><label for="contactPreset">预设人物</label><select id="contactPreset" data-contact-preset-edit><option value="">自由填写</option>${contactPresets.map(p=>`<option value="${esc(p.presetId)}">${esc(p.label)}</option>`).join('')}</select></div>
<div class="field"><label for="f_c_brief">一句话描述角色</label><textarea id="f_c_brief" data-field="c_brief" rows="3" maxlength="400" placeholder="一句话描述角色（比如：高冷毒舌的富家千金发小，23岁，平时爱损我其实偷偷在意我…）"></textarea></div>
<div class="row" style="justify-content:space-between;margin:-4px 0 10px"><button type="button" class="btn secondary" data-act="ai-fill-contact">✨ 模型一键补全设定</button><button type="button" class="mini-btn" data-act="toggle-contact-custom" aria-expanded="${contactId?'true':'false'}">${contactId?'收起自定义设定 ▴':'自定义全部设定 ▾'}</button></div>
<p class="notice" id="contactAiStatus">写一句话点「模型一键补全设定」，自动帮你填好姓名、外貌三围、近期目标和私密身体细节；想逐项自己捏人，点右边「自定义全部设定」即可。</p>
<div id="contactCustomFields" ${contactId?'':'hidden'}>
  ${field('姓名','c_name','',{placeholder:'如：温迎、沈清弦（必填）'})}${field('年龄','c_age',24,{type:'number',min:18,max:80,placeholder:'18–80 整数（如：25）'})}${field('与你的关系','c_relation','朋友',{placeholder:'如：合租室友、设计同事、大学学姐、健身私教'})}${field('初始好感（0–100）','c_aff',40,{type:'number',min:0,max:100,placeholder:'陌生 0–20 / 熟人 30–50 / 暧昧 60+'})}${field('初始堕落度（0–100）','c_corruption',0,{type:'number',min:0,max:100,placeholder:'清白矜持填 0；有越界或沉沦过往可填 20–60'})}${field('颜值（1–100）','c_beauty',60,{type:'number',min:1,max:100,placeholder:'清秀 65 / 美艳 80 / 倾城 90+'})}${field('职业','c_job','',{placeholder:'如：花艺主理人、财经编辑、独立插画师'})}${field('罩杯（如 C）','c_cupSize','',{placeholder:'A–G 单字母（留空将按三围与身材自动推算）'})}${field('她对你的称呼（如 哥哥）','c_addressing','',{placeholder:'如：你、学弟、老板、陆先生'})}${field('性格标签（用顿号或逗号分隔）','c_personalityTags','',{placeholder:'1–6 个短词（如：高冷、知性、慢热、护短）'})}${field('外貌','c_appearance','',{area:true,placeholder:'写发型五官、妆容与日常穿搭风格（如：乌黑长发及腰，眉目清冷端庄，常穿剪裁得体的通勤风衣）'})}${field('身材','c_body','',{area:true,placeholder:'写身形比例与体态特点（如：身材高挑匀称，常年练习瑜伽使腰臀线条格外柔美紧致）'})}${[['身高（CM）','heightCm','如：168'],['体重（KG）','weightKg','如：52'],['胸围（CM）','bustCm','如：86'],['腰围（CM）','waistCm','如：60'],['臀围（CM）','hipCm','如：90'],['鞋码（欧码）','shoeSizeEu','如：37']].map(([label,k,ph])=>field(label,'c_'+k,'',{placeholder:ph})).join('')}${field('近期目标（选填）','c_recentGoal','',{area:true,placeholder:'她眼下正奔忙的具体事务（留空将按性格原型自动生成）'})}${field('长期梦想（选填）','c_longTermDream','',{area:true,placeholder:'她心底真正向往的人生愿景（留空将按性格原型自动生成）'})}${field('已知设定与经历','c_notes','',{area:true,placeholder:'写你们是怎么认识的、平时的相处氛围（如：楼下咖啡馆店主，常去买手冲而熟络，偶尔分享新烤点心）'})}
  <div class="section-head"><h3>私密身体预设（选填，留空由系统自动生成）</h3></div>
  <div class="field"><label for="f_c_virgin">处子状态</label><select id="f_c_virgin"><option value="">未指定（随人物设定生成）</option><option value="true">仍是处子</option><option value="false">非处女（已有过往）</option></select></div>
  ${field('胸部详情与乳晕','c_chestDetail','',{area:true,placeholder:'如：D罩杯饱满水滴型，淡樱粉色乳晕，轻触即敏锐挺立（留空自动生成）'})}${field('阴部户型与色泽','c_vaginaLook','',{area:true,placeholder:'如：一线天玉缝，外唇丰润紧拢，色泽白皙浅粉（留空自动生成）'})}${field('阴毛类型','c_pubicHair','',{placeholder:'如：天生白虎 / 修剪整齐的浅色倒三角（留空自动生成）'})}${field('体香特征','c_bodyScent','',{placeholder:'如：清冽雪松尾调与雨后白茶冷香（留空自动生成）'})}${field('敏感带详情','c_traits','',{area:true,placeholder:'如：后颈与耳垂极度敏锐，被温热呼吸贴近低语时会瞬间战栗腿软（留空自动生成）'})}
  <input type="hidden" id="f_c_attitude"><input type="hidden" id="f_c_fetishes">
</div>
<label class="checkline"><input id="c_present" type="checkbox">她此刻与你在同一场景</label>
${rowButtons(contactId?'保存修改':'添加','save-contact')}`);if(contactId){const c=draft.contacts.find(x=>x.id===contactId);if(c){fillContactFields(c);$('c_present').checked=!!c.present;const brief=$('f_c_brief');if(brief)brief.value=c.briefDescription||'';const ph=c.physiology||{};for(const k of ['chestDetail','vaginaLook','pubicHair','bodyScent','traits']){const el=$('f_c_'+k);if(el)el.value=ph[k]||'';}if($('f_c_virgin'))$('f_c_virgin').value=ph.virgin===true?'true':ph.virgin===false?'false':'';
      pendingHiddenScar=c.hiddenScar||'';if($('f_c_attitude'))$('f_c_attitude').value=c.intimacy?.attitude||'';if($('f_c_fetishes'))$('f_c_fetishes').value=c.intimacy?.fetishes||'';}}else if(presetId)fillContactPreset(presetId);}
const CONTACT_AI_TEXT={
  pending:sec=>`正在按你的描述构思人设与细节… (${sec}s)`,
  done:'已补全全部设定与私密细节，可直接点「添加」，也可以点「自定义全部设定」微调。',
  offline:'终端后台还没连上，可以先点开「自定义全部设定」手动填写。',
  failed:'这次补全没成功，请点按钮重试，或点开「自定义全部设定」自己填。',
  preset:'已填入这位预设熟人的完整资料，可直接添加，或点开「自定义全部设定」微调。'
};
function applyExpandedContact(v){if(!v)return;pendingHiddenScar=typeof v.hiddenScar==='string'?v.hiddenScar:'';if($('contactPreset'))$('contactPreset').value='';const map={c_name:v.name,c_age:v.age,c_job:v.occupation,c_relation:v.relationshipLabel,c_aff:v.affection,c_corruption:v.corruption,c_beauty:v.beautyScore,c_cupSize:v.cupSize,c_addressing:v.addressing,c_personalityTags:(v.personalityTags||[]).join('、'),c_appearance:v.appearance,c_body:v.body,c_heightCm:v.heightCm,c_weightKg:v.weightKg,c_bustCm:v.bustCm,c_waistCm:v.waistCm,c_hipCm:v.hipCm,c_shoeSizeEu:v.shoeSizeEu,c_recentGoal:v.recentGoal,c_longTermDream:v.longTermDream,c_notes:v.notes,c_chestDetail:v.chestDetail,c_vaginaLook:v.vaginaLook,c_pubicHair:v.pubicHair,c_bodyScent:v.bodyScent,c_traits:v.traits,c_attitude:v.attitude,c_fetishes:v.fetishes};for(const [key,value] of Object.entries(map)){const el=$('f_'+key);if(el)el.value=value??'';}if($('f_c_virgin'))$('f_c_virgin').value=v.virgin===true?'true':v.virgin===false?'false':'';}
async function fillContactByAi(button){const status=$('contactAiStatus'),say=text=>{if(status)status.textContent=text;};const brief=($('f_c_brief')?.value||'').trim();if(brief.length<2)throw Error('CONTACT_BRIEF_REQUIRED');if(!api||!api.expandContact){say(CONTACT_AI_TEXT.offline);return;}const myToken=contactToken;button.disabled=true;let seconds=0;say(CONTACT_AI_TEXT.pending(seconds));const timer=setInterval(()=>say(CONTACT_AI_TEXT.pending(++seconds)),1000);try{const filled=await api.expandContact(brief);if(myToken!==contactToken||!$('f_c_brief'))return;applyExpandedContact(filled);say(CONTACT_AI_TEXT.done);const box=$('contactCustomFields');if(box)box.hidden=false;const toggle=document.querySelector('[data-act="toggle-contact-custom"]');if(toggle){toggle.setAttribute('aria-expanded','true');toggle.textContent='收起自定义设定 ▴';}}catch(error){console.warn('[神豪终端界面]',error.message);if(myToken===contactToken){const code=/^[A-Z_]+$/.test(String(error.message))?'（'+error.message+'）':'';say(CONTACT_AI_TEXT.failed+code);}}finally{clearInterval(timer);button.disabled=false;}}
function fillContactFields(p){for(const [key,value] of Object.entries(contactPresetValues(p))){const input=$('f_'+key);if(input)input.value=value??'';}}
function fillContactPreset(presetId){const p=contactPresets.find(p=>p.presetId===presetId);if(!p)return;contactToken+=1;api?.cancelExpandContact?.();pendingHiddenScar='';if($('f_c_attitude'))$('f_c_attitude').value='';if($('f_c_fetishes'))$('f_c_fetishes').value='';fillContactFields(p);$('c_present').checked=false;$('contactPreset').value=presetId;const st=$('contactAiStatus');if(st)st.textContent=CONTACT_AI_TEXT.preset;}
const val=k=>$('f_'+k).value;
const woman=id=>view.state.characters[id];
const visible=()=>Object.values(view.state.characters).filter(c=>c.trackingState==='RECORDED');
const rel=c=>`<span class="tag pink">${esc(c.relationshipLabel)}</span>`;
function mediaKey(pid,slot){return view.chatKey+':'+pid+':'+slot;}
// rc.31 随机头像：清单内联保底（测试期带 data URL），远程可用时覆盖；选中后写进 avatarRef 固定。
let avatarManifest=null,avatarBaseUrl='';
function randomAvatarUrl(pid){
  if(!view?.prefs||view.prefs.randomAvatar===false||!avatarManifest)return '';
  const c=view.state?.characters?.[pid];
  if(!c||c.beautyScore===null||c.beautyScore===undefined)return '';
  let id=c.avatarRef;
  if(!id){
    const assign=assignAll(view.state.characters,{tiers:avatarManifest.tiers,items:avatarManifest.items,chatSeed:view.state.meta?.initKey||''});
    id=assign[pid]||'';
  }
  if(!id)return '';
  return avatarUrl(findItem(avatarManifest.items,id),avatarManifest,avatarBaseUrl);
}
function image(pid,slot,alt){
  const k=mediaKey(pid,slot),url=imageCache[k];
  if(url)return `<img data-media="${esc(k)}" src="${esc(url)}" alt="${esc(alt)}" loading="lazy" referrerpolicy="no-referrer">`;
  if(slot==='avatar'){const rand=randomAvatarUrl(pid);if(rand)return `<img data-rand-avatar="${esc(pid)}" src="${esc(rand)}" alt="${esc(alt)}" loading="lazy" referrerpolicy="no-referrer">`;}
  return '';
}
function avatar(c){return `<div class="avatar">${image(c.id,'avatar',c.name)||esc(c.name.slice(0,1))}</div>`;}
// rc.39 追加：TOY·LINK 呼出状态（扩展没有 isOpen 时用它兜底），切聊天时复位。
const screens=createScreens({data:()=>({view,expanded,section,privateSection,assetTab,mineExpanded,consumptionPage,calendarMonth,selectedDate,sceneSectionByChar:sceneSection,binderFilter,expandedStacks,workshopUi,rosterTab,collapsedCats,dismissedPromos}),esc,yuan,image,avatar});
const sceneScreen=()=>screens.scene(),womenScreen=()=>screens.roster(),relationScreen=()=>screens.relationDetail(view.state.relations[relDetail]),detailScreen=c=>screens.detail(c),mineScreen=()=>screens.mine(),wealthScreen=()=>screens.wealth(),wheelScreen=()=>screens.wheelHub(),settingsScreen=()=>screens.settings(),hiddenScreen=()=>screens.hidden();
// rc.46：跨页「本轮待生效」横条 —— 玩家在任何页都能一眼看到本轮挂了什么引导词，点一下就撤销。
function pendingOpsBar(){
  const s=view?.state;
  if(!s)return '';
  const items=Object.values(s.inventory||{}).filter(i=>i.pendingUndo===true);
  const abilityIds=Object.keys(s.wheel?.pendingAbilityUses||{});
  if(!items.length&&!abilityIds.length)return '';
  const c=WHEEL_COPY.pendingBar;
  const chips=[];
  for(const it of items){
    chips.push(`<span class="pob-chip">${esc(itemDisplayName(it))}<button type="button" class="pob-undo" data-pending-undo-item="${esc(it.itemId)}">${esc(c.btnUndo)}</button></span>`);
  }
  for(const aid of abilityIds){
    const def=ABILITY_BY_ID[aid];
    chips.push(`<span class="pob-chip">${esc(def?.name||aid)}<button type="button" class="pob-undo" data-pending-undo-ability="${esc(aid)}">${esc(c.btnUndo)}</button></span>`);
  }
  return `<div class="pending-ops-bar" role="status"><span class="pob-label">${esc(c.label)}</span>${chips.join(`<span class="pob-sep" aria-hidden="true">${esc(c.sep)}</span>`)}</div>`;
}
function phone(){
  if(!view?.state){$('app').innerHTML='';api.geometry?.({width:58,height:92});return;}
  if(detail&&!view.state.characters[detail]){detail=null;section=null;}
  if(folded){
    if(view.prefs.displayDock==='bottom'){const s=view.state;
      // rc.37：折叠条 = 52px 条 + 2×2 边框 = 56px，正好等于 iframe 视口，不再挤出一条滚动条。
      document.body.classList.remove('is-bottom-dock');
      document.body.classList.add('is-folded-bar');
      $('app').innerHTML=`<button class="folded folded-bar show" id="folded" aria-label="打开神豪终端"><span class="folded-bar-left"><b>✦ 神豪终端</b><small>${esc(s.world.date)} ${esc(s.world.time)} · ${esc(s.scene.location)}</small></span><span class="folded-bar-right"><b>${yuan(s.user.cashCents)}</b><small>点击展开 ⌄</small>${pendingNotices().length?'<span class="dot" style="display:block"></span>':''}</span></button>`;
      api.geometry?.({width:365,height:56});
      return;
    }
    document.body.classList.remove('is-bottom-dock');
    document.body.classList.add('is-folded-bar');
    $('app').innerHTML=`<button class="folded show" id="folded" aria-label="打开神豪终端"><span class="cam"></span><b>✦</b><small>神豪终端</small>${pendingNotices().length?'<span class="dot" style="display:block"></span>':''}</button>`;api.geometry?.({width:58,height:92});bindDrag($('folded'),true);return;
  }
  document.body.classList.remove('is-folded-bar');
  const old=$('phoneScreen')?.scrollTop || 0;
  const isBottom=view.prefs.displayDock==='bottom';
  document.body.classList.toggle('is-bottom-dock',isBottom);
  // rc.59：名册页顶栏用「名册」，因果详情用「因果档案」（与原型一致）。
  const title=workshopOpen?(workshopOpen==='toylink-lite'?WHEEL_COPY.workshop.toylinkLite.title:WHEEL_COPY.workshop.choker.title):calendarOpen?'日历':binderOpen?WHEEL_COPY.wheels.hub.binderTitle:hidden?'已隐藏人物':settings?'终端设置':relDetail&&view.state.relations?.[relDetail]?WHEEL_COPY.roster.relDetailTitle:detail?'人物档案':({scene:WHEEL_COPY.nav.scene,women:WHEEL_COPY.roster.navRoster,mine:WHEEL_COPY.nav.mine,wealth:WHEEL_COPY.nav.wealth,wheel:WHEEL_COPY.nav.wheel}[tab]);
  const body=workshopOpen?screens.workshop(workshopOpen):calendarOpen?screens.calendar():binderOpen?screens.binder():hidden?hiddenScreen():settings?settingsScreen():relDetail&&view.state.relations?.[relDetail]?relationScreen():detail&&woman(detail)?detailScreen(woman(detail)):tab==='scene'?sceneScreen():tab==='women'?womenScreen():tab==='wealth'?wealthScreen():tab==='wheel'?wheelScreen():mineScreen();
  // rc.59 §7.1：底栏第 2 个 Tab 显示「名册」（文案取自方案第 8 节），页内再分段切换「她们 / 因果」。
  const tabs=[['scene','⌂',WHEEL_COPY.nav.scene],['women','♡',WHEEL_COPY.roster.navRoster],['mine','▣',WHEEL_COPY.nav.mine],['wealth','◈',WHEEL_COPY.nav.wealth],['wheel','✦',WHEEL_COPY.nav.wheel]];
  const wideNav=isBottom?`<div class="wide-nav" role="group" aria-label="终端导航">${tabs.map(([id,icon,name])=>`<button class="wide-tab ${tab===id?'active':''}" data-tab="${id}" aria-current="${tab===id?'page':'false'}"><span class="i" aria-hidden="true">${icon}</span>${name}</button>`).join('')}</div>`:'';
  $('app').innerHTML=`<div class="phone${isBottom?' is-bottom-dock':''}" id="phone"><header class="phone-hd" id="phoneHandle"><div><b>${title}</b></div>${wideNav}${workshopOpen==='choker'?'':`<div class="hdbtns"><button class="roundbtn" data-act="settings" id="gear" aria-label="打开设置">⚙</button><button class="roundbtn" data-act="fold" id="fold" aria-label="${isBottom?'收起终端':'折叠手机'}">${isBottom?'−':'×'}</button></div>`}</header><main class="phone-screen" id="phoneScreen">${view.error?`<div class="error-note" role="status">${esc(view.error)}</div>`:''}${view.storageWarn&&!view.error?`<div class="cache-warn" role="status"><span>${esc(CACHE_COPY.warnBar)}</span><button type="button" class="cj-act" data-clear-cache>${esc(CACHE_COPY.warnBtn)}</button></div>`:''}${view.busy?'<p class="notice" role="status">正在记录这段故事……</p>':''}${pendingOpsBar()}${body}</main><nav class="bottom" aria-label="终端导航" ${settings||detail||relDetail||hidden||calendarOpen||binderOpen||workshopOpen?'style="display:none"':''}>${tabs.map(([id,icon,name])=>`<button class="tab ${tab===id?'active':''}" data-tab="${id}" aria-current="${tab===id?'page':'false'}"><span class="i" aria-hidden="true">${icon}</span>${name}</button>`).join('')}</nav></div>`;
  if(isBottom)syncBottomHeight();else{const standard=view.prefs.phoneSize==='standard';api.geometry?.({width:365,height:730,scale:standard?1:.82});}
  $('phoneScreen').scrollTop=old;if(!isBottom)bindDrag($('phoneHandle'),false);wireImages();loadMedia();playPending();
}
// rc.28：底部宽屏模式不再套 680px 固定高，而是按内容自然伸缩。
function syncBottomHeight(){
  if(setup||folded||view?.prefs?.displayDock!=='bottom'||!$('phone'))return;
  const modalH=$('modalOverlay')?.style.display==='flex'?460:0;
  const h=Math.max(260,modalH,$('phone').scrollHeight+4);
  api?.geometry?.({width:365,height:h,wide:true});
}
function bindDrag(handle,mini){let controller=null;if(!handle||!api?.dragStart)return;handle.addEventListener('pointerdown',e=>{if(controller||e.button!==0||e.target.closest('button')&&e.target.closest('button')!==handle)return;e.preventDefault();dragged=true;handle.setPointerCapture(e.pointerId);controller=api.dragStart({x:e.clientX,y:e.clientY,mini},result=>{dragged=result.moved;if(mini&&!result.moved){folded=false;phone();}clearTimeout(dragCancel);dragCancel=setTimeout(()=>dragged=false,250);});});handle?.addEventListener('pointermove',e=>controller?.move({x:e.clientX,y:e.clientY}));handle?.addEventListener('pointerup',()=>{const active=controller;controller=null;active?.end();});handle?.addEventListener('pointercancel',()=>{controller?.cancel();controller=null;});}
function pendingNotices(){return Object.values(view?.state?.notifications||{}).filter(n=>!seen.has(n.notificationId)&&view.state.rewardEvents[n.relatedEventId]&&woman(view.state.rewardEvents[n.relatedEventId].characterId)?.trackingState==='RECORDED');}
function playPending(){if(folded||$('fx').classList.contains('show'))return;const n=pendingNotices()[0];if(!n)return;const e=view.state.rewardEvents[n.relatedEventId];seen.add(n.notificationId);api.preferences({seen:[...seen]});showFx(e.title||e.label||e.score+'分',e.score+'分','+ '+yuan(e.cashbackCents),'已计入'+woman(e.characterId).name+'专属奖池 · 当前 '+yuan(poolParts(view.state,e.characterId).total));}
function showFx(title,score,money,note){$('fx').innerHTML=`<div class="fx-inner"><div class="crown">✦ ✧ ✦</div><div class="over">属于你们的瞬间</div><h2>${esc(title)}</h2><div class="score">${esc(score)}</div><div class="money">${esc(money)}</div><p>${esc(note)}</p><button data-act="close-fx">继续</button></div>`;$('fx').classList.add('show');$('fx').focus();clearTimeout(fxTimer);fxTimer=setTimeout(closeFx,3000);}
function closeFx(){$('fx').classList.remove('show');clearTimeout(fxTimer);setTimeout(playPending,100);}
async function operationProfileLock(personRef,locked){view=await api.action({operationId:uid(),type:'PLAYER_LOCK_PROFILE',personRef,locked,expectedRevision:view.state.meta.revision},view.lineage);phone();}
async function operation(type,personRef,tempId){const op=pendingOperation?.type===type&&pendingOperation?.personRef===personRef?pendingOperation:{operationId:uid(),type,personRef,tempId,expectedRevision:view.state.meta.revision};pendingOperation=op;const next=await api.action(op,view.lineage);pendingOperation=null;view=next;return next;}
async function db(){return new Promise((resolve,reject)=>{const req=indexedDB.open('cj-shenghao-media-v2',1);req.onupgradeneeded=()=>req.result.createObjectStore('images');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
async function mediaStore(k,value){const connection=await db();return new Promise((resolve,reject)=>{const tx=connection.transaction('images',value===undefined?'readonly':'readwrite'),store=tx.objectStore('images');let request;if(value===undefined)request=store.get(k);else if(value===null)request=store.delete(k);else request=store.put(value,k);tx.oncomplete=()=>{connection.close();resolve(request.result);};tx.onerror=()=>{connection.close();reject(tx.error);};});}
async function loadMedia(){const chat=view.chatKey,people=['USER',...Object.keys(view.state.characters)];let changed=false;for(const p of people)for(const slot of ['avatar','portrait']){const k=mediaKey(p,slot);if(Object.hasOwn(imageCache,k))continue;try{imageCache[k]=(await mediaStore(k))||'';if(imageCache[k])changed=true;}catch{imageCache[k]='';}}if(changed&&chat===view.chatKey)phone();}
function wireImages(){document.querySelectorAll('img[data-media],img[data-rand-avatar]').forEach(img=>img.addEventListener('error',()=>{img.replaceWith(document.createTextNode(img.closest('.avatar,.user-avatar-btn')?(img.alt||'人').slice(0,1):'暂无立绘'));}));}
function imageEditor(pid,slot){currentMedia=pid+':'+slot;const url=imageCache[mediaKey(pid,slot)]||'';showModal(`<h3>${pid==='USER'?'我的头像':slot==='avatar'?'人物头像':'人物立绘'}</h3>${pid!=='USER'?`<div class="image-slot-switch"><button class="mini-btn" data-edit-image="${esc(pid)}:avatar">人物头像</button><button class="mini-btn" data-edit-image="${esc(pid)}:portrait">人物立绘</button></div>`:''}<div class="image-editor-preview">${url?`<img src="${esc(url)}" alt="当前图片">`:'姓名头像与主题立绘占位'}</div><div class="field"><label for="mediaFile">本地上传</label><input id="mediaFile" type="file" accept="image/png,image/jpeg,image/webp"></div>${field('HTTPS 图片链接','image_url',url.startsWith('https:')?url:'')}<p class="notice">图片保存在当前浏览器，不随聊天跨设备同步。支持PNG、JPEG、WebP，原图不超过8MB。</p><div class="row"><button class="btn secondary" data-act="cancel">关闭</button><button class="btn secondary" data-act="clear-image">移除</button><button class="btn" data-act="save-url">保存链接</button></div>`);$('mediaFile').onchange=async()=>{try{const file=$('mediaFile').files[0];if(!file)return;if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>8*1024*1024)throw Error('BAD_IMAGE');const bitmap=await createImageBitmap(file);if(bitmap.width*bitmap.height>40000000){bitmap.close();throw Error('BAD_IMAGE');}const scale=Math.min(1,(slot==='avatar'?480:1400)/Math.max(bitmap.width,bitmap.height));const canvas=document.createElement('canvas');canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();const value=canvas.toDataURL('image/webp',0.85);await saveImage(value);closeModal();phone();notify('图片已保存');}catch{notify('图片暂时无法保存，请换一张较小的图片。');}};}
async function saveImage(value){const [pid,slot]=currentMedia.split(':'),k=mediaKey(pid,slot);await mediaStore(k,value);imageCache[k]=value||'';}
function binderCardTitle(it) {
  return resolveCardTitle(it) || it.rarity;
}
// rc.40：卡面右下角 ⚙ 打开的操作弹窗（押注 / 兑换 / 锁定 / 删除）
function cardActionModal(itemId) {
  const it = view?.state?.inventory?.[itemId];
  if (!it || it.category !== 'WISH_CARD') return;
  const locked = !!it.locked;
  const serial = `${WHEEL_COPY.packs.ui.serialPrefix}${String(it.serialNo || 0).padStart(4, '0')}`;
  showModal(`<h3>${esc(binderCardTitle(it))}</h3>
    <div class="card-menu-meta">
      <span>${esc(serial)}</span>
      <b>✦ ${esc(String(it.currentPoints ?? 0))}</b>
      ${locked ? `<span class="tag gold">🔒 ${esc(WHEEL_COPY.packs.ui.lockedBadge)}</span>` : ''}
    </div>
    <div class="card-menu-actions">
      <button type="button" class="cj-act primary" data-card-action="bet" data-card-id="${esc(it.itemId)}" ${locked || view.busy ? 'disabled' : ''}>${esc(WHEEL_COPY.bag.binder.btnBet)}</button>
      <button type="button" class="cj-act" data-card-action="redeem" data-card-id="${esc(it.itemId)}" ${locked || view.busy ? 'disabled' : ''}>${esc(WHEEL_COPY.bag.binder.btnRedeem)}</button>
      <button type="button" class="cj-act" data-card-action="lock" data-card-id="${esc(it.itemId)}" data-locked="${locked ? '1' : ''}" ${view.busy ? 'disabled' : ''}>${esc(locked ? WHEEL_COPY.bag.binder.btnUnlock : WHEEL_COPY.bag.binder.btnLock)}</button>
      <button type="button" class="cj-act danger" data-card-action="delete" data-card-id="${esc(it.itemId)}" ${locked || view.busy ? 'disabled' : ''}>${esc(WHEEL_COPY.bag.binder.btnDelete)}</button>
    </div>
    <div class="row"><button type="button" class="cj-act wfull" data-act="open-binder">${esc(WHEEL_COPY.bag.binder.btnBackBinder)}</button></div>`);
}
function cardDeleteConfirmModal(itemId) {
  const it = view?.state?.inventory?.[itemId];
  if (!it) return;
  showModal(`<h3>${esc(WHEEL_COPY.bag.binder.deleteTitle)}</h3>
    <p>${esc(fill(WHEEL_COPY.bag.binder.deleteConfirmText, { name: binderCardTitle(it), points: it.currentPoints ?? 0 }))}</p>
    <div class="row">
      <button type="button" class="btn secondary" data-card-menu="${esc(itemId)}">${esc(WHEEL_COPY.bag.common.btnCancel)}</button>
      <button type="button" class="btn danger" data-confirm-delete-card="${esc(itemId)}">${esc(WHEEL_COPY.bag.common.btnDeleteConfirm)}</button>
    </div>`);
}
// rc.42：兑换同样不可撤回，误点就少一张卡 —— 先弹一次确认，取消时退回原来的位置。
function cardRedeemConfirmModal(itemId, { fromMenu = true } = {}) {
  const it = view?.state?.inventory?.[itemId];
  if (!it || it.category !== 'WISH_CARD' || it.locked) return;
  const cancelAttr = fromMenu ? `data-card-menu="${esc(itemId)}"` : 'data-act="cancel"';
  showModal(`<h3>${esc(WHEEL_COPY.bag.binder.redeemTitle)}</h3>
    <p>${esc(fill(WHEEL_COPY.bag.binder.redeemConfirmText, { name: binderCardTitle(it), points: it.currentPoints ?? 0 }))}</p>
    <div class="row">
      <button type="button" class="btn secondary" ${cancelAttr}>${esc(WHEEL_COPY.bag.common.btnCancel)}</button>
      <button type="button" class="btn" data-confirm-redeem-card="${esc(itemId)}">${esc(WHEEL_COPY.bag.binder.btnRedeemConfirm)}</button>
    </div>`);
}
// rc.42：手动补录名下资产 —— 只收名称与描述，不给估值入口；估值留给下一轮正文按行情补。
function liveAssetForm() {
  const c = WHEEL_COPY.wealthAsset;
  showModal(`<h3>${esc(c.modalTitle)}</h3>
    <p class="notice">${esc(c.notice)}</p>
    <p class="notice asset-hint">${esc(WHEEL_COPY.errors.CUSTOM_ASSET_NO_CASINO)}</p>
    ${field(c.nameLabel, 'la_name', '', { placeholder: c.namePlaceholder })}
    <div class="field"><label for="f_la_tier">${esc(c.tierLabel)}</label>
      <select id="f_la_tier">
        <option value="ENTRY">${esc(c.tierEntry)}</option>
        <option value="MID" selected>${esc(c.tierMid)}</option>
        <option value="HIGH">${esc(c.tierHigh)}</option>
        <option value="TOP">${esc(c.tierTop)}</option>
      </select>
    </div>
    <p class="notice">${esc(c.tierHint)}</p>
    ${field(c.descLabel, 'la_desc', '', { area: true, placeholder: c.descPlaceholder })}
    <div class="row"><button class="btn secondary" data-act="cancel">${esc(c.btnCancel)}</button><button class="btn" data-submit-live-asset="1">${esc(c.btnSubmit)}</button></div>`);
}
// rc.43：撤销使用与异能发动 —— 文案逐字取自 rc.43 方案 A 节。
function itemDisplayName(it) {
  if (!it) return '';
  if (it.category === 'SURREAL_ITEM') return SURREAL_ITEM_BY_ID[it.refId]?.name || it.refId;
  return WHEEL_POOL_BY_ID[it.refId]?.name || it.refId;
}
function undoItemConfirmModal(itemId) {
  const it = view?.state?.inventory?.[itemId];
  if (!it || !it.pendingUndo) return;
  const c = WHEEL_COPY.bag.common;
  const name = itemDisplayName(it);
  const def = it.category === 'SURREAL_ITEM' ? SURREAL_ITEM_BY_ID[it.refId] : null;
  const body = def && def.consumable === false
    ? fill(c.undoPermanentText, { name })
    : def ? fill(c.undoConsumableText, { name }) : fill(c.undoPrizeText, { name });
  showModal(`<h3>${esc(c.undoTitle)}</h3>
    <p>${esc(body)}</p>
    <div class="row"><button class="btn secondary" data-act="cancel">${esc(c.undoBtnCancel)}</button><button class="btn" data-confirm-undo-use="${esc(itemId)}">${esc(c.undoBtnConfirm)}</button></div>`);
}
function abilityUseForm(abilityId) {
  const def = ABILITY_BY_ID[abilityId];
  if (!def) return;
  if ((view?.state?.wheel?.pendingAbilityUses || {})[abilityId]) { abilityUndoConfirmModal(abilityId); return; }
  const c = WHEEL_COPY.mine;
  const people = (view?.state?.scene?.presentCharacterIds || []).map((pid) => view.state.characters?.[pid]).filter(Boolean);
  const options = people.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('');
  showModal(`<h3>${esc(c.abilityUseTitle)}</h3>
    <p class="notice">${esc(c.abilityUseNotice)}</p>
    <div class="field"><label for="ab_target">${esc(c.abilityUseTargetLabel)}</label><select id="ab_target"><option value="">—</option>${options}</select></div>
    <p class="muted">${esc(def.name)} · ${esc(def.tag)} · ${esc(def.effect)}</p>
    <div class="row"><button class="btn secondary" data-act="cancel">${esc(WHEEL_COPY.bag.common.undoBtnCancel)}</button><button class="btn" data-confirm-use-ability="${esc(abilityId)}">${esc(c.abilityUseConfirm)}</button></div>`);
}
function abilityUndoConfirmModal(abilityId) {
  const def = ABILITY_BY_ID[abilityId];
  if (!def) return;
  const c = WHEEL_COPY.mine;
  showModal(`<h3>${esc(c.abilityUndoTitle)}</h3>
    <p>${esc(fill(c.abilityUndoText, { name: def.name }))}</p>
    <div class="row"><button class="btn secondary" data-act="cancel">${esc(WHEEL_COPY.bag.common.undoBtnCancel)}</button><button class="btn" data-confirm-undo-ability="${esc(abilityId)}">${esc(WHEEL_COPY.bag.common.undoBtnConfirm)}</button></div>`);
}
// rc.46：撤销时的输入框清理改走宿主四态枚举，提示与真实行为一一对应。
// 返回 REMOVED / MODIFIED_REMOVED / ALREADY_SENT_OR_EMPTY / MANUAL_CHECK / INPUT_NOT_FOUND。
async function removeDraftBlock(it, draftTag) {
  try {
    if (typeof api.removeChatInputDraft !== 'function') return 'INPUT_NOT_FOUND';
    const exact = it?.usedDraftText || '';
    const prefixTag = draftTag || `【${it?.category === 'WHEEL_PRIZE' ? '使用玩法券' : '使用奇物'}：${itemDisplayName(it)}】`;
    return await api.removeChatInputDraft({ exactText: exact, prefixTag });
  } catch (err) {
    console.warn('[神豪终端] 清理输入框失败', err);
    return 'INPUT_NOT_FOUND';
  }
}
// 四态 → 逐字 toast（文案取自 rc.46 方案 §5.2，不得自行改写）
function undoResultToast(code, name) {
  const c = WHEEL_COPY.bag.common;
  if (code === 'REMOVED') return fill(c.undoOkRemovedToast, { name });
  if (code === 'MODIFIED_REMOVED') return fill(c.undoOkModifiedToast, { name });
  if (code === 'MANUAL_CHECK') return fill(c.undoOkManualCheckToast, { name });
  if (code === 'INPUT_NOT_FOUND') return fill(c.undoOkNoInputToast, { name });
  return fill(c.undoOkAlreadyEmptyToast, { name });
}
function buildAbilityDraft(abilityId, targetName) {
  const def = ABILITY_BY_ID[abilityId];
  if (!def) return '';
  const who = targetName ? `（作用对象：${targetName}）` : '';
  return fill(WHEEL_COPY.mine.abilityInputDraft, { name: def.name, who, effect: def.effect });
}
function assetDeleteConfirmModal(assetId) {
  const a = view?.state?.finance?.assets?.[assetId];
  if (!a) return;
  const c = WHEEL_COPY.wealthAsset;
  const body = a.valuationPending ? fill(c.deletePendingText, { name: a.name }) : fill(c.deleteConfirmText, { name: a.name, value: yuan(a.bookValueCents) });
  showModal(`<h3>${esc(c.deleteTitle)}</h3>
    <p>${esc(body)}</p>
    <div class="row"><button class="btn secondary" data-act="cancel">${esc(c.btnCancel)}</button><button class="btn danger" data-confirm-delete-asset="${esc(assetId)}">${esc(c.btnDeleteConfirm)}</button></div>`);
}
// rc.41：浏览器存储满了给玩家一个能自己动手的出口（只清本卡旧分支，不碰当前进度）。
function cacheClearModal(){
  const info=api?.storageInfo?.()||{chars:0,keys:0,oldBranches:0};
  const kb=Math.max(1,Math.round((info.chars||0)/1024));
  if(!info.oldBranches){showModal(`<h3>${esc(CACHE_COPY.modalTitle)}</h3><p>${esc(CACHE_COPY.modalEmpty)}</p><div class="row"><button class="btn" data-act="cancel">${esc(CACHE_COPY.btnCancel)}</button></div>`);return;}
  showModal(`<h3>${esc(CACHE_COPY.modalTitle)}</h3><p>${esc(fill(CACHE_COPY.modalBody,{kb,oldCount:info.oldBranches}))}</p><div class="row"><button class="btn secondary" data-act="cancel">${esc(CACHE_COPY.btnCancel)}</button><button class="btn" data-confirm-clear-cache>${esc(CACHE_COPY.btnConfirm)}</button></div>`);
}
// ── rc.59 名册：双档案分类与「因果」档案的前端流程 ─────────────────────────
const RCAT=WHEEL_COPY.rosterCategory, RROSTER=WHEEL_COPY.roster, REDIT=WHEEL_COPY.relationEdit;
const scopeName=scope=>scope==='relations'?RROSTER.segRelations:RROSTER.segWomen;
const catErrText=code=>({CATEGORY_NAME_EMPTY:RCAT.errEmpty,CATEGORY_NAME_TOO_LONG:RCAT.errTooLong,CATEGORY_NAME_RESERVED:RCAT.errReserved,CATEGORY_NAME_DUPLICATE:RCAT.errDuplicate,CATEGORY_LIMIT_REACHED:RCAT.errLimit})[code]||'';
async function exclusive(op){const next=await api.action({operationId:uid(),expectedRevision:view.state.meta.revision,...op},view.lineage);view=next;return next;}
function catsOf(scope){return [...(view.state.rosterCategories?.[scope]||[])].sort((a,b)=>(a.order??0)-(b.order??0));}
function peopleOf(scope){return scope==='women'?Object.values(view.state.characters).filter(c=>c.trackingState==='RECORDED'):Object.values(view.state.relations||{}).filter(r=>r.trackingState==='RECORDED');}
function showCatErr(code){const el=$('catErr');if(!el)return;const msg=catErrText(code)||'';el.hidden=!msg;el.textContent=msg;}
function categoryCreateModal(scope){
  const count=catsOf(scope).length;
  showModal(`<h3>${esc(fill(RCAT.createModalTitle,{scopeName:scopeName(scope)}))}</h3><div class="field"><label for="catName">${esc(RCAT.createInputLabel)}</label><input id="catName" maxlength="12" placeholder="${esc(RCAT.createInputPh)}" autocomplete="off"></div><div class="roster-presets">${RCAT.createPresets.map(p=>`<button type="button" class="chip" data-cat-preset="${esc(p)}">${esc(p)}</button>`).join('')}</div><p class="muted" style="margin-top:8px">${esc(fill(RCAT.createCountHint,{count}))}</p><div class="roster-err" id="catErr" hidden></div><div class="row"><button class="btn secondary" data-act="cancel">取消</button><button class="btn" data-act="cat-create-confirm">${esc(RCAT.btnCreateConfirm)}</button></div>`);
  setTimeout(()=>$('catName')?.focus(),30);
}
function categoryRenameModal(scope,id){const cat=catsOf(scope).find(c=>c.id===id);if(!cat)return;
  showModal(`<h3>${esc(RCAT.renameModalTitle)}</h3><div class="field"><label for="catName">${esc(RCAT.createInputLabel)}</label><input id="catName" maxlength="12" value="${esc(cat.name)}" autocomplete="off"></div><div class="roster-err" id="catErr" hidden></div><div class="row"><button class="btn secondary" data-act="cancel">取消</button><button class="btn" data-act="cat-rename-confirm" data-cat-id="${esc(id)}">${esc(RCAT.btnRenameConfirm)}</button></div>`);
}
function categoryDeleteConfirm(scope,id){const cat=catsOf(scope).find(c=>c.id===id);if(!cat)return;
  showModal(`<h3>${esc(fill(RCAT.deleteConfirmTitle,{name:cat.name}))}</h3><p>${esc(fill(RCAT.deleteConfirmBody,{count:(cat.memberIds||[]).length}))}</p><div class="roster-err" id="catErr" hidden></div><div class="row"><button class="btn secondary" data-act="cancel">取消</button><button class="btn danger" data-act="cat-delete-confirm" data-cat-id="${esc(id)}">${esc(RCAT.deleteConfirmBtn)}</button></div>`);
}
function categoryManageModal(scope){const cats=catsOf(scope),people=peopleOf(scope);
  const rows=cats.map((c,i)=>`<div class="roster-manage-row"><div class="roster-manage-info"><b>${esc(c.name)}</b><small>${(c.memberIds||[]).filter(id=>people.some(p=>p.id===id)).length} 位</small></div><div class="roster-manage-acts"><button class="roster-group-btn" data-cat-move="${esc(c.id)}" data-cat-dir="up" ${i===0?'disabled':''} aria-label="${esc(RCAT.actMoveUp)}">↑</button><button class="roster-group-btn" data-cat-move="${esc(c.id)}" data-cat-dir="down" ${i===cats.length-1?'disabled':''} aria-label="${esc(RCAT.actMoveDown)}">↓</button><button class="roster-group-btn" data-cat-rename="${esc(c.id)}">${esc(RCAT.actRename)}</button><button class="roster-group-btn" data-cat-delete="${esc(c.id)}">${esc(RCAT.actDelete)}</button></div></div>`).join('');
  showModal(`<h3>${esc(fill(RCAT.manageModalTitle,{scopeName:scopeName(scope)}))}</h3>${cats.length?`<div class="roster-manage-list">${rows}</div>`:`<p class="muted">${esc(RCAT.manageEmpty)}</p>`}<div class="roster-err" id="catErr" hidden></div><div class="row"><button class="btn secondary" data-act="cancel">关闭</button><button class="btn" data-act="cat-new-inline">${esc(RCAT.btnNewCategory)}</button></div>`);
}
function categoryMenuModal(scope,id){const cat=catsOf(scope).find(c=>c.id===id);if(!cat)return;
  showModal(`<h3>${esc(cat.name)}</h3><div class="roster-menu-list"><button class="roster-menu-item" data-cat-members="${esc(id)}">${esc(RCAT.actMembers)}</button><button class="roster-menu-item" data-cat-rename="${esc(id)}">${esc(RCAT.actRename)}</button><button class="roster-menu-item" data-cat-move="${esc(id)}" data-cat-dir="up">${esc(RCAT.actMoveUp)}</button><button class="roster-menu-item" data-cat-move="${esc(id)}" data-cat-dir="down">${esc(RCAT.actMoveDown)}</button><button class="roster-menu-item danger" data-cat-delete="${esc(id)}">${esc(RCAT.actDelete)}</button></div><div class="row"><button class="btn secondary" data-act="cancel">取消</button></div>`);
}
function categoryMembersModal(scope,id){const cat=catsOf(scope).find(c=>c.id===id);if(!cat)return;
  const people=peopleOf(scope),cats=catsOf(scope),member=new Set(cat.memberIds||[]);
  const rows=people.map(p=>{const other=cats.find(c=>c.id!==id&&(c.memberIds||[]).includes(p.id));
    return `<label class="roster-member-row"><input type="checkbox" data-pid="${esc(p.id)}" ${member.has(p.id)?'checked':''}><span class="roster-member-main"><b>${esc(p.name)}</b><small>${esc(p.occupation||p.relationshipLabel||'')}</small></span>${other?`<span class="roster-member-cur">${esc(fill(RCAT.membersCurrentTag,{catName:other.name}))}</span>`:''}</label>`;}).join('');
  showModal(`<h3>${esc(fill(RCAT.membersModalTitle,{name:cat.name}))}</h3><p class="muted">${esc(fill(RCAT.membersModalSub,{name:cat.name}))}</p>${people.length?`<div class="roster-member-list" id="catMembers">${rows}</div>`:`<p class="muted">${esc(RCAT.membersModalEmpty)}</p>`}<div class="roster-err" id="catErr" hidden></div><div class="row"><button class="btn secondary" data-act="cancel">取消</button><button class="btn" data-act="cat-members-confirm" data-cat-id="${esc(id)}">${esc(RCAT.btnSaveMembers)}</button></div>`);
}
function categoryAssignModal(personRef){const scope=relDetail===personRef?'relations':'women';
  const cat=catsOf(scope).find(c=>c.memberIds?.includes(personRef));
  const opts=[`<button class="roster-menu-item" data-cat-assign-pick="" data-pid="${esc(personRef)}">${esc(RCAT.assignUncategorized)}</button>`,...catsOf(scope).map(c=>`<button class="roster-menu-item" data-cat-assign-pick="${esc(c.id)}" data-pid="${esc(personRef)}">${esc(c.name)}${cat?.id===c.id?' ✓':''}</button>`)].join('');
  const p=peopleOf(scope).find(x=>x.id===personRef);
  showModal(`<h3>${esc(fill(RCAT.assignModalTitle,{name:p?.name||''}))}</h3><div class="roster-menu-list">${opts}</div><div class="row"><button class="btn secondary" data-act="cancel">取消</button><button class="btn" data-act="cat-new-inline">${esc(RCAT.assignCreateAndMove)}</button></div>`);
}
function relationForm(id){const r=view.state.relations?.[id];if(!r)return;
  showModal(`<h3>${esc(fill(REDIT.relEditModalTitle,{name:r.name}))}</h3><p class="muted">${esc(REDIT.relEditModalNotice)}</p><div class="form-row">${field(REDIT.relEditLblAge,'rel_age',r.age,{type:'number',min:0,max:120})}${field(REDIT.relEditLblBirthday,'rel_birthday',r.birthday||'',{placeholder:REDIT.relEditPhBirthday})}</div>${field('与你的关系','rel_label',r.relationshipLabel||'')}${field('你对TA的称呼','rel_addressing',r.addressing||'')}${field('身份/职业','rel_occupation',r.occupation||'')}${field('外貌','rel_appearance',r.appearance||'',{area:true})}${field('体型','rel_body',r.body||'',{area:true})}${field('近期目标','rel_goal',r.recentGoal||'',{area:true})}${field('关系纪要','rel_notes',r.relationshipNotes||'',{area:true})}<div class="roster-err" id="catErr" hidden></div><div class="row"><button class="btn secondary" data-act="cancel">取消</button><button class="btn" data-act="rel-edit-confirm" data-rel-id="${esc(id)}">保存</button></div>`);
}
async function actions(e){const b=e.target.closest('button,[data-preview-image]');if(!b)return;try{
  if(b.id==='folded'){if(dragged)return;folded=false;if(view.prefs.displayDock==='bottom')api.preferences({dockExpanded:true});phone();return;}
  const d=b.dataset,a=d.act;
  // rc.46：折叠栏标题里的「＋ 登记」不能让 <summary> 顺带把详情折起来。
  if(d.registerAsset){e.preventDefault();e.stopPropagation();}
  // rc.43：一次性提交类按钮统一防连点 —— 连点会重复扣星愿积分或重复消耗道具。
  if(b.dataset.oncePending==='1')return;
  if(d.shopBuy||d.savePrize||d.confirmUsePrize||d.confirmUseItem||d.confirmDeleteItem||d.confirmDeleteCard||d.submitLiveAsset||d.confirmRedeemCard||d.confirmDeleteAsset){
    b.dataset.oncePending='1';b.disabled=true;
    setTimeout(()=>{delete b.dataset.oncePending;b.disabled=false;},1200);
  }
  // rc.56b（方案 B）：玩家手动改称呼 + 调试观察开关
  if(d.setAddressing){addressingForm(d.setAddressing);return;}
  if(d.setDebugOverlay){api.preferences({debugOverlay:d.setDebugOverlay==='on'});phone();return;}
  if(d.confirmAddressing){
    const value=String($('f_addressing')?.value||'').trim();
    if(value.length<1||value.length>20)throw Object.assign(Error('INVALID_TEXT'),{userMessage:RENAME_COPY.invalid});
    const next=await api.action({operationId:uid(),type:'PLAYER_SET_ADDRESSING',personRef:d.confirmAddressing,addressing:value,expectedRevision:view.state.meta.revision},view.lineage);
    view=next;closeModal();phone();notify(fill(RENAME_COPY.doneTpl,{value}));return;
  }  if(d.setupRandomAvatar){const on=d.setupRandomAvatar==='on';const patch={randomAvatar:on};if(api&&api.read().chatKey===activeChat)api.preferences(patch);else{draftStore?.write(activeChat,patch);if(view)view={...view,prefs:{...(view.prefs||{}),...patch}};}lastSignature='';wizard();return;}
  // rc.58（4A 方案 A §6.2 / §7）：人物资料纠错三件——打开弹窗、折叠身材区、提交落库。
  if(d.editProfile){profileEditForm(d.editProfile);return;}
  if(d.toggleEditBody){
    const P=WHEEL_COPY.profileEdit,drawer=$('peBodyDrawer');
    if(!drawer)return;
    const open=drawer.hidden;
    drawer.hidden=!open;
    b.setAttribute('aria-expanded',String(open));
    b.textContent=open?P.secBodyToggleOpen:P.secBodyToggleClosed;
    return;
  }
  if(d.confirmEditProfile){
    const P=WHEEL_COPY.profileEdit;
    const personRef=d.confirmEditProfile,person=view?.state?.characters?.[personRef];
    if(!person)return;
    const val=k=>{const el=document.querySelector(`[data-pe-field="${k}"]`);return el?String(el.value||'').trim():'';};
    const numOf=(k,min,max)=>{const raw=normalizeNumericInput(val(k),{allowDecimal:true});if(!raw)return null;const n=Number(raw);return {n,ok:Number.isFinite(n)&&n>=min&&n<=max};};
    const fail=(key,msg)=>{
      const wrap=document.querySelector(`[data-pe-wrap="${key}"]`),note=$('peErrorNote');
      if(note){note.hidden=false;note.textContent=msg;}
      notify(msg);
      wrap?.scrollIntoView?.({block:'center',behavior:'smooth'});
      wrap?.querySelector('input,textarea,select')?.focus?.();
      return false;
    };
    const age=numOf('age',18,80);
    if(!age||!age.ok)return fail('age',P.errAge);
    const beauty=numOf('beautyScore',1,100);
    if(beauty&&!beauty.ok)return fail('beautyScore',P.errBeauty);
    const rel=val('relationshipLabel');
    if(rel.length<1||rel.length>12)return fail('relationshipLabel',P.errRelation);
    const occ=val('occupation');
    if(occ.length>100)return fail('occupation',P.errOccupation);
    const addr=val('addressing');
    if(addr.length>20)return fail('addressing',P.errAddressing);
    const tags=val('personalityTags').split(/[、,，]/).map(x=>x.trim()).filter(Boolean);
    if(tags.length>6)return fail('personalityTags',P.errTagsCount);
    if(tags.some(t=>t.length>12))return fail('personalityTags',P.errTagsLen);
    const nums={};
    for(const [k,min,max,msgKey] of [['heightCm',100,230,'errHeight'],['weightKg',25,250,'errWeight'],['shoeSizeEu',25,55,'errShoe'],['bustCm',40,200,'errBust'],['waistCm',30,200,'errWaist'],['hipCm',40,200,'errHip']]){
      const r=numOf(k,min,max);
      if(r&&!r.ok)return fail(k,P[msgKey]);
      nums[k]=r?r.n:null;
    }
    const patch={age:age.n,occupation:occ,relationshipLabel:rel,addressing:addr,beautyScore:beauty?beauty.n:null,cupSize:val('cupSize'),
      personalityTags:tags,appearance:val('appearance'),body:val('body'),recentGoal:val('recentGoal'),longTermDream:val('longTermDream'),...nums};
    try{
      const next=await api.action({operationId:uid(),type:'PLAYER_EDIT_CHARACTER',personRef,patch,expectedRevision:view.state.meta.revision},view.lineage);
      view=next;closeModal();phone();
      notify(fill(P.savedToast,{name:person.name,age:patch.age,occupation:patch.occupation||'—'}));
    }catch(err){notify(errorText(err));}
    return;
  }
  if(d.cash){collect();draft.initialCashCents=cents(d.cash);delete draft.openingPresetId;saveDraft();wizard();}
  if(d.openingPreset){collect();draft=applyOpeningPreset(draft,d.openingPreset);preview=false;saveDraft();wizard();}
  if(d.removeAsset){draft.initialAssets=draft.initialAssets.filter(x=>x.assetId!==d.removeAsset);saveDraft();wizard();}
  if(d.editAsset){collect();assetForm(d.editAsset);}
  if(d.editContact){contactForm('',d.editContact);}
  if(d.removeContact){draft.contacts=draft.contacts.filter(x=>x.id!==d.removeContact);saveDraft();wizard();}
  // rc.59 开局「初始因果」
  if(d.act==="add-relation"||d.addRelation){setupRelationForm();return;}
  if(d.editRelationSetup){setupRelationForm(d.editRelationSetup);return;}
  if(d.removeRelation){draft.relations=(draft.relations||[]).filter(x=>x.id!==d.removeRelation);saveDraft();wizard();return;}
  if(d.act==='save-relation'){
    const val=k=>($('f_sr_'+k)?.value||'').trim();
    const gender=$('f_sr_gender')?.value||'male';
    const age=Number(normalizeNumericInput(val('age')));
    const name=val('name');
    const err=text=>{const el=$('relErr');if(el){el.hidden=false;el.textContent=text;}};
    if(!name){err('请填写姓名。');return;}
    if(!Number.isInteger(age)||age<0||age>120){err(REDIT.relEditErrAge);return;}
    const birthday=val('birthday');
    if(birthday&&!/^(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/.test(birthday)){err(REDIT.relEditErrBirthday);return;}
    if(gender==='female'&&age>=18){err(RROSTER.setupRelErrAdultFemale);return;}
    const list=[...(draft.relations||[])];
    if(!editingRelationId&&list.length>=20){err(RROSTER.setupRelErrLimit);return;}
    const id=editingRelationId||'rel_'+uid();
    const rec={id,name,gender,age,birthday:birthday||null,relationshipLabel:val('label')||'故交',addressing:val('addressing'),occupation:val('occupation'),
      personalityTags:val('tags').split(/[、,，]/).map(x=>x.trim()).filter(Boolean).slice(0,6),
      appearance:val('appearance'),body:val('body'),recentGoal:val('goal'),knownFacts:val('notes'),present:$('f_sr_present')?.checked===true};
    draft.relations=editingRelationId?list.map(x=>x.id===editingRelationId?rec:x):[...list,rec];
    editingRelationId=null;saveDraft();closeModal();wizard();return;
  }
  if(d.act==='rel-ai'){
    const brief=($('f_sr_brief')?.value||'').trim();
    const say=(t)=>{const el=$('relAiStatus');if(el)el.textContent=t;};
    if(brief.length<2){say(RROSTER.setupRelAiHint);return;}
    if(!api?.expandRelation){say('当前环境不支持模型补全，请手动填写。');return;}
    say(RROSTER.setupRelAiBtn+'…');
    try{
      const filled=await api.expandRelation(brief);
      const put=(k,v)=>{const el=$('f_sr_'+k);if(el&&v!=null&&v!=='')el.value=Array.isArray(v)?v.join('、'):String(v);};
      put('name',filled.name);put('age',filled.age);put('birthday',filled.birthday);put('label',filled.relationshipLabel);
      put('addressing',filled.addressing);put('occupation',filled.occupation);put('tags',filled.personalityTags);
      put('appearance',filled.appearance);put('body',filled.body);put('goal',filled.recentGoal);put('notes',filled.notes);
      if($('f_sr_gender'))$('f_sr_gender').value=filled.gender||'male';
      say(RROSTER.setupRelAiDone);
    }catch(error){say('补全没成功：'+(error?.message||'请重试'));}
    return;
  }
  if(d.tab){calendarOpen=false;binderOpen=false;tab=d.tab;detail=null;settings=false;hidden=false;phone();$('phoneScreen').scrollTop=0;}
  if(d.consumptionPage!==undefined){consumptionPage=Number(d.consumptionPage);phone();}
  if(d.detail){detail=d.detail;section=null;privateSection=null;consumptionPage=0;phone();$('phoneScreen').scrollTop=0;}
  if(d.expand){expanded.has(d.expand)?expanded.delete(d.expand):expanded.add(d.expand);phone();}
  if(d.star){await operation('PLAYER_STAR',d.star);phone();notify(woman(d.star).starred?'已加入特别关注，离场时会同步异地实况':'已取消特别关注');}
  if(d.section!==undefined){section=section===Number(d.section)?null:Number(d.section);phone();}
  if(d.privateSection!==undefined){privateSection=privateSection===Number(d.privateSection)?null:Number(d.privateSection);phone();}
  if(d.sceneSection){const [cid,index]=String(d.sceneSection).split(':');sceneSection.set(cid,sceneSection.get(cid)===Number(index)?null:Number(index));phone();}
  if(d.assetTab){assetTab=d.assetTab;phone();}
  // rc.59 名册：双档切换、分类折叠、因果详情与分类弹窗
  if(d.rosterTab){rosterTab=d.rosterTab;phone();return;}
  if(d.catToggle){collapsedCats.has(d.catToggle)?collapsedCats.delete(d.catToggle):collapsedCats.add(d.catToggle);phone();return;}
  if(d.relExpand){const key='rel:'+d.relExpand;expanded.has(key)?expanded.delete(key):expanded.add(key);phone();return;}
  if(d.relDetail){relDetail=d.relDetail;detail=null;phone();$('phoneScreen').scrollTop=0;return;}
  if(d.catNew){categoryCreateModal(rosterTab);return;}
  if(d.catManage){categoryManageModal(rosterTab);return;}
  if(d.catMenu){categoryMenuModal(rosterTab,d.catMenu);return;}
  if(d.catMembers){categoryMembersModal(rosterTab,d.catMembers);return;}
  if(d.catAssign){categoryAssignModal(d.catAssign);return;}
  if(d.catRename){categoryRenameModal(rosterTab,d.catRename);return;}
  if(d.catDelete){categoryDeleteConfirm(rosterTab,d.catDelete);return;}
  if(d.catMove){try{await exclusive({type:'PLAYER_REORDER_CATEGORY',scope:rosterTab,categoryId:d.catMove,direction:d.catDir});}catch(err){showCatErr(err.message);}phone();return;}
  if(d.catPreset){const el=$('catName');if(el){el.value=d.catPreset;el.focus();}return;}
  if(d.catAssignPick!==undefined){
    const catId=d.catAssignPick||null;
    try{await exclusive({type:'PLAYER_SET_MEMBER_CATEGORY',scope:relDetail===d.pid?'relations':'women',personRef:d.pid,categoryId:catId});
      const person=view.state.relations?.[d.pid]||woman(d.pid);const catName=catId?catsOf(relDetail===d.pid?'relations':'women').find(c=>c.id===catId)?.name:'';
      closeModal();phone();notify(catId?fill(RCAT.toastAssigned,{personName:person?.name||'',catName}):fill(RCAT.toastUnassigned,{personName:person?.name||''}));
    }catch(err){showCatErr(err.message);}return;
  }
  if(d.editRelation){relationForm(d.editRelation);return;}
  if(d.hideRelation){const r=view.state.relations?.[d.hideRelation];if(r)showModal(`<h3>隐藏${esc(r.name)}？</h3><p>隐藏后该人物不再出现在「因果」列表与现场，资料与分类归属保留，可在设置中恢复。</p><div class="row"><button class="btn secondary" data-act="cancel">取消</button><button class="btn" data-act="rel-hide-confirm" data-rel-id="${esc(r.id)}">确认隐藏</button></div>`);return;}
  if(d.restoreRelation){await exclusive({type:'PLAYER_RESTORE_RELATION',personRef:d.restoreRelation});phone();notify('已恢复关注');return;}
  if(d.dismissPromo){dismissedPromos.add(d.dismissPromo);phone();return;}
  if(d.act==='back-roster'){relDetail=null;phone();$('phoneScreen').scrollTop=0;return;}
  if(d.act==='cat-create-confirm'){
    const name=($('catName')?.value||'').trim();
    try{await exclusive({type:'PLAYER_CREATE_CATEGORY',scope:rosterTab,name});closeModal();phone();notify(fill(RCAT.toastCreated,{name}));}catch(err){showCatErr(err.message);}return;
  }
  if(d.act==='cat-rename-confirm'){
    const name=($('catName')?.value||'').trim();
    try{await exclusive({type:'PLAYER_RENAME_CATEGORY',scope:rosterTab,categoryId:d.catId,name});closeModal();phone();notify(fill(RCAT.toastRenamed,{name}));}catch(err){showCatErr(err.message);}return;
  }
  if(d.act==='cat-delete-confirm'){
    const cat=catsOf(rosterTab).find(c=>c.id===d.catId);
    try{await exclusive({type:'PLAYER_DELETE_CATEGORY',scope:rosterTab,categoryId:d.catId});closeModal();phone();notify(fill(RCAT.toastDeleted,{name:cat?.name||''}));}catch(err){showCatErr(err.message);}return;
  }
  if(d.act==='cat-members-confirm'){
    const ids=[...document.querySelectorAll('#catMembers input[type=checkbox]')].filter(x=>x.checked).map(x=>x.dataset.pid);
    const cat=catsOf(rosterTab).find(c=>c.id===d.catId);
    try{await exclusive({type:'PLAYER_SET_CATEGORY_MEMBERS',scope:rosterTab,categoryId:d.catId,memberIds:ids});closeModal();phone();notify(fill(RCAT.toastMembersSaved,{name:cat?.name||'',count:ids.length}));}catch(err){showCatErr(err.message);}return;
  }
  if(d.act==='cat-new-inline'){categoryCreateModal(rosterTab);return;}
  if(d.act==='rel-edit-confirm'){
    const rid=b.dataset.relId,r=view.state.relations?.[rid];if(!r)return;
    const patch={age:Number($('f_rel_age')?.value),birthday:($('f_rel_birthday')?.value||'').trim()||null,relationshipLabel:($('f_rel_label')?.value||'').trim(),addressing:($('f_rel_addressing')?.value||'').trim(),occupation:($('f_rel_occupation')?.value||'').trim(),appearance:($('f_rel_appearance')?.value||'').trim(),body:($('f_rel_body')?.value||'').trim(),recentGoal:($('f_rel_goal')?.value||'').trim(),relationshipNotes:($('f_rel_notes')?.value||'').trim()};
    try{
      if(r.gender==='female'&&patch.age>=18){
        showModal(`<h3>${esc(REDIT.promoteConfirmTitle)}</h3><p>${esc(fill(REDIT.promoteConfirmBody,{name:r.name,age:patch.age}))}</p><div class="row"><button class="btn secondary" data-act="cancel">取消</button><button class="btn gold" data-act="rel-promote-confirm" data-rel-id="${esc(rid)}" data-age="${patch.age}">${esc(REDIT.promoteConfirmBtn)}</button></div>`);
        return;
      }
      await exclusive({type:'PLAYER_EDIT_RELATION',personRef:rid,patch});
      closeModal();phone();notify(fill(REDIT.relEditSavedToast,{name:r.name,age:patch.age,occupation:patch.occupation||'—'}));
    }catch(err){showCatErr(err.message);}return;
  }
  if(d.act==='rel-promote-confirm'){
    try{await exclusive({type:'PLAYER_PROMOTE_RELATION',personRef:b.dataset.relId,age:Number(b.dataset.age)});
      const toId=view.state.facts?.['promoted:'+b.dataset.relId]?.toId||null;
      closeModal();relDetail=null;tab='women';phone();if(toId){detail=toId;phone();}
      notify(fill(REDIT.promoteBanner,{name:view.state.characters[toId]?.name||'',age:b.dataset.age}));
    }catch(err){showCatErr(err.message);}return;
  }
  if(d.act==='rel-hide-confirm'){try{await exclusive({type:'PLAYER_HIDE_RELATION',personRef:d.relId});closeModal();relDetail=null;phone();}catch(err){showCatErr(err.message);}return;}
  if(d.openWheel){
    // rc.41：把徽章在本 iframe 里的位置交给 host，换算成顶层视口后做 FLIP 展开。
    const anchorEl=b.querySelector('.mini-wheel-anchor')||b,r=anchorEl.getBoundingClientRect();
    const originLocalRect=r.width>0?{left:r.left,top:r.top,width:r.width,height:r.height}:null;
    closeModal();api.openWheel?.(d.openWheel,{cardId:d.cardId||'',originLocalRect});return;
  }
  if(d.act==='open-bag'){bagModal();return;}
  if(d.act==='open-binder'){closeModal();binderOpen=true;calendarOpen=false;settings=false;hidden=false;detail=null;phone();$('phoneScreen').scrollTop=0;return;}
  if(d.act==='close-binder'){binderOpen=false;tab='wheel';phone();$('phoneScreen').scrollTop=0;return;}
  if(d.binderFilter){binderFilter=d.binderFilter;phone();return;}
  if(d.stackToggle){expandedStacks.has(d.stackToggle)?expandedStacks.delete(d.stackToggle):expandedStacks.add(d.stackToggle);phone();return;}
  if(d.cardMenu){cardActionModal(d.cardMenu);return;}
  if(d.cardAction){
    const cid=d.cardId;
    if(d.cardAction==='bet'){closeModal();api.openWheel?.('casino',{cardId:cid});return;}
    if(d.cardAction==='redeem'){cardRedeemConfirmModal(cid,{fromMenu:true});return;}
    if(d.cardAction==='lock'){try{const next=await runWheelOp({type:'PLAYER_CARD_LOCK',cardId:cid,locked:!d.locked});view=next.view;cardActionModal(cid);notify(d.locked?WHEEL_COPY.bag.binder.unlockedToast:WHEEL_COPY.bag.binder.lockedToast);}catch(err){notify(errorText(err));}return;}
    if(d.cardAction==='delete'){cardDeleteConfirmModal(cid);return;}
  }
  if(d.deleteItem){itemDeleteConfirmModal(d.deleteItem);return;}
  if(d.confirmDeleteItem){try{const next=await runWheelOp({type:'PLAYER_INVENTORY_DELETE',itemId:d.confirmDeleteItem});view=next.view;bagModal();notify(WHEEL_COPY.bag.common.deletedToast);}catch(err){notify(errorText(err));}return;}
  if(d.confirmDeleteCard){try{const next=await runWheelOp({type:'PLAYER_CARD_DELETE',cardId:d.confirmDeleteCard});view=next.view;closeModal();phone();notify(WHEEL_COPY.bag.binder.deletedToast);}catch(err){notify(errorText(err));}return;}
  if(d.confirmRedeemCard){
    b.disabled=true;
    try{const next=await runWheelOp({type:'PLAYER_CARD_REDEEM',cardId:d.confirmRedeemCard});view=next.view;closeModal();if(binderOpen)phone();else bagModal();notify(fill(WHEEL_COPY.overlay.casino.cashOutOk,{value:next.result?.points??0}));}
    catch(err){b.disabled=false;notify(errorText(err));}
    return;
  }
  if(d.act==='open-shop'){shopModal();return;}
  if(d.redeemCard){cardRedeemConfirmModal(d.redeemCard,{fromMenu:false});return;}
  // rc.43：撤销使用 / 异能发动。
  if(d.undoUse){undoItemConfirmModal(d.undoUse);return;}
  // rc.46：顶栏「本轮待生效」横条里的撤销按钮（与背包里的入口走同一套确认流程）
  if(d.pendingUndoItem){undoItemConfirmModal(d.pendingUndoItem);return;}
  if(d.pendingUndoAbility){abilityUseForm(d.pendingUndoAbility);return;}
  if(d.confirmUndoUse){
    const it=view?.state?.inventory?.[d.confirmUndoUse];
    const name=itemDisplayName(it);
    try{
      const next=await runWheelOp({type:'PLAYER_UNDO_ITEM_USE',itemId:d.confirmUndoUse});
      view=next.view;closeModal();bagModal();
      const code=await removeDraftBlock(it);
      notify(undoResultToast(code,name));
    }
    catch(err){notify(errorText(err));}
    return;
  }
  if(d.useAbility){abilityUseForm(d.useAbility);return;}
  if(d.confirmUseAbility){
    const target=$('ab_target')?.value||'';
    const targetName=target?view.state.characters?.[target]?.name||'':'';
    const draftText=buildAbilityDraft(d.confirmUseAbility,targetName);
    try{
      const next=await runWheelOp({type:'PLAYER_USE_ABILITY',abilityId:d.confirmUseAbility,targetCharacterId:target||undefined,usedDraftText:draftText});
      view=next.view;
      await api.fillChatInput(draftText,{autoSend:false,append:true});
      closeModal();phone();
      notify(fill(WHEEL_COPY.mine.abilityUseToast,{name:ABILITY_BY_ID[d.confirmUseAbility]?.name||''}));
    }catch(err){notify(errorText(err));}
    return;
  }
  if(d.confirmUndoAbility){
    const def=ABILITY_BY_ID[d.confirmUndoAbility];
    const name=def?.name||'';
    try{
      const next=await runWheelOp({type:'PLAYER_UNDO_ABILITY_USE',abilityId:d.confirmUndoAbility});
      view=next.view;closeModal();phone();
      let code='INPUT_NOT_FOUND';
      try{
        const pending=view?.state?.wheel?.pendingAbilityUses?.[d.confirmUndoAbility];
        code=await removeDraftBlock({category:'ABILITY',usedDraftText:pending?.usedDraftText||''},`【发动异能：${name}】`);
      }catch{}
      // 异能撤销的 toast 也走四态，保证「说删了就真删」。
      notify(undoResultToast(code,name));
    }
    catch(err){notify(errorText(err));}
    return;
  }
  if(d.registerAsset){liveAssetForm();return;}
  if(d.deleteAsset){assetDeleteConfirmModal(d.deleteAsset);return;}
  if(d.confirmDeleteAsset){
    b.disabled=true;
    const assetName=view.state.finance.assets[d.confirmDeleteAsset]?.name||'';
    try{view=await api.action({operationId:uid(),type:'PLAYER_ASSET_DELETE',assetId:d.confirmDeleteAsset,expectedRevision:view.state.meta.revision},view.lineage);closeModal();phone();notify(fill(WHEEL_COPY.wealthAsset.deletedToast,{name:assetName}));}
    catch(err){b.disabled=false;notify(errorText(err));}
    return;
  }
  if(d.submitLiveAsset){
    b.disabled=true;
    const assetName=val('la_name').trim(),assetDesc=val('la_desc').trim();
    const assetTier=$('f_la_tier')?.value||'MID';
    try{
      const next=await api.action({operationId:uid(),type:'PLAYER_ASSET_REGISTER',name:assetName,description:assetDesc,tier:assetTier,expectedRevision:view.state.meta.revision},view.lineage);
      view=next;closeModal();phone();
      const stored=Object.values(next?.state?.finance?.assets||{}).find(a=>a.name===assetName);
      notify(fill(WHEEL_COPY.wealthAsset.doneToast,{name:assetName,value:yuan(stored?.bookValueCents??0)}));
    }
    catch(err){b.disabled=false;notify(errorText(err));}
    return;
  }
  if(d.bagTab){bagTab=d.bagTab;bagModal();return;}
  if(d.shopTab){shopTab=d.shopTab;shopModal();return;}
  if(d.lockCard){try{const next=await runWheelOp({type:'PLAYER_CARD_LOCK',cardId:d.lockCard,locked:!d.locked});view=next.view;if(binderOpen)phone();else bagModal();notify(d.locked?WHEEL_COPY.bag.binder.unlockedToast:WHEEL_COPY.bag.binder.lockedToast);}catch(e){notify(errorText(e));}return;}
  if(d.useNow){const it=view.state.inventory?.[d.useNow];if(it?.refId==='w53'){wishPrizeUseForm(d.useNow);return;}prizeUseNowForm(d.useNow);return;}
  // rc.58（4A 方案 B）：许愿方向切换 —— 换方向就刷新占位、资产框与预览引导词。
  if(d.wishKindPick){
    if(!wishCtx)return;
    wishCtx.kind=d.wishKindPick;
    const root=document.querySelector('[data-wish-modal]');
    if(root)root.dataset.wishKind=d.wishKindPick;
    document.querySelectorAll('[data-wish-kind-pick]').forEach(el=>{
      const on=el.dataset.wishKindPick===d.wishKindPick;
      el.classList.toggle('on',on);el.setAttribute('aria-checked',String(on));
    });
    const box=$('wishAssetBox');
    if(box)box.hidden=d.wishKindPick!=='ASSET';
    const wish=$('w53_wish_text');
    if(wish)wish.placeholder=WHEEL_COPY.bag.prizes.wishModal['phWish'+d.wishKindPick]||WHEEL_COPY.bag.prizes.wishModal.phWishCUSTOM;
    refreshWishDraft();
    return;
  }
  if(d.confirmUsePrize){
    const who=$('pzn_who')?.value||'',text=$('pzn_draft')?.value||'';
    const wishRoot=document.querySelector('[data-wish-modal]');
    if(wishRoot){
      const W=WHEEL_COPY.bag.prizes.wishModal;
      const wishKind=wishRoot.dataset.wishKind||'CUSTOM';
      const wishText=String($('w53_wish_text')?.value||'').trim();
      const wishAssetName=String($('w53_asset_name')?.value||'').trim();
      const note=$('w53_error');
      const failWish=(msg,sel)=>{
        if(note){note.hidden=false;note.textContent=msg;}
        notify(msg);
        const el=sel?document.querySelector(sel):null;
        el?.scrollIntoView?.({block:'center',behavior:'smooth'});el?.focus?.();
        return;
      };
      if(wishText.length<2||wishText.length>120)return failWish(WHEEL_COPY.errors.WISH_TEXT_REQUIRED,'#w53_wish_text');
      if(wishKind==='ASSET'&&(wishAssetName.length<2||wishAssetName.length>40))return failWish(WHEEL_COPY.errors.WISH_ASSET_NAME_REQUIRED,'#w53_asset_name');
      try{
        const next=await runWheelOp({type:'PLAYER_USE_WHEEL_PRIZE',itemId:d.confirmUsePrize,immediate:true,participants:who?[who]:[],usedDraftText:text,wishKind,wishText,wishAssetName: wishKind==='ASSET'?wishAssetName:''});
        view=next.view;const res=next.result||{};closeModal();bagModal();
        try{await api.fillChatInput(text,{autoSend:false,append:true});}catch(err){console.warn('[神豪终端] 填入聊天输入框失败',err);}
        notify(res.grantedAsset
          ? fill(WHEEL_COPY.bag.prizes.wishModal.toastAssetOk,{assetName:res.grantedAsset.name,value:formatYuanReadable(res.grantedAsset.bookValueCents)})
          : WHEEL_COPY.bag.prizes.wishModal.toastNormalOk);
      }catch(err){notify(errorText(err));}
      return;
    }
    const extra=String($('pzn_wish')?.value||'').trim();
    try{
      const next=await runWheelOp({type:'PLAYER_USE_WHEEL_PRIZE',itemId:d.confirmUsePrize,immediate:true,participants:who?[who]:[],usedDraftText:text,...(extra?{wishText:extra}:{})});
      view=next.view;const res=next.result||{};closeModal();bagModal();
      try{await api.fillChatInput(text,{autoSend:false,append:true});}catch(err){console.warn('[神豪终端] 填入聊天输入框失败',err);}
      notify(fill(WHEEL_COPY.bag.prizes.useNowToast,{name:res.title||''}));
    }catch(e){notify(errorText(e));}
    return;
  }
  if(d.usePrize){prizeScheduleForm(d.usePrize);return;}
  if(d.savePrize){
    const who=$('pz_who')?.value||'';
    try{const next=await runWheelOp({type:'PLAYER_USE_WHEEL_PRIZE',itemId:d.savePrize,date:val('pz_date'),time:val('pz_time'),location:val('pz_location'),notes:val('pz_notes'),participants:who?[who]:[]});view=next.view;closeModal();phone();notify(WHEEL_COPY.bag.prizes.scheduleOk);}
    catch(e){notify(errorText(e));}
    return;
  }
  if(d.viewSchedule){
    const a=view.state.calendar?.appointments?.[d.viewSchedule];
    if(a)showModal(`<h3>${esc(a.title)}</h3><p class="muted">${esc(a.date)} ${esc(a.time)} · ${esc(a.location)}</p><p>${esc(a.notes||'')}</p><div class="row"><button class="btn" data-act="cancel">关闭</button></div>`);
    return;
  }
  if(d.cancelSchedule){
    const a=view.state.calendar?.appointments?.[d.cancelSchedule];
    if(!a)return;
    try{view=await api.appointment({...a,status:'CANCELLED'},view.lineage);bagModal();notify(WHEEL_COPY.bag.prizes.cancelOk);}catch(e){notify(errorText(e));}
    return;
  }
  if(d.useItem){useItemForm(d.useItem);return;}
  if(d.confirmUseItem){
    const target=$('ui_target')?.value||'',draftText=$('ui_draft')?.value||'';
    try{const next=await runWheelOp({type:'PLAYER_USE_SURREAL_ITEM',itemId:d.confirmUseItem,targetCharacterId:target||undefined,usedDraftText:draftText});view=next.view;const res=next.result||{};closeModal();
      try{await api.fillChatInput(draftText,{autoSend:false,append:true});}catch(err){console.warn('[神豪终端] 填入聊天输入框失败',err);}
      bagModal();
      const def=SURREAL_ITEM_BY_ID[res.refId]||{name:''};
      if(res.effectSummary==='mirror')notify(fill(WHEEL_COPY.bag.surreal.mirrorOk,{target:woman(target)?.name||''}));
      else if(res.effectSummary==='perfume')notify(WHEEL_COPY.bag.surreal.perfumeOk);
      else notify(fill(WHEEL_COPY.bag.surreal.useOk,{name:def.name||''}));}
    catch(e){notify(errorText(e));}
    return;
  }
  if(d.fillPrompt){
    const text=$('ui_draft2')?.value||'',it=view.state.inventory?.[d.fillPrompt],def=SURREAL_ITEM_BY_ID[it?.refId]||{name:''};
    try{await api.fillChatInput(text,{autoSend:false,append:true});closeModal();notify(fill(WHEEL_COPY.bag.surreal.useToastInput,{name:def.name||''}));}
    catch(e){notify(errorText(e));}
    return;
  }
  if(d.usePrompt){promptForm(d.usePrompt);return;}
  if(d.toylink){
    // rc.53：我的页卡片与背包 it_toylink 一律进极简版；实验版只能从极简版底部「切换实验版」进。
    openToyLite();
    return;
  }
  // ---- rc.53 极简版命令（六个动作；全链路零填字）----
  if(d.tlLiteSelect){const r=api?.toyLinkLiteAction?.('select',{id:d.tlLiteSelect});if(r&&!r.ok){notify(errorText({message:r.code}));phone();}else phone();return;}
  if(d.tlLiteWear){const L=toyLiteCopy();const r=api?.toyLinkLiteAction?.('wear',{});toyLiteResult(r,r?.ok?fill(L.toastWear,{name:r.name||''}):'');return;}
  if(d.tlLiteUnwear){const L=toyLiteCopy();const r=api?.toyLinkLiteAction?.('unwear',{});toyLiteResult(r,r?.ok?fill(L.toastUnwear,{name:r.name||''}):'');return;}
  if(d.tlLiteStart){const L=toyLiteCopy();const r=api?.toyLinkLiteAction?.('start',{});toyLiteResult(r,r?.ok?fill(L.toastStart,{name:r.name||'',gearLabel:gearLabelOf(r.gear)}):'');return;}
  if(d.tlLiteStop){const L=toyLiteCopy();const r=api?.toyLinkLiteAction?.('stop',{});toyLiteResult(r,r?.ok?fill(L.toastStop,{name:r.name||''}):'');return;}
  if(d.tlLiteGear){
    const L=toyLiteCopy();const r=api?.toyLinkLiteAction?.('gear',{gear:Number(d.tlLiteGear)});
    toyLiteResult(r,r?.ok?(r.running?fill(L.toastGearLive,{name:r.name||'',gearLabel:gearLabelOf(r.gear)}):fill(L.toastGearPreset,{gearLabel:gearLabelOf(r.gear)})):'');
    return;
  }
  if(d.tlLiteReset){
    const L=toyLiteCopy();
    showModal(`<h3>${esc(L.resetConfirmTitle)}</h3><p>${esc(L.resetConfirmBody)}</p>
    <div class="row"><button class="btn secondary" data-act="cancel">${esc(L.resetConfirmCancel)}</button><button class="btn danger" data-confirm-tl-reset="1">${esc(L.resetConfirmOk)}</button></div>`);
    return;
  }
  if(d.confirmTlReset){
    const L=toyLiteCopy();
    try{api?.toyLinkReset?.();}catch(err){notify(errorText(err));return;}
    closeModal();phone();notify(L.toastResetOk);return;
  }
  if(d.tlOpenLab){
    // 极简版占用的锁在宿主侧，这里先给玩家一句明确提示，不弹宽屏
    if(toyModeOf()==='lite'){notify(toyLiteCopy().toastSwitchLabBlocked);return;}
    const unlocked=!!view?.state?.wheel?.toyLinkUnlocked;
    workshopOpen=null;workshopUi=null;
    try{
      const r=await api.openToyLink({preview:!unlocked});
      if(!r?.ok){notify(errorText({message:r?.code||'TOYLINK_MISSING'}));phone();return;}
      phone();
    }catch(err){notify(errorText(err));}
    return;
  }
  if(d.act==='open-shop-permanent'){closeModal();shopTab='permanent';shopModal();return;}
  if(d.openWorkshop==='imprint'){api?.openImprint?.({charId:d.charId||detail||undefined});return;}
  if(d.openWorkshop){wsOpen(d.openWorkshop);detail=null;calendarOpen=false;binderOpen=false;settings=false;hidden=false;phone();return;}
  if(d.act==='close-workshop'){closeWorkshop();return;}
  if(d.wsTarget){wsSelectChar(d.wsTarget);phone();return;}
  if(d.wsStyle&&workshopUi){workshopUi.chokerDraft.styleId=d.wsStyle;phone();return;}
  if(d.wsChokerSave&&workshopUi){
    const C=WHEEL_COPY.workshop.choker,c=view?.state?.characters?.[workshopUi.charId];
    if(!c)return;
    const styleName=CHOKER_STYLE_BY_ID[workshopUi.chokerDraft?.styleId]?.name||'';
    wsConfirm(C.wearConfirmTitle,fill(C.wearConfirmText,{name:c.name,styleName}),'data-confirm-ws-choker','1',C.wearConfirmOk);
    return;
  }
  if(d.confirmWsChoker&&workshopUi){
    const C=WHEEL_COPY.workshop.choker;
    const styleId=workshopUi.chokerDraft?.styleId||'obsidian_velvet';
    const styleName=CHOKER_STYLE_BY_ID[styleId]?.name||'';
    // rc.55 / B-11：勾选「同时将本次引导词填入聊天输入框」必须在保存成功后真的填进去。
    // closeModal / phone 会清掉 workshopUi，所以先把勾选状态与文案素材快照下来。
    const wantFill=!!workshopUi.fillInput;
    const personName=wsCharName();
    const insText=String(workshopUi.chokerDraft?.inscription||'').slice(0,12);
    try{
      const next=await runWheelOp({type:'PLAYER_CHOKER_SET',personRef:workshopUi.charId,action:'wear',styleId,inscription:insText});
      view=next.view;closeModal();phone();
      if(wantFill){
        notify(fill(C.wearAndFillToast,{name:personName}));
        try{await api.fillChatInput(fill(C.wearInputDraft,{name:personName,styleName,inscription:insText?`，铭牌上刻着「${insText}」`:''}),{autoSend:false,append:true});}catch(err){console.warn('[神豪终端] 填入聊天输入框失败',err);}
      }else notify(fill(C.wearOkToast,{name:personName,styleName}));
    }catch(err){notify(errorText(err));}
    return;
  }
  if(d.wsChokerRemove&&workshopUi){
    const C=WHEEL_COPY.workshop.choker;
    wsConfirm(C.removeConfirmTitle,fill(C.removeConfirmText,{name:wsCharName()}),'data-confirm-ws-choker-remove','1',C.removeConfirmOk);
    return;
  }
  if(d.confirmWsChokerRemove&&workshopUi){
    try{
      const next=await runWheelOp({type:'PLAYER_CHOKER_SET',personRef:workshopUi.charId,action:'remove'});
      view=next.view;closeModal();phone();
      notify(fill(WHEEL_COPY.workshop.choker.removeOkToast,{name:wsCharName()}));
    }catch(err){notify(errorText(err));}
    return;
  }
  if(d.shopBuy){try{await runWheelOp({type:'PLAYER_SHOP_BUY',catalogId:d.shopBuy});closeModal();shopModal();}catch(e){if(e?.message==='INSUFFICIENT_POINTS'){const price=Number(b.dataset.price)||0;notify(fill(WHEEL_COPY.shop.insufficientPoints,{gap:Math.max(0,price-(view.state.wheel?.starPoints||0))}));}else notify(errorText(e));}return;}
  if(d.theme){api.preferences({theme:d.theme});return;}
  if(d.phoneSize){api.preferences({phoneSize:d.phoneSize,fontSize:d.phoneSize==='standard'?'small':'medium'});return;}
  if(d.displayDock){api.preferences({displayDock:d.displayDock,dockExpanded:d.displayDock==='bottom'?!folded:view.prefs.dockExpanded});notify(d.displayDock==='bottom'?'已固定到最新消息正文底部':'已切换为悬浮小手机');return;}
  if(d.fontSize){api.preferences({fontSize:d.fontSize});return;}
  if(d.randomAvatar){lastSignature='';api.preferences({randomAvatar:d.randomAvatar==='on'});return;}
  if(d.cardFxq&&['high','medium','low'].includes(d.cardFxq)){api.preferences({cardFxQuality:d.cardFxq});return;}
  if(d.clearCache){cacheClearModal();return;}
  if(d.confirmClearCache){
    const result=api.clearOldCache?.()||{removed:0,freed:0};
    closeModal();api.preferences({});
    const stillFull=api.read?.()?.storageWarn;
    notify(stillFull?CACHE_COPY.doneStillFull:fill(CACHE_COPY.doneToast,{removed:result.removed,freedKb:Math.max(0,Math.round((result.freed||0)/1024))}));
    return;
  }
  if(d.monthStep){const [y,m]=(calendarMonth||view.state.world.date.slice(0,7)).split('-').map(Number),date=new Date(Date.UTC(y,m-1+Number(d.monthStep),1));calendarMonth=date.toISOString().slice(0,7);selectedDate=calendarMonth+'-01';phone();}
  if(d.day){selectedDate=d.day;phone();}
  if(d.cancelAppointment){const item=view.state.calendar.appointments[d.cancelAppointment];await api.appointment({...item,status:'CANCELLED'},view.lineage);phone();}
  if(d.prepareAppointment){const text=await api.prepareAppointment(d.prepareAppointment);showModal('<h3>接续这个约定</h3><p>以下文字可复制到正文继续，当前日期与地点不会自动改变。</p><textarea class="story-draft" readonly>'+esc(text)+'</textarea><div class="row"><button class="btn" data-act="cancel">关闭</button></div>');}
  if(d.editImage){const [pid,slot]=d.editImage.split(':');imageEditor(pid,slot);}
  if(d.previewImage){const [pid,slot]=d.previewImage.split(':'),url=imageCache[mediaKey(pid,slot)];if(url)showModal(`<div class="image-viewer"><img src="${esc(url)}" alt="完整图片"></div><div class="row"><button class="btn" data-act="cancel">关闭</button><button class="btn secondary" data-edit-image="${esc(pid)}:${esc(slot)}">更换图片</button></div>`);else imageEditor(pid,slot);}
  if(d.withdraw){const c=woman(d.withdraw),q=withdrawalQuote(view.state,c.id);withdrawalPreview={personRef:c.id,revision:view.state.meta.revision,quote:JSON.stringify(q)};showModal(`<h3>确认提现</h3><p>${esc(c.name)} · 本期原始奖池 ${yuan(q.total)}</p><p>${esc(q.tier.label)} · 理论到账 ${yuan(q.gross)}</p>${q.debt?`<p>退款追回抵扣 ${yuan(q.recoveryCents)}，待抵扣余额 ${yuan(q.debt-q.recoveryCents)}</p>`:''}<p><b>本次实到 ${yuan(q.paidCents)}</b></p><p class="muted">本期领清后，新消费与有效互动继续积累。倍率以本次确认时的余额为准。</p><div class="row"><button class="btn secondary" data-act="cancel">取消</button><button class="btn gold" data-confirm-withdraw="${esc(c.id)}" data-lineage="${esc(view.lineage)}">确认提现</button></div>`);}
  if(d.confirmWithdraw){if(d.lineage!==view.lineage)throw Error('STALE_SOURCE');const c=woman(d.confirmWithdraw);if(withdrawalPreview?.personRef!==c.id||withdrawalPreview.revision!==view.state.meta.revision||withdrawalPreview.quote!==JSON.stringify(withdrawalQuote(view.state,c.id)))throw Error('WITHDRAWAL_REVIEW_REQUIRED');b.disabled=true;const opId=await operation('PLAYER_WITHDRAW',c.id);closeModal();const w=Object.values(view.state.withdrawals).filter(w=>w.characterId===c.id).at(-1);if(w){showFx('提现成功',w.tierLabel,'+ '+yuan(w.paidCents),'本期原始奖池 '+yuan(w.basePoolCents)+(w.recoveryCents?' · 抵扣 '+yuan(w.recoveryCents):'')+' · 已转入可用余额');}phone();}
  if(d.hide){const c=woman(d.hide);showModal(`<h3>隐藏${esc(c.name)}？</h3><p>隐藏后，她将从“此刻”和“她们”中移除，暂停状态追踪与奖池累计。已有资料和奖池保留，可在设置中恢复；隐藏期间奖励不追补，真实支出仍会扣款。</p><div class="row"><button class="btn secondary" data-act="cancel">取消</button><button class="btn" data-confirm-hide="${esc(c.id)}" data-lineage="${esc(view.lineage)}">确认隐藏</button></div>`);}
  if(d.confirmHide){if(d.lineage!==view.lineage)throw Error('STALE_SOURCE');b.disabled=true;await operation('PLAYER_HIDE',d.confirmHide);closeModal();detail=null;phone();notify('已隐藏，可在设置中恢复');}
  if(d.buildProfile){showModal(`<h3>补全人物档案？</h3><p>将根据基础资料和已有经历，补全九大档案。建档后，该人物在场且档案未锁定时，每轮正文生成都会读取完整档案，增加输入量。你可以随时锁定档案，停止自动发送。</p><div class="row"><button class="btn secondary" data-act="cancel">取消</button><button class="btn" data-confirm-build="${esc(d.buildProfile)}" data-lineage="${esc(view.lineage)}">确认建档</button></div>`);}
  if(d.confirmBuild){if(d.lineage!==view.lineage)throw Error('STALE_SOURCE');b.disabled=true;startBuildUI();
    try{view=await api.buildProfile(d.confirmBuild,d.lineage);stopBuildTimer();buildingProfile=false;closeModal();phone();notify('九大档案已保存');}
    catch(error){notify(errorText(error));if(error?.message==='BUILD_CANCELLED')closeModal();else failBuildUI(error);}
    return;}
  if(d.lockProfile){const c=woman(d.lockProfile);if(c.profileLocked){await operationProfileLock(c.id,false);notify('已解除锁定，人物在场时将随每轮正文发送九大档案。');}else showModal(`<h3>锁定这份档案？</h3><p>锁定后，从下一次生成起，不再自动发送该人物的九大档案。档案内容保留，仍可查看；在场时仍发送简易资料和当前状态。</p><div class="row"><button class="btn secondary" data-act="cancel">取消</button><button class="btn" data-confirm-lock="${esc(c.id)}" data-lineage="${esc(view.lineage)}">确认锁定</button></div>`);}
  if(d.confirmLock){if(d.lineage!==view.lineage)throw Error('STALE_SOURCE');b.disabled=true;await operationProfileLock(d.confirmLock,true);closeModal();}
  if(d.restore){await operation('PLAYER_RESTORE',d.restore);phone();notify('已恢复原有档案');}
  if(d.hideTemp){showModal(`<h3>不再关注这位人物？</h3><p>将从现场列表移除，可在设置中恢复关注。</p><div class="row"><button class="btn secondary" data-act="cancel">取消</button><button class="btn" data-confirm-hide-temp="${esc(d.hideTemp)}" data-lineage="${esc(view.lineage)}">确认</button></div>`);}
  if(d.confirmHideTemp){if(d.lineage!==view.lineage)throw Error('STALE_SOURCE');b.disabled=true;await operation('PLAYER_HIDE_TEMP',undefined,d.confirmHideTemp);closeModal();phone();}
  if(d.restoreTemp){await operation('PLAYER_RESTORE_TEMP',undefined,d.restoreTemp);phone();}
  switch(a){
    case 'calendar':calendarOpen=true;binderOpen=false;settings=false;detail=null;calendarMonth=view.state.world.date.slice(0,7);selectedDate=view.state.world.date;phone();break;
    case 'close-calendar':calendarOpen=false;tab='scene';phone();break;
    case 'add-appointment':showModal('<h3>添加约定</h3>'+field('事项','ap_title','')+'<div class="form-row">'+field('日期','ap_date',selectedDate||view.state.world.date,{type:'date'})+field('时间','ap_time',view.state.world.time,{type:'time'})+'</div>'+field('地点','ap_location',view.state.scene.location)+field('备注','ap_notes','',{area:true})+rowButtons('保存约定','save-appointment'));break;
    case 'save-appointment':await api.appointment({id:'appt_'+uid(),title:val('ap_title').trim(),date:val('ap_date'),time:val('ap_time'),location:val('ap_location'),notes:val('ap_notes'),participants:[],status:'PLANNED'},view.lineage);closeModal();phone();notify('约定已保存');break;
    case 'next':collect();if(preview){if(!api||!view.nativeReady||view.busy)return;b.disabled=true;await api.submit(draft);wizard();}else{
      // rc.56-formA（方案 §2.4 / §5 L456）：本步字段逐项校验，本步有错本步当场拦，提示点名到字段。
      const issue=validateStep(draft,step);
      if(issue){setFieldError(issue.key,issue.code);focusSetupField(issue.key);throw fieldIssue(issue);}
      if(step===2){
        const early=validateStep(draft,0)||validateStep(draft,1);
        if(early){throw fieldIssue(early);}
        const badAsset=(draft.initialAssets||[]).map(a=>validateDraftAsset(a)).find(Boolean);
        const badContact=(draft.contacts||[]).map(c=>validateDraftContact(c)).find(Boolean);
        if(badAsset||badContact)throw fieldIssue({...badAsset||badContact,step:badAsset?1:2,scope:badAsset?'asset':'contact'});
        validateDraft(draft);   // 极限兜底：结构层面仍由引擎把关
        preview=true;
      }else step++;
      saveDraft();wizard();}break;
    case 'jump-first-error':{jumpToIssue(findFirstDraftIssue(draft));break;}
    case 'back':collect();if(preview)preview=false;else step=Math.max(0,step-1);saveDraft();wizard();break;
    case 'add-asset':collect();assetForm(null);break;
    // rc.56-formA（方案 §2.4 / §2.5）：只校验本次表单 + 数量上限，不再跑整份 validateDraft；
    // 旧草稿第 01 步越界也绝不挡登记（修掉 rc.56 玩家实测那个坑）。
    case 'save-asset':{
      const kind=$('a_kind').value,name=val('a_name').trim(),rawValue=val('a_value'),locationNote=val('a_note'),rawDesc=val('a_description'),ownershipNote=val('a_owner').trim()||'本人全额所有，无债务';
      const issue=validateAssetDraft({a_name:name,a_value:rawValue,a_note:locationNote,a_description:rawDesc,a_owner:ownershipNote},(draft.initialAssets||[]).length,!!editingAssetId);
      if(issue){setFieldError(issue.key,issue.code);document.getElementById('f_'+issue.key)?.focus();throw fieldIssue(issue,{stayInModal:true});}
      const bookValueCents=rawValue.trim()===''?0:cents(rawValue);
      const item={assetId:editingAssetId||'asset_'+uid(),kind,name,bookValueCents,ownershipNote,locationNote,description:assetDescription({name,kind,bookValueCents,locationNote,description:rawDesc})};
      const next={...draft,initialAssets:editingAssetId?draft.initialAssets.map(old=>old.assetId===editingAssetId?item:old):[...draft.initialAssets,item]};
      draft=next;editingAssetId=null;saveDraft();closeModal();wizard();break;}
    case 'add-contact':contactForm();break;
    case 'toggle-contact-custom':{const box=$('contactCustomFields');if(box){box.hidden=!box.hidden;b.setAttribute('aria-expanded',String(!box.hidden));b.textContent=box.hidden?'自定义全部设定 ▾':'收起自定义设定 ▴';}break;}
    case 'ai-fill-contact':{await fillContactByAi(b);break;}
    case 'save-contact':{const brief=val('c_brief').trim();const name=val('c_name').trim();
      const rawContact={c_brief:brief,c_name:name,c_age:val('c_age'),c_relation:val('c_relation'),c_aff:val('c_aff'),c_corruption:val('c_corruption'),c_beauty:val('c_beauty'),c_job:val('c_job'),c_cupSize:val('c_cupSize'),c_addressing:val('c_addressing'),c_personalityTags:val('c_personalityTags'),c_appearance:val('c_appearance'),c_body:val('c_body'),c_heightCm:val('c_heightCm'),c_weightKg:val('c_weightKg'),c_bustCm:val('c_bustCm'),c_waistCm:val('c_waistCm'),c_hipCm:val('c_hipCm'),c_shoeSizeEu:val('c_shoeSizeEu'),c_recentGoal:val('c_recentGoal'),c_longTermDream:val('c_longTermDream'),c_notes:val('c_notes'),c_chestDetail:val('c_chestDetail'),c_vaginaLook:val('c_vaginaLook'),c_pubicHair:val('c_pubicHair'),c_bodyScent:val('c_bodyScent'),c_traits:val('c_traits')};
      const contactIssue=validateContactDraft(rawContact,(draft.contacts||[]).length,!!editingContactId);
      if(contactIssue){const box=$('contactCustomFields');if(box&&contactIssue.key!=='c_brief'){box.hidden=false;const tb=document.querySelector('[data-act="toggle-contact-custom"]');if(tb){tb.setAttribute('aria-expanded','true');tb.textContent='收起自定义设定 ▴';}}setFieldError(contactIssue.key,contactIssue.code);document.getElementById('f_'+contactIssue.key)?.focus();throw fieldIssue(contactIssue,{stayInModal:true});}
      const physiology={virgin:val('c_virgin')==='true'?true:val('c_virgin')==='false'?false:null,chestDetail:val('c_chestDetail'),vaginaLook:val('c_vaginaLook'),pubicHair:val('c_pubicHair'),bodyScent:val('c_bodyScent'),traits:val('c_traits')};const c={id:editingContactId||'char_'+uid(),name,age:Number(val('c_age')),beautyScore:val('c_beauty').trim()===''?undefined:Number(val('c_beauty')),affection:val('c_aff').trim()===''?40:Number(val('c_aff')),corruption:Number(val('c_corruption')||0),occupation:val('c_job'),cupSize:val('c_cupSize').trim(),addressing:val('c_addressing').trim(),relationshipLabel:val('c_relation'),personalityTags:val('c_personalityTags').split(/[、,，]/).map(x=>x.trim()).filter(Boolean),appearance:val('c_appearance'),body:val('c_body'),...Object.fromEntries(['heightCm','weightKg','bustCm','waistCm','hipCm','shoeSizeEu'].map(k=>[k,val('c_'+k).trim()?Number(val('c_'+k)):null])),notes:val('c_notes'),recentGoal:val('c_recentGoal').trim(),longTermDream:val('c_longTermDream').trim(),hiddenScar:pendingHiddenScar||(editingContactId?draft.contacts.find(x=>x.id===editingContactId)?.hiddenScar:contactPresets.find(p=>p.presetId===$('contactPreset')?.value)?.hiddenScar)||'',briefDescription:brief,physiology,intimacy:{attitude:val('c_attitude').trim(),fetishes:val('c_fetishes').trim()},present:$('c_present').checked};const next={...draft,contacts:editingContactId?draft.contacts.map(old=>old.id===editingContactId?c:old):[...draft.contacts,c]};draft=next;editingContactId=null;saveDraft();closeModal();wizard();break;}
    case 'cancel':closeModal();break;
    case 'cancel-build':{stopBuildTimer();buildingProfile=false;api.cancelBuildProfile?.();closeModal();notify('已取消本次人物建档。');break;}
    case 'fold':{folded=true;closeModal();if(view.prefs.displayDock==='bottom')api.preferences({dockExpanded:false});phone();break;}
    case 'settings':calendarOpen=false;binderOpen=false;settings=!settings;detail=null;hidden=false;phone();break;
    case 'close-settings':settings=false;hidden=false;phone();break;
    case 'hidden-list':hidden=true;phone();break;
    case 'back-settings':hidden=false;settings=true;phone();break;
    case 'back-women':detail=null;section=null;privateSection=null;tab='women';phone();break;
    case 'close-fx':closeFx();break;
    case 'check-update':b.disabled=true;try{const r=await api.checkUpdate();reviewedUpdate=r;showModal('<h3>'+(r.paused?'脚本已暂停':r.newer?(r.rollback?'可用回退版本 ':'有新版本 ')+esc(r.version):'版本检查')+'</h3><p>当前版本 '+esc(r.current)+'<br>公开版本 '+esc(r.version)+'</p><p>'+(r.newer?(r.canApply?'发布本体会在下次打开时自动加载，也可现在重新加载终端。':'本次包含世界书或变量结构变化，请下载并导入新版角色卡。'):(r.paused?'发布者已暂停脚本，请查看下方说明。':r.current===r.version?'当前已是发布版本。':'当前运行版本与发布指针不同。'))+'</p>'+(r.notes?'<p class="notice">'+esc(r.notes)+'</p>':'')+'<div class="row"><button class="btn secondary" data-act="cancel">关闭</button>'+(r.newer?(r.canApply?'<button class="btn" data-act="apply-update">重新加载</button>':'<a target="_blank" rel="noopener noreferrer" href="'+esc(r.url)+'">查看新版</a>'):'')+'</div>');}catch{showModal('<h3>暂时无法检测更新</h3><p>暂时无法取得发布版本，请检查网络后重试。</p><div class="row"><button class="btn secondary" data-act="cancel">关闭</button><button class="btn" data-act="check-update">重试</button></div>');}finally{b.disabled=false;}break;
    case 'apply-update':b.disabled=true;await api.applyUpdate(reviewedUpdate);closeModal();notify('更新已完成，请重新打开终端。');break;
    case 'save-url':{const url=new URL(val('image_url'));if(url.protocol!=='https:'||url.username||url.password)throw Error('BAD_IMAGE');await saveImage(url.href);closeModal();phone();break;}
    case 'clear-image':await saveImage(null);closeModal();phone();break;
  }
}catch(error){console.warn('[神豪终端界面]',error.message);const badField=setup?(error?.field||''):'';const stayInModal=!!error?.stayInModal;notify(error?.userMessage||errorText(error));b.disabled=false;if(setup){if(badField&&!stayInModal)closeModal();wizard();if(badField){setFieldError(badField,error?.codeKey||'');focusSetupField(badField);}}}}
// rc.41：轮盘关闭后让对应入口徽章轻弹一下（host 在关闭动画结束时发消息）。
window.addEventListener('message',e=>{
  const data=e?.data;
  if(data?.channel==='CJ_SHENGHAO_IMPRINT_V1'&&data.type==='IMPRINT_CLOSED'){lastSignature='';phone();return;}
  // rc.52：TOY·LINK 独立宽屏关闭 / 前往商城
  if(data?.channel==='CJ_SHENGHAO_TOYLINK_V1'&&data.type==='TOYLINK_CLOSED'){lastSignature='';phone();return;}
  if(data?.channel==='CJ_SHENGHAO_TOYLINK_V1'&&data.type==='TOYLINK_OPEN_SHOP'){shopTab='permanent';shopModal();phone();return;}
  if(!data||data.channel!=='CJ_SHENGHAO_WHEEL_V1'||data.type!=='WHEEL_CLOSED')return;
  const el=document.querySelector(`[data-wheel-anchor="${data.wheelType||''}"]`);
  if(!el)return;el.classList.remove('bounce');void el.offsetWidth;el.classList.add('bounce');
});
document.addEventListener('click',actions);
  // rc.46：工坊输入实时预览（只改草稿 + 局部重绘舞台，不整页重渲，避免丢焦点）
  document.addEventListener('input',e=>{
    const t=e.target;
    if(!workshopUi)return;
    if(t?.dataset?.wsIns!==undefined){
      workshopUi.chokerDraft.inscription=String(t.value||'').slice(0,12);
      if(t.value!==workshopUi.chokerDraft.inscription)t.value=workshopUi.chokerDraft.inscription;
      const cnt=document.getElementById('insCount');
      if(cnt)cnt.textContent=fill(WHEEL_COPY.workshop.choker.insLimitHint,{len:workshopUi.chokerDraft.inscription.length});
      const svg=document.getElementById('chokerStageSvg');
      if(svg)svg.innerHTML=composeChoker({styleId:workshopUi.chokerDraft?.styleId||'obsidian_velvet',inscription:workshopUi.chokerDraft.inscription});
      const cap=document.getElementById('stageRightCap');
      if(cap)cap.textContent=workshopUi.chokerDraft.inscription?`刻字：“${workshopUi.chokerDraft.inscription}”`:'素面无字';
    }
  });
  document.addEventListener('change',e=>{if(e.target?.dataset?.wsFill!==undefined&&workshopUi)workshopUi.fillInput=!!e.target.checked;});
document.addEventListener('toggle',e=>{if(e.target.matches?.('details[data-mine-section]')){const key=e.target.dataset.mineSection==='assets'?'assets-closed':e.target.dataset.mineSection;e.target.open?mineExpanded.delete(key):mineExpanded.add(key);}requestAnimationFrame(syncBottomHeight);},true);
document.addEventListener('change',e=>{if(e.target.matches('[data-contact-preset-picker]')&&e.target.value){const id=e.target.value;e.target.value='';contactForm(id);}if(e.target.matches('[data-contact-preset-edit]')&&e.target.value)fillContactPreset(e.target.value);if(e.target.id==='pzn_who'||e.target.id==='ui_target')refreshUseDraft();});
$('modalOverlay').addEventListener('click',e=>{if(e.target===$('modalOverlay')&&!buildingProfile)closeModal();});
document.addEventListener('keydown',e=>{if(fieldOptionsUI.keydown(e))return;if(e.key==='Escape'){const modalOpen=$('modalOverlay').style.display==='flex';if(!buildingProfile)closeModal();closeFx();if(!modalOpen&&workshopOpen){closeWorkshop();}}if(e.key==='Tab'&&$('modalOverlay').style.display==='flex'){const nodes=[...$('modal').querySelectorAll('button,input,textarea,select,a')].filter(x=>!x.disabled);if(!nodes.length)return;const first=nodes[0],last=nodes.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}});
function receive(v){const keepForm=setup&&activeChat===v.chatKey&&!v.state&&!view?.state&&!!$('wizard');view=v;if(v.prefs?.displayDock==='bottom'&&typeof v.prefs.dockExpanded==='boolean')folded=!v.prefs.dockExpanded;if(activeChat!==v.chatKey||!draft){activeChat=v.chatKey;draftEdited=false;mineExpanded=new Set();draft=sanitizeLoadedDraft({...defaultDraft(),...(v.prefs.setupDraft||{}),city:'云澜市'});consumptionPage=0;step=v.prefs.setupStep||0;preview=false;seen=new Set(v.prefs.seen||[]);if(workshopOpen==='toylink'||workshopOpen==='toylink-lite'){workshopOpen=null;}detail=null;settings=false;hidden=false;binderOpen=false;binderFilter='all';expandedStacks=new Set();sceneSection=new Map();calendarOpen=false;calendarMonth='';selectedDate='';lastSignature='';imageCache={};closeModal();$('fx').classList.remove('show');}
  theme();const signature=JSON.stringify([v.state?.meta.revision,v.state?.meta.sourceAnchor,v.lineage,v.busy,v.setupProgress,v.error,v.pending,v.nativeReady,v.prefs.theme,v.prefs.phoneSize,v.prefs.fontSize,v.prefs.displayDock,v.prefs.randomAvatar,v.prefs.wheelFxQuality,v.prefs.cardFxQuality,v.notice]);
  if(signature===lastSignature)return;lastSignature=signature;
  // rc.29：回退楼层导致提现被退回奖池时，host 会挂一条一次性提示。
  if(v.notice){notify(v.notice);api?.clearNotice?.();}
  if(!v.state||!Object.values(v.state.notifications).some(n=>seen.has(n.notificationId))){$('fx').classList.remove('show');clearTimeout(fxTimer);}
  if(setup){if(keepForm)updateSetupConnection();else wizard();}else phone();}
function connect(){
  try{const next=window.parent.__CJ_SHENGHAO_V2__;
    if(next&&next!==api){unsubscribe?.();api=next;const incoming=api.read();
      if(setup&&draftEdited&&incoming.chatKey===activeChat&&!incoming.state)api.preferences({setupDraft:draft,setupStep:step});
      const localPrefs=draftStore?.read(activeChat)||{};
      if(setup&&typeof localPrefs.randomAvatar==='boolean'&&incoming.chatKey===activeChat&&!incoming.state&&incoming.prefs?.randomAvatar!==localPrefs.randomAvatar)api.preferences({randomAvatar:localPrefs.randomAvatar});
      lastSignature='';unsubscribe=api.subscribe(receive);
    }else if(!next){unsubscribe?.();unsubscribe=null;api=null;
      if(setup){const key=draftStore.chatKey();if(!view||key!==activeChat)receive({state:null,prefs:draftStore.read(key),chatKey:key,nativeReady:false,busy:false,error:''});else{view.nativeReady=false;view.busy=false;updateSetupConnection();}}
    }
  }catch{if(setup)updateSetupConnection();}
}
if(setup){const key=draftStore.chatKey();receive({state:null,prefs:draftStore.read(key),chatKey:key,nativeReady:false,busy:false,error:''});}
connect();
// 随机头像清单：远程优先，失败用构建内联的保底（测试期是内嵌 data URL）。
loadManifest({}).then((result)=>{avatarManifest=result.manifest;avatarBaseUrl=result.manifest?.baseUrl||'';if(avatarManifest){lastSignature='';if(view?.state)phone();}}).catch(()=>{});
const bridgeTimer=setInterval(connect,300);
const connectionTimer=setTimeout(()=>{connectionExpired=true;updateSetupConnection();},10000);
window.addEventListener('pagehide',()=>{unsubscribe?.();clearInterval(bridgeTimer);clearTimeout(connectionTimer);clearTimeout(toastTimer);clearTimeout(fxTimer);clearTimeout(dragCancel);});




