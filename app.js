'use strict';
const byId = id => document.getElementById(id);
const statusNames = ['Open', 'Upcoming', 'Check intake', 'Watchlist'];
const allBusinesses = 'All';
let data = [];
let business = allBusinesses;
let lockTimer;
const controls = ['search', 'status', 'category', 'order'];

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function fromBase64(value) {
  return Uint8Array.from(atob(value), character => character.charCodeAt(0));
}
async function decryptList(password, envelope) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey(
    {name:'PBKDF2', salt:fromBase64(envelope.salt), iterations:600000, hash:'SHA-256'},
    material, {name:'AES-GCM',length:256}, false, ['decrypt']
  );
  const clear = await crypto.subtle.decrypt(
    {name:'AES-GCM',iv:fromBase64(envelope.iv)}, key, fromBase64(envelope.data)
  );
  return JSON.parse(new TextDecoder().decode(clear));
}
function part(label, text) {
  const div = element('div');
  div.append(element('div', label, 'detail-label'), element('p', text));
  return div;
}
function makeEntry(grant) {
  const card = element('details', undefined, 'entry');
  const head = element('summary');
  const left = element('div');
  const top = element('div', undefined, 'rowtop');
  const state = element('span', grant.status, 'status ' + grant.status.toLowerCase().replace(' ', '-'));
  top.append(element('span', grant.name, 'rowname'),state);
  const audience = grant.business === 'Both' ? 'Both businesses' : grant.business;
  left.append(top,element('div',grant.sponsor + ' · ' + audience,'row-meta'));
  const right = element('div', undefined, 'rowright');
  const chevron = element('span', undefined, 'chev');
  chevron.setAttribute('aria-hidden','true');
  right.append(element('strong',grant.amount),chevron);
  head.append(left,right);
  const details = element('div', undefined,'details');
  details.append(part('How it fits',grant.fit),part('Eligibility',grant.eligibility),part('Timing · ' + grant.category,grant.timing));
  const footer = element('footer');
  const source = element('a','Visit sponsor','source');
  source.href=grant.url;
  source.target='_blank';
  source.rel='noopener noreferrer';
  source.setAttribute('aria-label','Visit sponsor for '+grant.name+' (opens in a new tab)');
  footer.append(source);
  details.append(footer);
  card.append(head,details);
  return card;
}
function populate(selector, values) {
  const select = byId(selector);
  select.length = 1;
  for (const value of values) select.append(new Option(value,value));
}
function selectBusiness(choice) {
  business = choice;
  for (const button of document.querySelectorAll('[data-biz]')) {
    button.setAttribute('aria-pressed',String(button.dataset.biz === choice));
  }
}
function reset() {
  byId('search').value='';
  byId('status').value='';
  byId('category').value='';
  byId('order').value='priority';
  selectBusiness(allBusinesses);
  render();
}
function render() {
  const query = byId('search').value.trim().toLowerCase();
  const currentStatus=byId('status').value;
  const category=byId('category').value;
  const order=byId('order').value;
  const matches = data.filter(g =>
    (business===allBusinesses || g.business===business || g.business==='Both') &&
    (!currentStatus || g.status===currentStatus) &&
    (!category || g.group===category) &&
    (!query || g.search.includes(query))
  );
  if (order==='alpha') matches.sort((a,b)=>a.name.localeCompare(b.name));
  if (order==='sponsor') matches.sort((a,b)=>a.sponsor.localeCompare(b.sponsor)||a.name.localeCompare(b.name));
  byId('reset').hidden=!(query || currentStatus || category || business!==allBusinesses || order!=='priority');
  byId('count').textContent=matches.length+' of '+data.length+' opportunities';
  byId('list').replaceChildren(...(matches.length?matches.map(makeEntry):[element('p','No matching grants. Try another search or clear the filters.','empty')]));
}
function showDesk(grants) {
  data = grants.map(g => ({...g,search:[g.name,g.sponsor,g.fit,g.eligibility,g.category,g.business,g.timing,g.amount].join(' ').toLowerCase()}));
  populate('status',statusNames.filter(name=>data.some(g=>g.status===name)));
  populate('category',[...new Set(data.map(g=>g.group))].sort());
  const metrics=[
    ['Potential opportunities',data.length],
    ['Open at review',data.filter(g=>g.status==='Open').length],
    ['Upcoming',data.filter(g=>g.status==='Upcoming').length],
    ['Watchlist / check intake',data.filter(g=>['Watchlist','Check intake'].includes(g.status)).length]
  ];
  byId('summary').replaceChildren(...metrics.map(([label,value])=>{
    const metric=element('div',undefined,'stat');
    metric.append(element('strong',String(value)),element('span',label));
    return metric;
  }));
  reset();
  byId('gate').hidden=true;
  byId('desk').hidden=false;
  byId('lock').hidden=false;
  byId('search').focus();
  lockTimer=setTimeout(lock,8*60*60*1000);
}
function lock() {
  clearTimeout(lockTimer);
  data=[];
  byId('desk').hidden=true;
  byId('lock').hidden=true;
  byId('list').replaceChildren();
  byId('summary').replaceChildren();
  byId('count').textContent='';
  byId('search').value='';
  populate('category',[]);
  populate('status',[]);
  byId('gate').hidden=false;
  byId('pass').value='';
  byId('error').textContent='';
  byId('pass').focus();
}
byId('unlock').addEventListener('submit',async event=>{
  event.preventDefault();
  const button=event.currentTarget.querySelector('button');
  const password=byId('pass').value;
  byId('pass').value='';
  button.disabled=true;
  button.textContent='Unlocking…';
  const feedback=byId('error');
  feedback.textContent='';
  try {
    const response=await fetch('./collection.json',{cache:'no-store',credentials:'omit'});
    if (!response.ok) throw new Error('unavailable');
    const grants=await decryptList(password,await response.json());
    showDesk(grants);
  } catch(error) {
    feedback.textContent=error.name==='OperationError'?'That password didn’t unlock the list. Try again.':'The grant list could not be loaded. Check your connection and use HTTPS.';
    byId('pass').focus();
  } finally {
    button.disabled=false;
    button.textContent='Unlock grant list';
  }
});
byId('lock').addEventListener('click',lock);
byId('reset').addEventListener('click',reset);
for (const id of controls) byId(id).addEventListener(id==='search'?'input':'change',render);
for (const button of document.querySelectorAll('[data-biz]')) button.addEventListener('click',()=>{
  selectBusiness(button.dataset.biz);
  render();
});
window.addEventListener('pagehide',()=>{if(data.length)lock();});
