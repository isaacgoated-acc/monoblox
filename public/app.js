const config=window.MONOBLOX_CONFIG||{};
const URL=config.supabaseUrl||'';
const KEY=config.supabasePublishableKey||'';
const db=URL&&KEY?window.supabase.createClient(URL,KEY):null;
let user=null;
const $=id=>document.getElementById(id);
const show=(id,visible)=>$(id).classList.toggle('hidden',!visible);
const pageCopy={
  home:['Discover','Find your next favorite experience.'],
  catalog:['Marketplace','Explore community-made avatar items and assets.'],
  avatar:['Avatar','Your character and outfits.'],
  friends:['Friends','People you connect with.'],
  messages:['Messages','Your conversations and inbox.'],
  groups:['Groups','Find your communities.'],
  premium:['Premium','Membership and benefits.'],
  settings:['Settings','Manage your account preferences.'],
  admin:['Admin','Administration area.']
};
function toast(message){
  $('toast').textContent=message;
  $('toast').classList.add('show');
  clearTimeout(toast.timer);
  toast.timer=setTimeout(()=>$('toast').classList.remove('show'),2600);
}
function esc(value){
  return String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
}
function closeMenus(){
  show('menu-drawer',false);
  show('menu-backdrop',false);
  show('account-menu',false);
  $('menu-toggle').setAttribute('aria-expanded','false');
  $('account-toggle').setAttribute('aria-expanded','false');
}
function openMenu(){
  if(!user){toast('Sign in to open your Monoblox menu.');return;}
  const opening=$('menu-drawer').classList.contains('hidden');
  closeMenus();
  if(opening){
    show('menu-drawer',true);
    show('menu-backdrop',true);
    $('menu-toggle').setAttribute('aria-expanded','true');
  }
}
function page(name){
  if(!pageCopy[name]||!user)return;
  document.querySelectorAll('.page').forEach(section=>section.classList.add('hidden'));
  $(name+'-page').classList.remove('hidden');
  $('page-title').textContent=pageCopy[name][0];
  $('page-subtitle').textContent=pageCopy[name][1];
  document.querySelectorAll('[data-page]').forEach(link=>link.classList.toggle('active',link.dataset.page===name));
  closeMenus();
}
function authMessage(message,bad=false){
  $('auth-message').textContent=message;
  $('auth-message').style.color=bad?'#ad493e':'#27835b';
}
async function enter(){
  if(!db){
    user=null;
    show('auth',true);
    show('app',false);
    authMessage('The site is missing its Supabase environment settings. Please check the Render service configuration.',true);
    return;
  }
  const {data,error}=await db.auth.getSession();
  if(error){authMessage(error.message,true);return;}
  user=data.session?.user||null;
  show('auth',!user);
  show('app',!!user);
  $('who').textContent=user?(user.user_metadata?.username||user.email||'Member'):'Guest';
  $('menu-username').textContent=$('who').textContent;
  $('account-avatar').textContent=(user?(user.user_metadata?.username||user.email||'M').slice(0,1):'M').toUpperCase();
  $('balance').textContent='0 monos';
  closeMenus();
  if(!user)return;
  const [profileResult,walletResult]=await Promise.all([
    db.from('monoblox_profiles').select('username,display_name').eq('id',user.id).maybeSingle(),
    db.from('monoblox_wallets').select('balance_monos').eq('user_id',user.id).maybeSingle()
  ]);
  const profile=profileResult.data;
  $('who').textContent=profile?.display_name||profile?.username||user.user_metadata?.username||user.email||'Member';
  $('menu-username').textContent=$('who').textContent;
  $('account-avatar').textContent=$('who').textContent.slice(0,1).toUpperCase();
  $('balance').textContent=Number(walletResult.data?.balance_monos||0).toLocaleString()+' monos';
  await loadGames();
  page('home');
}
async function authenticate(mode){
  if(!db){authMessage('The site is not connected to its database yet. Please try again later.',true);return;}
  const email=$('email').value.trim();
  const password=$('password').value;
  if(!email||!password){authMessage('Enter your email and password.',true);return;}
  try{
    if(mode==='in'){
      const {error}=await db.auth.signInWithPassword({email,password});
      if(error)throw error;
    }else{
      const username=$('username').value.trim();
      if(!/^[a-zA-Z0-9_]{3,20}$/.test(username))throw Error('Username must be 3–20 letters, numbers or underscores.');
      const {data,error}=await db.auth.signUp({email,password,options:{data:{username}}});
      if(error)throw error;
      if(!data.session){authMessage('Account created. Confirm your email, then sign in.');return;}
    }
    await enter();
  }catch(error){authMessage(error.message,true);}
}
async function loadGames(){
  const {data,error}=await db.from('monoblox_games').select('id,name,description,visits').eq('is_public',true).order('created_at',{ascending:false}).limit(30);
  if(error){$('games').innerHTML='<div class="empty">'+esc(error.message)+'</div>';return;}
  if(!data?.length){$('games').innerHTML='<div class="empty">No public experiences yet. Check back when creators publish their worlds.</div>';return;}
  $('games').innerHTML=data.map(game=>'<article class="game"><div class="thumb">MONOBLOX</div><div class="game-info"><h3>'+esc(game.name)+'</h3><p>'+esc(game.description||'Community experience')+'</p><small>'+Number(game.visits||0).toLocaleString()+' visits</small></div></article>').join('');
}
$('menu-toggle').addEventListener('click',openMenu);
$('menu-close').addEventListener('click',closeMenus);
$('menu-backdrop').addEventListener('click',closeMenus);
$('account-toggle').addEventListener('click',()=>{
  if(!user){toast('Sign in to view your account menu.');return;}
  const opening=$('account-menu').classList.contains('hidden');
  closeMenus();
  show('account-menu',opening);
  $('account-toggle').setAttribute('aria-expanded',String(opening));
});
document.querySelectorAll('[data-page]').forEach(link=>link.addEventListener('click',event=>{
  event.preventDefault();
  page(link.dataset.page);
}));
$('messages-shortcut').addEventListener('click',()=>page('messages'));
$('notifications-shortcut').addEventListener('click',()=>toast('Notifications are a placeholder right now.'));
$('help-shortcut').addEventListener('click',()=>toast('Help and support are coming soon.'));
$('search-form').addEventListener('submit',event=>{
  event.preventDefault();
  const query=$('site-search').value.trim();
  toast(query?'Search is a placeholder. Search results are not connected yet.':'Enter something to search for.');
});
$('badge-verified').addEventListener('click',()=>toast('Verified badge style preview only. No verification is being granted.'));
$('badge-premium').addEventListener('click',()=>toast('Premium badge style preview only. No membership is active.'));
$('badge-admin').addEventListener('click',()=>toast('ADMIN is a text-label preview. No admin access is being granted.'));
document.querySelectorAll('[data-placeholder]').forEach(button=>button.addEventListener('click',()=>toast(button.dataset.placeholder+' is a placeholder and is not connected yet.')));
$('signin').addEventListener('click',()=>authenticate('in'));
$('signup').addEventListener('click',()=>authenticate('up'));
$('logout').addEventListener('click',async()=>{
  const {error}=await db.auth.signOut();
  if(error){toast(error.message);return;}
  user=null;
  await enter();
});
if(db)db.auth.onAuthStateChange(()=>setTimeout(enter,0));
enter();
