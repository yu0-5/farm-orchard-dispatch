export const SAVE_KEY = 'orchard-dispatch:v3';
const BACKUP = SAVE_KEY + ':backup';

function decode(raw) {
  try {
    const profile=JSON.parse(raw);
    if (profile?.saves && typeof profile.saves==='object' && !Array.isArray(profile.saves)) {
      // An incomplete prompt must not prevent access to otherwise valid levels.
      const valid=c=>typeof c?.id==='string' && c.local?.state?.level===c.id &&
        c.remote?.state?.level===c.id && profile.saves[c.id]?.state?.level===c.id;
      if (!valid(profile.conflict)) delete profile.conflict;
      if (!Array.isArray(profile.pendingConflicts)) delete profile.pendingConflicts;
      else profile.pendingConflicts=profile.pendingConflicts.filter(valid);
      return profile;
    }
  } catch { /* fall back to the previous checkpoint */ }
  return null;
}

// Session epochs identify animation callbacks, not separate player decisions.
const signature = entry => JSON.stringify(entry,(key,value)=>key==='epoch' ? undefined : value);
const same = (a,b) => a===b || signature(a)===signature(b);
const fresh = entry => entry?.state?.seq===0 && !entry.state.bonusUsed &&
  !entry.state.swapUsed && !entry.queue?.length && entry.state.result==='playing';

export class ProgressStore {
  #storage;
  #unread = false;
  #dirty = new Map();
  #base = {};
  #fallback;
  #invalid = false;
  profile = { saves:{} };
  recovered = false;
  restoreId = null;
  conflict = null;

  constructor(storage = () => globalThis.localStorage) {
    this.#storage = storage;
    try {
      const disk=storage();
      const raw=disk.getItem(SAVE_KEY);
      const current=decode(raw);
      this.#fallback=decode(disk.getItem(BACKUP));
      this.profile=current ?? this.#fallback ?? this.profile;
      this.recovered=!current && (raw!==null || Boolean(this.#fallback));
      this.#base=this.profile.saves;
      this.conflict=this.profile.conflict ?? null;
    } catch { this.#unread=true; }
  }

  backup(id) {
    this.#invalid=true;
    return this.#fallback?.saves[id];
  }

  save(id,state,queue,{passive=false}={}) {
    this.restoreId=null;
    if (this.conflict) return false;
    const entry={state,queue:[...queue]};
    this.profile={...this.profile,level:id,saves:{...this.profile.saves,[id]:entry}};
    // A temporary new board is not a player's request to reset their game.
    if (!this.#unread || !fresh(entry)) this.#dirty.set(id,entry);
    else this.#dirty.delete(id);
    return this.#commit(id,passive);
  }

  resolve(choice) {
    if (!this.conflict || !['local','remote'].includes(choice)) return false;
    return this.#commit(this.conflict.id,false,choice);
  }

  #commit(id,passive,choice) {
    try {
      const storage=this.#storage();
      const raw=storage.getItem(SAVE_KEY);
      const primary=decode(raw);
      const disk=primary ?? decode(storage.getItem(BACKUP)) ?? {saves:{}};
      const next={...disk,saves:{...disk.saves}};
      let restoreId=null;
      let conflict=disk.conflict ?? null;
      const pending=[...(disk.pendingConflicts ?? [])];
      if (choice) {
        // A second tab may have resolved this choice while the dialog was open.
        if (conflict && same(conflict,this.conflict) && same(disk.saves[id],conflict.remote)) {
          next.saves[id]=conflict[choice];
          next.alternates={...disk.alternates,[id]:conflict[choice==='local'?'remote':'local']};
          conflict=pending.shift() ?? null;
        }
        this.#dirty.delete(id);
        restoreId=id;
      }
      if (this.#unread && !this.#dirty.size && disk.saves[disk.level]) {
        restoreId=disk.level;
      } else if (this.#unread && !this.#dirty.size) {
        this.#dirty.set(id,this.profile.saves[id]);
      }
      if (!choice) {
        for (const [key,local] of this.#dirty) {
          if (conflict?.id===key || pending.some(pair=>pair.id===key)) continue;
          const base=this.#base[key], remote=disk.saves[key];
          if (remote && !same(remote,base) && !same(remote,local)) {
            if (same(local,base) || (!base && fresh(local))) {
              if (key===id) restoreId=id;
              continue;
            }
            if (base || !fresh(remote)) {
              // Preserve each conflicting pair, including other levels played offline.
              const pair={id:key,local,remote};
              if (conflict) pending.push(pair);
              else conflict=pair;
              continue;
            }
          }
          next.saves[key]=local;
        }
      }
      if (conflict) next.conflict=conflict;
      else delete next.conflict;
      if (pending.length) next.pendingConflicts=pending;
      else delete next.pendingConflicts;
      next.level=conflict?.id ?? restoreId ?? (passive && disk.level ? disk.level : id);
      const encoded=JSON.stringify(next);
      if (encoded!==raw) {
        storage.setItem(SAVE_KEY,encoded);
        if (storage.getItem(SAVE_KEY)!==encoded) return false;
        if (primary && !this.#invalid && !primary.conflict) {
          try {
            storage.setItem(BACKUP,raw);
            this.#fallback=primary;
          } catch { /* The verified primary is still usable. */ }
        }
      }
      this.#unread=false;
      this.#invalid=false;
      this.#base=next.saves;
      this.profile=next;
      this.conflict=conflict;
      this.restoreId=restoreId;
      this.#dirty.clear();
      return !conflict;
    } catch { return false; }
  }
}
