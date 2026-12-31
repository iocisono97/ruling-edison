// The precise reason why a card can't be used, asked to the engine: it works for every card, with no list to maintain.
// In a throwaway copy of the duel, the card's own checks (condition, cost, target) are run one by one, noting each question they
// put to the engine ("is there a target?", "is there a free zone?"). An answer counts as a reason only when it is proven: with that
// answer turned into a yes, the check passes. If this can't be shown, nothing is said and the general explanation stays.
import { T } from './scenario.js';
import { LOCATION as L } from './engine.js';
import { Duel } from './duel.js';

const USABLE = 0x10 | 0x40 | 0x80 | 0x100 | 0x200 | 0x400, TRIGGER = 0x80 | 0x200, FREE = 1002;
// When a card activates, by engine event: [said of any card, said of the card itself (single effects)]
const WHEN = {
  1011: ['una carta viene bandita', 'questa carta viene bandita'], 1012: ['una carta viene aggiunta alla mano', 'questa carta viene aggiunta alla mano'],
  1014: ['una carta viene mandata al Cimitero', 'questa carta viene mandata al Cimitero'], 1015: ['una carta lascia il Terreno', 'questa carta lascia il Terreno'],
  1016: ['un mostro cambia posizione', 'questa carta cambia posizione'], 1017: ['un mostro viene offerto come Tributo', 'questa carta viene offerta come Tributo'],
  1018: ['una carta viene scartata', 'questa carta viene scartata'], 1027: ['viene attivata una carta o un effetto'], 1029: ['una carta viene distrutta', 'questa carta viene distrutta'],
  1100: ['un mostro viene Evocato Normalmente', 'questa carta viene Evocata Normalmente'], 1101: ['un mostro viene Evocato per Scoperta', 'questa carta viene Evocata per Scoperta'],
  1102: ['un mostro viene Evocato Specialmente', 'questa carta viene Evocata Specialmente'], 1103: ['un mostro sta per essere Evocato Normalmente'],
  1104: ['un mostro sta per essere Evocato per Scoperta'], 1105: ['un mostro sta per essere Evocato Specialmente'],
  1110: ['un giocatore pesca'], 1111: ['un giocatore subisce danni'], 1130: ['un mostro dichiara un attacco', 'questa carta dichiara un attacco'],
  1131: ['un mostro viene scelto come bersaglio di un attacco', 'questa carta viene scelta come bersaglio di un attacco'],
  1139: ['un mostro ne distrugge un altro in battaglia', 'questa carta distrugge un mostro in battaglia'],
  1140: ['un mostro viene distrutto in battaglia', 'questa carta viene distrutta in battaglia'],
  1143: ['un mostro infligge danno da combattimento', 'questa carta infligge danno da combattimento'],
};

const lua = (e, loc, seq, code, who, only) => `
local c=Duel.GetFieldCard(${e},${loc},${seq})
if not c or (c:GetOriginalCode()~=${code} and c:GetCode()~=${code}) then return end
local tp=${who}
local say=function(...) local t={...} for i=1,#t do t[i]=tostring(t[i]) end Debug.Message("DX|"..table.concat(t,"|")) end
local now_effect=nil
local function list(g) local t={} for tc in aux.Next(g) do t[#t+1]=tc end return t end
local function left_out(ex,tc) return ex and ((type(ex)=="Card" and ex==tc) or (type(ex)=="Group" and ex:IsContains(tc))) end
local depth,idx,force,log,trace=0,0,{},{},nil
local function wrap(T,n,yes,mine)
  local orig=T[n] if type(orig)~="function" then return end
  T[n]=function(...)
    if trace and T==Card then local r=orig(...) if not r then trace[#trace+1]={n,(select(2,...))} end return r end
    if depth>0 or (mine and (select(1,...))~=c) then return orig(...) end
    idx=idx+1 local k=idx
    if force[k] then return yes end
    depth=depth+1 local r=table.pack(orig(...)) depth=depth-1
    log[#log+1]={k=k,n=n,a=table.pack(...),v=r[1],bad=(not r[1]) or (type(r[1])=="number" and r[1]<=0)}
    return table.unpack(r,1,r.n)
  end
end
-- Lua's own version of "is there a target": the engine's reads the effect being activated, and here there is none.
local function targets(f,p,s,o,min,ex,...)
  local n=0
  for _,tc in ipairs(list(Duel.GetFieldGroup(p,s,o))) do if not left_out(ex,tc) and tc:IsCanBeEffectTarget(now_effect) and (not f or f(tc,...)) then n=n+1 end end
  return n>=min
end
Duel.IsExistingTarget=targets
for _,n in ipairs{"IsExistingTarget","IsExistingMatchingCard","CheckReleaseGroupCost","CheckReleaseGroup","IsPlayerCanDraw","CheckLPCost","IsPlayerCanDiscardDeckAsCost","IsPlayerCanDiscardDeck","IsPlayerCanSpecialSummonMonster","IsCanRemoveCounter","IsTurnPlayer"} do wrap(Duel,n,true) end
for _,n in ipairs{"GetLocationCount","GetMZoneCount","GetFieldGroupCount"} do wrap(Duel,n,60) end
for _,n in ipairs{"IsAttackPos","IsDefensePos","IsReleasable","IsAbleToGraveAsCost","IsAbleToRemoveAsCost","IsAbleToDeckAsCost","IsDiscardable","IsAbleToHandAsCost","IsCanRemoveCounter","IsCanBeSpecialSummoned"} do wrap(Card,n,true,true) end
for _,n in ipairs{"IsLevelBelow","IsLevelAbove","IsLevel","IsRace","IsAttribute","IsSetCard","IsCode","IsType","IsMonster","IsSpell","IsTrap","IsSpellTrap","IsAttackBelow","IsAttackAbove","IsDefenseBelow","IsDefenseAbove","IsFaceup","IsFacedown","IsAttackPos","IsDefensePos","IsCanBeSpecialSummoned","IsAbleToHand","IsAbleToDeck","IsAbleToGrave","IsAbleToRemove","IsCanBeEffectTarget","IsCanTurnSet"} do
  local cur=Card[n] if type(cur)=="function" then Card[n]=function(...) if not trace then return cur(...) end local t=trace trace=nil local r=cur(...) trace=t if not r then t[#t+1]={n,(select(2,...))} end return r end end
end
local function fails(x,e,pool)
  -- which cards of the pool don't fit the filter of an "is there a card" question, and for which single requirement
  local f,ex=x.a[1],x.a[6] local extra=table.pack(table.unpack(x.a,7,math.max(x.a.n,7)))
  local good,bad=nil,{}
  for _,tc in ipairs(list(pool)) do
    if not left_out(ex,tc) then
      trace={} depth=1 local ok,r=true,true
      if f then ok,r=pcall(f,tc,table.unpack(extra,1,extra.n)) end
      local t=trace trace=nil depth=0
      if ok and r and x.n=="IsExistingTarget" and not tc:IsLocation(LOCATION_HAND) and not tc:IsCanBeEffectTarget(e) then r=false t={{"IsCanBeEffectTarget"}} end
      if ok and r then good=good or tc elseif ok then bad[#bad+1]={tc,#t==1 and t[1] or nil} end
    end
  end
  return good,bad
end
local function main()
for ei,e in ipairs({c:GetOwnEffects()}) do
 now_effect=e
 local ty,code,range=e:GetType(),e:GetCode(),e:GetRange()
 local act=(ty&0x10)~=0
 if (ty&${USABLE})~=0 and (ty&${only})~=0 and (act or (range&${loc | (loc === L.SZONE && seq === 5 ? L.FZONE : 0)})~=0 or ((ty&0x1)~=0 and (ty&${TRIGGER})~=0)) then
  local ev,res,eg,ep,evv,re,r,rp=code
  local now=true
  if code~=${FREE} and code~=0 then
    if code>=0x1000 and code<0x2000 then now=Duel.GetCurrentPhase()==code-0x1000
    else local t=table.pack(pcall(Duel.CheckEvent,code,true)) now=t[1] and t[2] if now then eg,ep,evv,re,r,rp=t[3],t[4],t[5],t[6],t[7],t[8] end end
  end
  say("effect",ei,ty,code,now and 1 or 0)
  if now then
   local okc,left=pcall(e.CheckCountLimit,e,tp)
   if okc and not left then say("limit",ei) end
   local cost=e:GetCost()
   local hand=false
   for _,stage in ipairs{"condition","cost","target"} do
    local fn=({condition=e:GetCondition(),cost=cost,target=e:GetTarget()})[stage]
    if fn then
     force={}
     local function go(f)
       if stage=="target" and cost then depth=1 pcall(cost,e,tp,eg,ep,evv,re,r,rp,0) end
       force=f idx=0 log={} depth=0
       local ok,v=pcall(fn,e,tp,eg,ep,evv,re,r,rp,0) depth=0
       return ok and v and true or false,ok
     end
     local pass,ok=go({})
     local first=log
     if stage=="cost" then for _,x in ipairs(log) do if x.n:match("^IsExisting") and x.a[3]==LOCATION_HAND then hand=true end end end
     if not pass then
      local f,found,solved={}, {},false
      for _=1,8 do
        local x=nil for i=#log,1,-1 do if log[i].bad and not f[log[i].k] then x=log[i] break end end
        -- no plain "no": then maybe a count that is too low
        if not x then for i=#log,1,-1 do if type(log[i].v)=="number" and not f[log[i].k] then x=log[i] break end end end
        if not x or not ok then break end
        f[x.k]=true found[#found+1]=x
        pass,ok=go(f) if pass then solved=true break end
      end
      -- an "or": another single answer would do too, so there is no one reason to give
      if solved then for _,x in ipairs(first) do if x.bad and not f[x.k] and go({[x.k]=true}) then solved=false end end end
      -- drop answers that didn't matter
      if solved then for i=#found,1,-1 do f[found[i].k]=nil if go(f) then table.remove(found,i) else f[found[i].k]=true end end end
      force={}
      if not solved then say("unknown",ei,stage) else
       for _,x in ipairs(found) do
        local a=x.a
        if x.n=="IsExistingTarget" or x.n=="IsExistingMatchingCard" then
          local s,o=a[3],a[4] if a[2]~=tp then s,o=o,s end
          local g=Duel.GetFieldGroup(tp,s,o)
          local good,bad=fails(x,e,g)
          local spare=0
          if stage=="target" and hand and s==LOCATION_GRAVE and a[5]==1 then local h=fails(x,e,Duel.GetFieldGroup(tp,LOCATION_HAND,0)) if h then spare=h:GetCode() end end
          say("exist",ei,stage,x.n=="IsExistingTarget" and 1 or 0,s,o,a[5],#g,spare)
          for _,b in ipairs(bad) do local p=b[2] or {"",0} say("bad",b[1]:GetCode(),b[1]:GetLocation(),b[1]:IsFacedown() and 1 or 0,b[1]:IsControler(tp) and 1 or 0,p[1],type(p[2])=="number" and math.floor(p[2]) or 0) end
        elseif x.n=="GetLocationCount" or x.n=="GetMZoneCount" then say("zone",ei,stage,a[1]==tp and 1 or 0,x.n=="GetMZoneCount" and 4 or a[2],x.v)
        elseif x.n=="GetFieldGroupCount" then local s,o=a[2],a[3] if a[1]~=tp then s,o=o,s end say("none",ei,stage,s,o,x.v)
        elseif x.n=="CheckReleaseGroupCost" or x.n=="CheckReleaseGroup" then say("tribute",ei,stage,type(a[3])=="number" and a[3] or 1)
        elseif x.n=="IsTurnPlayer" then say("turn",ei,stage,a[1]==tp and 1 or 0)
        elseif (x.n:match("^IsPlayerCanD") or x.n=="CheckLPCost") then say(x.n,ei,stage,a[1]==tp and 1 or 0,a[2] or 1,Duel.GetFieldGroupCount(a[1],LOCATION_DECK,0),Duel.GetLP(a[1]))
        else say("self",ei,stage,x.n) end
       end
      end
     end
    end
   end
  end
 end
end
end
-- The checks run inside the condition of a dummy effect, so that the engine has a current effect as in a real activation.
local d=Effect.CreateEffect(c)
d:SetType(EFFECT_TYPE_FIELD+EFFECT_TYPE_CONTINUOUS) d:SetCode(EVENT_FREE_CHAIN)
d:SetCondition(function() local ok,err=pcall(main) if ok then say("done") end return false end)
d:IsActivatable(tp)`;

const PHASE = { 0x01: 'nella Draw Phase', 0x02: 'nella Standby Phase', 0x80: 'nella Battle Phase, alla fine', 0x200: 'nella End Phase' };
const LOCS = [[0x02, 'nella tua mano', 'nella mano avversaria', 'nelle mani dei giocatori'], [0x01, 'nel tuo Deck', 'nel Deck avversario', 'nei Deck'],
  [0x0c, 'sul tuo Terreno', 'sul Terreno avversario', 'sul Terreno'], [0x04, 'tra i tuoi mostri sul Terreno', 'tra i mostri dell\'avversario sul Terreno', 'tra i mostri sul Terreno'],
  [0x08, 'nella tua Zona Magie/Trappole', 'nella Zona Magie/Trappole avversaria', 'nelle Zone Magie/Trappole'], [0x10, 'nel tuo Cimitero', 'nel Cimitero avversario', 'nei Cimiteri'],
  [0x20, 'tra le tue carte bandite', 'tra le carte bandite dell\'avversario', 'tra le carte bandite'], [0x40, 'nel tuo Extra Deck', 'nell\'Extra Deck avversario', 'negli Extra Deck']];
const join = (a, w = 'e') => (a.length > 1 ? `${a.slice(0, -1).join(', ')} ${w} ${a[a.length - 1]}` : a[0] || '');
const GROUPS = [[[1100, 1101, 1102], ['un mostro viene Evocato', 'questa carta viene Evocata']], [[1103, 1104, 1105], ['un mostro sta per essere Evocato']]];
const cap = (t) => t[0].toUpperCase() + t.slice(1);
function where(s, o) {
  const out = [];
  let left = s, right = o;
  for (const [m, mine, his, both] of LOCS) {
    const a = (left & m) === m, b = (right & m) === m;
    if (a) left &= ~m; if (b) right &= ~m;
    if (a || b) out.push(a && b ? both : a ? mine : his);
  }
  return join(out, 'o');
}
const bits = (db, mask, base) => { const out = []; for (let i = 0; i < 32; i++) if (Math.floor(mask / 2 ** i) % 2) out.push(db.strings.system[base + i]); return join(out, 'o'); };
// Requirements that another card's effect may be changing: then that card is the reason, if there is one.
const SOFT = /^Is(Able|Can|Releas|Discard)/;
function misfit(db, c, pred, n, faceDown) {
  if (faceDown) return null;
  switch (pred) {
    case 'IsLevelBelow': return !c.level ? 'non ha un Livello' : `il suo Livello (${c.level}) è troppo alto, al massimo può essere ${n}`;
    case 'IsLevelAbove': return `il suo Livello (${c.level}) è troppo basso, deve essere almeno ${n}`;
    case 'IsLevel': return `è di Livello ${c.level}, serve il Livello ${n}`;
    case 'IsRace': return `non è di Tipo ${bits(db, n, 1020)}`;
    case 'IsAttribute': return `non è ${bits(db, n, 1010)}`;
    case 'IsMonster': return 'non è un mostro';
    case 'IsSpell': return 'non è una Magia';
    case 'IsTrap': return 'non è una Trappola';
    case 'IsSpellTrap': return 'non è una Magia o Trappola';
    case 'IsType': return n === T.MONSTER ? 'non è un mostro' : n === T.SPELL ? 'non è una Magia' : n === T.TRAP ? 'non è una Trappola' : n === T.TUNER ? 'non è un Tuner' : n === T.NORMAL ? 'non è un Mostro Normale' : n === T.EFFECT ? 'non è un Mostro con Effetto' : null;
    case 'IsAttackBelow': return `il suo ATK è troppo alto, al massimo può essere ${n}`;
    case 'IsAttackAbove': return `il suo ATK è troppo basso, deve essere almeno ${n}`;
    case 'IsDefenseBelow': return `la sua DEF è troppo alta, al massimo può essere ${n}`;
    case 'IsDefenseAbove': return `la sua DEF è troppo bassa, deve essere almeno ${n}`;
    case 'IsFacedown': return 'è scoperta';
    case 'IsAttackPos': return 'non è in Posizione di Attacco';
    case 'IsDefensePos': return 'non è in Posizione di Difesa';
    case 'IsSetCard': return 'non è della serie richiesta';
    case 'IsCanBeSpecialSummoned': return 'non si può Evocare Specialmente in questo modo';
    case 'IsCanBeEffectTarget': return 'non può essere scelta come bersaglio';
    default: return null;
  }
}

function word(db, code, name, x, bad, board, me) {
  const [kind, , stage] = x, n = (i) => Number(x[i]);
  if (kind === 'limit') return { rule: 'Una volta per turno', text: `Hai già usato questo effetto di ${name} in questo turno.` };
  if (kind === 'exist') {
    // Effects that banish from the Graveyard also look at the field, for "Spirit Elimination": here it is only noise.
    const zone = (m) => (m === (L.MZONE | L.GRAVE) && /SpElimFilter/.test(db.script(`c${code}.lua`) || '') ? L.GRAVE : m);
    const s = zone(n(4)), o = zone(n(5)), min = n(6), place = where(s, o), target = n(3) === 1, spare = n(8);
    if (!place) return null;
    const what = target ? (min > 1 ? `${min} bersagli validi` : 'un bersaglio valido') : min > 1 ? `${min} carte che rispettino il testo` : 'una carta adatta';
    let text = `${cap(place)} non ${min > 1 ? 'ci sono' : 'c\'è'} ${what}${stage === 'cost' ? ' per pagare il costo' : ''}.`;
    const empty = (n(7) === 0 || (s !== n(4) || o !== n(5)) && !(s && board[me].grave.length) && !(o && board[1 - me].grave.length)) && !((s | o) & (L.DECK | L.EXTRA));
    const mons = (s | o) === L.MZONE;
    if (empty) text = `${cap(mons ? where(s * 3, o * 3) : place)} non c'è ${mons ? 'nessun mostro' : 'nessuna carta'}${stage === 'cost' ? ' per pagare il costo' : ''}.`;
    if (stage === 'cost' && s === L.HAND && !o && !n(7)) text = 'La tua mano è vuota, quindi non puoi pagare il costo.';
    // Cards that are there but don't fit. The Deck, and what is face-down or in the opponent's hand, are not listed.
    const why = new Map();
    let covered = false;
    if (min === 1) for (const [, c, loc, down, mine, pred, arg] of bad) {
      if (down === '1' && ['IsFaceup', 'IsCanTurnSet'].includes(pred)) covered = true;
      if ([L.DECK, L.EXTRA].includes(+loc) || !((s | o) & loc) || (+c === code && loc & 0x0c) || (mine === '0' && (down === '1' || +loc === L.HAND)) || (+loc === L.HAND && stage !== 'cost')) continue;
      const w = misfit(db, db.get(+c) || {}, pred, +arg, down === '1');
      if (w) why.set(db.name(+c), w);
    }
    const list = [...why].slice(0, 3).map(([c, w]) => `${c} non va bene: ${w}.`);
    if (covered) list.push('I mostri coperti non vanno bene.');
    if (list.length) text += ` ${list.join(' ')}`;
    if (spare) text += ` ${target ? 'Il bersaglio' : 'La carta'} deve esserci già prima di attivare: non basta avere ${db.name(spare)} in mano da scartare come costo.`;
    if (!o && (s === L.DECK || s === L.EXTRA)) text += ` Se nella scena vuoi aver${min > 1 ? 'le, aggiungile' : 'la, aggiungila'} ${s === L.DECK ? 'al Deck' : 'all\'Extra Deck'}.`;
    return { rule: stage === 'cost' ? 'Costo' : target ? 'Bersaglio' : 'Requisito', text, soft: bad.some((b) => SOFT.test(b[5]) || !b[5]) };
  }
  const who = n(3) === 1, side = board[who ? me : 1 - me];
  if (kind === 'zone') {
    const zones = n(4) === L.MZONE ? side.monsters : side.st, full = zones.every(Boolean);
    return { rule: 'Zone', soft: !full && !(n(5) > 0 && n(5) === zones.filter((z) => !z).length), text: n(5) > 0 ? `${who ? 'Hai' : 'L\'avversario ha'} solo ${n(5)} Zon${n(5) > 1 ? 'e' : 'a'} ${n(4) === L.MZONE ? 'Mostro' : 'Magie/Trappole'} liber${n(5) > 1 ? 'e' : 'a'}: ne servono di più.` : full ? `${who ? 'Le tue' : 'Le'} Zone ${n(4) === L.MZONE ? 'Mostro' : 'Magie/Trappole'} ${who ? '' : 'avversarie '}sono tutte occupate: non c'è posto.` : `Non ci sono abbastanza Zone ${n(4) === L.MZONE ? 'Mostro' : 'Magie/Trappole'} utilizzabili.` };
  }
  if (kind === 'none') { const p = where(n(3), n(4)); return p ? { rule: n(3) === L.DECK && !n(4) ? 'Deck' : 'Requisito', text: n(5) > 0 ? `${cap(p)} ci sono troppo poche carte (${n(5)}).` : `${cap(p)} non ci sono carte.` } : null; }
  if (kind === 'tribute') return { rule: 'Costo', soft: true, text: n(3) > 1 ? `Per il costo servono ${n(3)} mostri adatti da offrire come Tributo, e non li hai.` : 'Non hai un mostro adatto da offrire come Tributo per il costo.' };
  if (kind === 'turn') return { rule: 'Turno', text: `Si può usare solo nel ${who ? 'tuo turno' : 'turno avversario'}.` };
  if (kind === 'CheckLPCost') return { rule: 'Costo', soft: n(6) > n(4), text: `Il costo è di ${n(4)} Life Point e ne hai ${n(6)}: in Edison un costo non può portarti a 0.` };
  if (/^IsPlayerCanD/.test(kind)) {
    if (n(5) >= n(4)) return null;
    const verb = kind === 'IsPlayerCanDraw' ? 'pescare' : 'mandare al Cimitero dal Deck';
    return { rule: stage === 'cost' ? 'Costo' : 'Deck', text: `${who ? 'Dovresti' : 'L\'avversario dovrebbe'} ${verb} ${n(4)} cart${n(4) > 1 ? 'e' : 'a'}, ma nel${who ? ' tuo Deck' : ' suo Deck'} ${n(5) === 1 ? 'ce n\'è solo 1' : n(5) ? `ce ne sono solo ${n(5)}` : 'non ce ne sono'}.` };
  }
  if (kind === 'self') {
    const text = { IsAttackPos: `${name} deve essere in Posizione di Attacco.`, IsDefensePos: `${name} deve essere in Posizione di Difesa.` }[x[3]];
    return text ? { rule: 'Posizione', text } : null;
  }
  return null;
}

// Returns [{text, rule, soft}]: soft means that another card may be behind it. Empty when nothing can be proven.
export function diagnose(duel, db, ref, code) {
  const e = (ref.player + duel.scene.turn) % 2, board = duel.board(), name = db.name(code);
  const type = db.get(code)?.type || 0, info = ref.loc === L.SZONE ? board[ref.player].st[ref.seq] : null;
  const card = !(type & T.MONSTER) && (ref.loc === L.HAND || (info && info.pos & 0xa)); // activating the card itself, not an effect of it
  if (ref.loc === L.MZONE && board[ref.player].monsters[ref.seq]?.pos & 0xa) return [{ rule: 'Posizione', text: `${name} è coperto: finché non viene scoperto non può usare i suoi effetti.` }];
  if (card && ref.loc === L.HAND && !(type & T.FIELD) && board[ref.player].st.every(Boolean)) return [{ rule: 'Zone', text: `Le tue Zone Magie/Trappole sono tutte occupate: non c'è posto per attivare ${name}.` }];
  const main = duel.ui(duel.turnPlayer) === ref.player && [0x04, 0x100].includes(duel.phase) && !duel.chain.length;
  let copy = null, lines;
  try {
    copy = new Duel(duel.host, db, duel.scene, duel.responses);
    lines = copy.ask_lua(lua(e, ref.loc, ref.seq, code, e, card ? 0x10 : 0x5c0 | 0x200)).filter((l) => l.startsWith('DX|')).map((l) => l.slice(3).trim().split('|'));
  } catch { return []; } finally { if (copy) copy.close(); }
  if (!lines.some((l) => l[0] === 'done')) return [];
  const effects = [];
  let last = null;
  for (const l of lines) {
    if (l[0] === 'done') break;
    if (l[0] === 'effect') effects.push({ type: +l[2], code: +l[3], now: l[4] === '1' && (main || !(l[2] & 0x40)), found: [], unknown: false });
    else if (l[0] === 'bad') last?.bad.push(l);
    else if (l[0] === 'unknown') effects.at(-1).unknown = true;
    else effects.at(-1).found.push(last = { x: l, bad: [] });
  }
  const live = effects.filter((x) => x.now), late = effects.filter((x) => !x.now);
  const out = [];
  if (live.length) {
    // Each way to use the card must be explained: a silent one could be the one the player means.
    const said = live.map((x) => (x.unknown || !x.found.length ? null : x.found.map((f) => word(db, code, name, f.x, f.bad, board, ref.player))));
    if (said.some((r) => !r || r.some((w) => !w))) return [];
    // Two ways to say that the Deck is too small: one is enough.
    said.forEach((r, i) => { said[i] = r.filter((w, k) => r.findIndex((y) => y.text === w.text) === k && (w.rule !== 'Deck' || r.findIndex((y) => y.rule === 'Deck') === k)); });
    const sets = [...new Map(said.map((r) => [JSON.stringify(r), r])).values()];
    sets.forEach((r, i) => r.forEach((w) => out.push({ ...w, text: sets.length > 1 ? `${i ? 'Un altro effetto' : 'Un effetto'}: ${w.text}` : w.text })));
    return out;
  }
  if (!late.length) {
    // The card has no effect to activate from here, whatever happens. A Special Summon from the hand is not an effect: say nothing then.
    if (!(type & T.MONSTER) || ![L.MZONE, L.HAND].includes(ref.loc) || /EFFECT_SPSUMMON_PROC|AddProcedure|AddSpecialSummonProcedure/.test(ref.loc === L.HAND ? db.script(`c${code}.lua`) || '' : '')) return [];
    return [{ rule: 'Testo della carta', text: ref.loc === L.HAND ? `${name} non ha effetti da attivare dalla mano.` : `${name} non ha effetti da attivare sul Terreno: se ne ha, sono continui oppure valgono in altre zone.` }];
  }
  if (late.every((x) => x.type & 0x40)) return [{ rule: 'Velocità degli effetti', text: `L'effetto di ${name} è di velocità 1: si usa solo nella tua Main Phase, a catena vuota.` }];
  const when = [];
  for (const x of late) {
    const g = GROUPS.find(([codes]) => codes.includes(x.code) && codes.every((c) => late.some((y) => y.code === c && (y.type & 0x1) === (x.type & 0x1))));
    const w = x.type & 0x40 ? null : x.code >= 0x1000 && x.code < 0x2000 ? PHASE[x.code - 0x1000] : (g ? g[1] : WHEN[x.code])?.[x.type & 0x1 ? 1 : 0];
    if (!w) return [];
    if (!when.includes(w)) when.push(w);
  }
  const times = join(when.map((w) => (w.startsWith('nella ') ? w : `quando ${w}`)), 'o'), one = late.length === 1, tail = when.every((w) => w.startsWith('nella ')) ? 'adesso non ci siete' : 'adesso non è il momento';
  return [{ rule: 'Momento', text: `${card ? `${name} si può attivare` : `${one ? 'L\'effetto' : 'Gli effetti'} di ${name} si ${one ? 'attiva' : 'attivano'}`} solo ${times}, e ${tail}.` }];
}
