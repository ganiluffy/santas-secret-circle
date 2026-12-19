// Synthesised Christmas band, no audio files: celesta melody, piano chords, bass, sleigh bells, reverb.
// All carols are traditional and public domain: Jingle Bells (Pierpont, 1857),
// We Wish You a Merry Christmas (trad. English), Deck the Halls (trad. Welsh).

const SEMI: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
const hz = (n: string) => { // 'F#4' → Hz
  const semi = SEMI[n[0]] + (n[1] === '#' ? 1 : 0), oct = +n[n.length - 1]
  return 440 * 2 ** ((semi + (oct + 1) * 12 - 69) / 12)
}

// Chord = bass note + three piano notes.
const CH: Record<string, string> = {
  C: 'C3 E4 G4 C5', F: 'F3 F4 A4 C5', G: 'G2 D4 G4 B4', G7: 'G2 F4 G4 B4', D: 'D3 D4 F#4 A4',
  D7: 'D3 C4 F#4 A4', A7: 'A2 C#4 E4 G4', B7: 'B2 D#4 F#4 A4', Em: 'E3 E4 G4 B4',
}

type Song = { beat: number; meter: number; pickup?: string; bars: string[]; chords: string[] }
const song = (beat: number, meter: number, melody: string, chords: string, pickup?: string): Song =>
  ({ beat, meter, pickup, bars: melody.split('|'), chords: chords.split(' ') })

// Notes are NAME[:beats], one bar per '|'.
const JINGLE = song(0.3, 4,
  'E5 E5 E5:2|E5 E5 E5:2|E5 G5 C5:1.5 D5:.5|E5:4|F5 F5 F5:1.5 F5:.5|F5 E5 E5 E5:.5 E5:.5|E5 D5 D5 E5|D5:2 G5:2|' +
  'E5 E5 E5:2|E5 E5 E5:2|E5 G5 C5:1.5 D5:.5|E5:4|F5 F5 F5 F5|F5 E5 E5 E5:.5 E5:.5|G5 G5 F5 D5|C5:4',
  'C C C C F C D7 G7 C C C C F C G7 C')
const WISH = song(0.36, 3,
  'G5 G5:.5 A5:.5 G5:.5 F#5:.5|E5 E5 E5|A5 A5:.5 B5:.5 A5:.5 G5:.5|F#5 D5 D5|' +
  'B5 B5:.5 C6:.5 B5:.5 A5:.5|G5 E5 D5:.5 D5:.5|E5 A5 F#5|G5:3',
  'G C A7 D B7 Em D7 G', 'D5')
const DECK_A = 'G5:1.5 F5:.5 E5 D5|C5 D5 E5 C5|D5:.5 E5:.5 F5:.5 D5:.5 E5:1.5 D5:.5|C5 B4 C5:2|'
const DECK = song(0.38, 4,
  DECK_A + DECK_A + 'D5:1.5 E5:.5 F5 D5|E5:1.5 F5:.5 G5 D5|E5:.5 F#5:.5 G5 A5:.5 B5:.5 C6|B5 A5 G5:2|' +
  'G5:1.5 F5:.5 E5 D5|C5 D5 E5 C5|A5:.5 A5:.5 A5:.5 A5:.5 G5:1.5 F5:.5|E5 D5 C5:2',
  'C C G7 C C C G7 C G7 C D G C C F C')
const SONGS = [JINGLE, WISH, DECK]

let ctx: AudioContext | null = null
// 'playback' asks for bigger audio buffers: a touch more latency, far fewer crackles on phones.
const ac = () => (ctx ??= new AudioContext({ latencyHint: 'playback' }))
const running = () => ctx?.state === 'running'

let noise: AudioBuffer | null = null
function noiseBuf(seconds: number, channels: number, shape: (i: number, n: number) => number) {
  const c = ac(), n = Math.round(c.sampleRate * seconds), b = c.createBuffer(channels, n, c.sampleRate)
  for (let ch = 0; ch < channels; ch++) {
    const d = b.getChannelData(ch)
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * shape(i, n)
  }
  return b
}

// One shared mixer: every channel → compressor → speakers, plus a single light reverb send.
let mix: { dry: AudioNode; verb: AudioNode } | null = null
function channel(vol: number) {
  const c = ac()
  if (!mix) {
    const comp = c.createDynamicsCompressor(), verb = c.createConvolver(), wet = c.createGain()
    verb.buffer = noiseBuf(1.6, 2, (i, n) => (1 - i / n) ** 3); wet.gain.value = 0.25
    verb.connect(wet).connect(comp); comp.connect(c.destination)
    mix = { dry: comp, verb }
  }
  const g = c.createGain()
  g.gain.value = vol
  g.connect(mix.dry); g.connect(mix.verb)
  return g
}

function tone(type: OscillatorType, f: number, t: number, len: number, vol: number, out: AudioNode, to?: number) {
  const c = ac(), o = c.createOscillator(), g = c.createGain()
  o.type = type
  o.frequency.setValueAtTime(f, t)
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + len)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01)
  g.gain.exponentialRampToValueAtTime(0.0001, t + len)
  o.connect(g).connect(out); o.start(t); o.stop(t + len + 0.05)
}

const celesta = (f: number, t: number, d: number, out: AudioNode, v = 0.16) => {
  tone('sine', f, t, Math.min(2, d + 0.8), v, out); tone('sine', f * 2, t, 0.3, v * 0.25, out)
}
const piano = (f: number, t: number, d: number, out: AudioNode) => tone('triangle', f, t, d + 0.25, 0.035, out)
const bass = (f: number, t: number, d: number, out: AudioNode) => tone('triangle', f, t, d, 0.16, out)
function sleighBells(t: number, accent: number, out: AudioNode) {
  const c = ac(), s = c.createBufferSource(), hp = c.createBiquadFilter(), g = c.createGain()
  noise ??= noiseBuf(1, 1, () => 1)
  s.buffer = noise; hp.type = 'highpass'; hp.frequency.value = 7000
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(0.05 * accent, t + 0.005)
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12)
  s.connect(hp).connect(g).connect(out); s.start(t, Math.random() * 0.8, 0.14)
}

/** Every sound in `nBars` of a song as [time, play] events; returns the song length in seconds. */
type Emit = (t: number, play: () => void) => void
function perform(s: Song, out: AudioNode, at: number, emit: Emit, nBars = s.bars.length) {
  const b = s.beat
  const melody = (bar: string, t: number) => {
    for (const tok of bar.trim().split(/\s+/)) {
      const [n, d = '1'] = tok.split(':'), when = t, len = +d * b
      emit(when, () => celesta(hz(n), when, len, out)); t += len
    }
  }
  let start = at
  if (s.pickup) { melody(s.pickup, start); start += b }
  for (let i = 0; i < nBars; i++) {
    const t = start + i * s.meter * b, [root, ...keys] = CH[s.chords[i]].split(' '), last = i === nBars - 1
    melody(s.bars[i], t)
    if (last) { emit(t, () => { bass(hz(root), t, s.meter * b + 1, out); for (const k of keys) piano(hz(k), t, s.meter * b, out) }); continue }
    emit(t, () => bass(hz(root), t, (s.meter === 4 ? 2 : s.meter) * b, out))
    if (s.meter === 4) emit(t + 2 * b, () => bass(hz(root) * 1.5, t + 2 * b, 2 * b, out)) // the fifth on beat 3
    for (let k = 1; k < s.meter; k += s.meter === 4 ? 2 : 1) { const w = t + k * b; emit(w, () => { for (const n of keys) piano(hz(n), w, 0.9 * b, out) }) }
    for (let k = 0; k < s.meter * 2; k++) { const w = t + (k * b) / 2; emit(w, () => sleighBells(w, k % 2 ? 0.5 : 1, out)) }
  }
  return start - at + nBars * s.meter * b
}
const now = () => ac().currentTime + 0.05

// ── Background music: songs back to back, built ~1.5 s ahead in small slices so playback never stutters.
const KEY = 'ssc:sound'
export const soundOn = () => localStorage.getItem(KEY) !== 'off' // on unless the person switched it off

let musicBus: GainNode | null = null, pumpTimer: ReturnType<typeof setInterval> | undefined
let queue: [number, () => void][] = [], songEnd = 0, next = 0
function pump() {
  const t = ac().currentTime
  if (!queue.length && t > songEnd - 2) { // line up the next song, 2.5 s after this one
    const start = Math.max(t + 0.2, songEnd + 2.5)
    songEnd = start + perform(SONGS[next++ % SONGS.length], musicBus!, start, (w, f) => queue.push([w, f]))
    queue.sort((a, b) => a[0] - b[0])
  }
  while (queue.length && queue[0][0] < t + 1.5) queue.shift()![1]()
}
function startMusic() {
  if (musicBus) return // already playing: never restart mid-song
  musicBus = channel(0.45)
  queue = []; songEnd = 0
  pump(); pumpTimer = setInterval(pump, 250)
}
function stopMusic() {
  clearInterval(pumpTimer); queue = []
  if (!musicBus) return
  const g = musicBus
  g.gain.setTargetAtTime(0, ac().currentTime, 0.15) // gentle fade instead of a click
  setTimeout(() => g.disconnect(), 1200)
  musicBus = null
}

export function setSound(on: boolean) {
  localStorage.setItem(KEY, on ? 'on' : 'off')
  if (on) { ac().resume(); startMusic() } else stopMusic()
}

// Browsers only allow sound after the person interacts, so start on the first tap/key anywhere.
// (On phones a tap only counts when the finger lifts, hence pointerup/touchend.)
const UNLOCK = ['pointerup', 'touchend', 'keydown', 'click'] as const
function unlock() {
  if (!soundOn()) return
  ac().resume().then(() => {
    if (!running() || !soundOn()) return // e.g. their first tap was the bell, to switch music off
    startMusic()
    for (const e of UNLOCK) removeEventListener(e, unlock, true)
  })
}
for (const e of UNLOCK) addEventListener(e, unlock, true)

// Pause everything while the app is in the background; carry on exactly where it was on return.
document.addEventListener('visibilitychange', () => {
  if (!ctx) return
  if (document.hidden) ctx.suspend(); else if (soundOn()) ctx.resume()
})

// ── Sound effects (skipped until audio is unlocked, so nothing piles up and plays all at once).
let fxBus: GainNode | null = null
const fx = () => (fxBus ??= channel(0.9))
const live = () => soundOn() && running()

/** "Jingle bells, jingle bells, jingle all the way" with the band, for big moments. */
export const jingle = () => { if (live()) perform(JINGLE, fx(), now(), (_, f) => f(), 4) }
/** Two-note ding for incoming chat messages. */
export const chime = () => { if (live()) { const t = now(); celesta(hz('G6'), t, 0.2, fx(), 0.1); celesta(hz('E6'), t + 0.15, 0.4, fx(), 0.1) } }

let lastTinkle = 0
/** A soft random note when you touch the snow. */
export function tinkle() {
  if (!live() || performance.now() - lastTinkle < 90) return
  lastTinkle = performance.now()
  celesta(hz(['C6', 'D6', 'E6', 'G6', 'A6', 'C7'][Math.floor(Math.random() * 6)]), now(), 0.3, fx(), 0.06)
}

/** Sound track for Santa dropping a gift: rope zip, falling whistle, bump, sparkle. */
export function dropSound() {
  if (!live()) return
  const t = now(), o = fx()
  tone('sine', 900, t + 0.25, 0.8, 0.025, o, 450)
  tone('sine', 1500, t + 1.5, 0.85, 0.04, o, 350)
  tone('sine', 170, t + 2.35, 0.3, 0.3, o, 50)
  ;['C6', 'E6', 'G6', 'C7'].forEach((n, i) => celesta(hz(n), t + 3.4 + i * 0.07, 0.3, o, 0.08))
}
