const KEY = 'orchard-dispatch:sound';

export class GameAudio {
  #context;
  #bus;
  #muted = false;
  #lastPickup = -Infinity;

  constructor() {
    try { this.#muted = localStorage.getItem(KEY) === 'off'; } catch { /* storage unavailable */ }
  }
  get enabled() { return !this.#muted; }
  suspend() {
    if (this.#context?.state==='running') this.#context.suspend().catch(()=>{});
  }
  restore() {
    if (this.#context && !this.#muted) this.#context.resume().catch(()=>{});
  }

  unlock() {
    if (this.#muted) return;
    try {
      if (!this.#context) {
        const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
        if (!Audio) return;
        this.#context = new Audio();
        const compressor = this.#context.createDynamicsCompressor();
        compressor.threshold.value = -17;
        this.#bus = this.#context.createGain();
        this.#bus.gain.value = .64;
        this.#bus.connect(compressor);
        compressor.connect(this.#context.destination);
      }
      if (this.#context.state !== 'running') this.#context.resume().catch(()=>{});
    } catch { /* audio is optional */ }
  }
  toggle() {
    this.#muted = !this.#muted;
    if (this.#bus) this.#bus.gain.setTargetAtTime(this.#muted ? 0 : .64,this.#context.currentTime,.012);
    if (!this.#muted) this.unlock();
    try { localStorage.setItem(KEY,this.#muted ? 'off' : 'on'); } catch { /* storage unavailable */ }
  }
  dispatch(capacity) {
    const low = 82 - (capacity-4)*4;
    this.#tone('triangle',low,low*1.75,.20,.16);
    this.#tone('sine',low*2,low*2.18,.12,.07,.045);
  }
  pickup(load,capacity) {
    if (!this.#context || this.#muted || this.#context.state!=='running') return;
    const time=this.#context.currentTime;
    if (time-this.#lastPickup < .036) return;
    this.#lastPickup=time;
    const pitch=310 * 2 ** ((load-1)/19);
    this.#tone('sine',pitch,pitch*1.33,.09,.12);
    this.#tone('triangle',pitch*.5,pitch*.45,.07,.05);
    if (load === capacity) this.#tone('sine',pitch*1.67,pitch*1.67,.15,.095,.067);
  }
  #tone(shape,from,to,length,volume,delay=0) {
    const context=this.#context;
    if (!context || this.#muted || context.state==='closed') return;
    const start=context.currentTime+delay;
    const oscillator=context.createOscillator(), envelope=context.createGain();
    oscillator.type=shape;
    oscillator.frequency.setValueAtTime(from,start);
    oscillator.frequency.exponentialRampToValueAtTime(to,start+length*.6);
    envelope.gain.setValueAtTime(.0001,start);
    envelope.gain.exponentialRampToValueAtTime(volume,start+.013);
    envelope.gain.exponentialRampToValueAtTime(.0001,start+length);
    oscillator.connect(envelope);
    envelope.connect(this.#bus);
    oscillator.onended=()=>{ oscillator.disconnect(); envelope.disconnect(); };
    oscillator.start(start);
    oscillator.stop(start+length+.005);
  }
}
