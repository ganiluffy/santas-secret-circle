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
const ac = () => (ctx ??= new AudioContext())

let noise: AudioBuffer | null = null, room: AudioBuffer | null = null
function noiseBuf(seconds: number, channels: number, shape: (i: number, n: number) => number) {
  const c = ac(), n = c.sampleRate * seconds, b = c.createBuffer(channels, n, c.sampleRate)
  for (let ch = 0; ch < channels; ch++) {
    const d = b.getChannelData(ch)
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * shape(i, n)
  }
  return b
}

/** A mixer channel with a little concert-hall reverb. */
function bus(vol: number) {
  const c = ac(), input = c.createGain(), verb = c.createConvolver(), wet = c.createGain(), comp = c.createDynamicsCompressor()
  room ??= noiseBuf(2.4, 2, (i, n) => (1 - i / n) ** 3)
  verb.buffer = room; wet.gain.value = 0.3; input.gain.value = vol
  input.connect(comp); input.connect(verb).connect(wet).connect(comp); comp.connect(c.destination)
  return input
}

function tone(type: OscillatorType, f: number, t: number, len: number, vol: number, out: AudioNode, to?: number) {
  const c = ac(), o = c.createOscillator(), g = c.createGain()
  o.type = type
  o.frequency.setValueAtTime(f, t)
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + len)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008)
  g.gain.exponentialRampToValueAtTime(0.0001, t + len)
  o.connect(g).connect(out); o.start(t); o.stop(t + len + 0.05)
}

const celesta = (f: number, t: number, d: number, out: AudioNode, v = 0.16) => {
  const len = Math.min(2.4, d + 0.9)
  tone('sine', f, t, len, v, out); tone('sine', f * 2, t, len * 0.5, v * 0.3, out); tone('sine', f * 4, t, 0.25, v * 0.12, out)
}
const piano = (f: number, t: number, d: number, out: AudioNode) => tone('triangle', f, t, d + 0.3, 0.035, out)
const bass = (f: number, t: number, d: number, out: AudioNode) => {
  tone('triangle', f, t, d, 0.13, out); tone('sine', f, t, d, 0.1, out)
}
function sleighBells(t: number, accent: number, out: AudioNode) {
  const c = ac(), s = c.createBufferSource(), hp = c.createBiquadFilter(), g = c.createGain()
  noise ??= noiseBuf(1, 1, () => 1)
  s.buffer = noise; hp.type = 'highpass'; hp.frequency.value = 7000
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(0.045 * accent, t + 0.005)
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13)
  s.connect(hp).connect(g).connect(out); s.start(t, Math.random() * 0.8, 0.15)
  for (let i = 0; i < 2; i++) tone('sine', 6000 + Math.random() * 4000, t, 0.08, 0.008 * accent, out) // the jingle shimmer
}

/** Plays `nBars` of a song with full band; returns its length in seconds. */
function perform(s: Song, out: AudioNode, at: number, nBars = s.bars.length) {
  const b = s.beat
  const melody = (bar: string, t: number) => {
    for (const tok of bar.trim().split(/\s+/)) { const [n, d = '1'] = tok.split(':'); celesta(hz(n), t, +d * b, out); t += +d * b }
  }
  let start = at
  if (s.pickup) { melody(s.pickup, start); start += b }
  for (let i = 0; i < nBars; i++) {
    const t = start + i * s.meter * b, [root, ...keys] = CH[s.chords[i]].split(' '), last = i === nBars - 1
    melody(s.bars[i], t)
    if (last) { bass(hz(root), t, s.meter * b + 1, out); for (const k of keys) piano(hz(k), t, s.meter * b, out); continue }
    bass(hz(root), t, (s.meter === 4 ? 2 : s.meter) * b, out)
    if (s.meter === 4) bass(hz(root) * 1.5, t + 2 * b, 2 * b, out) // the fifth on beat 3
    for (let k = 1; k < s.meter; k += s.meter === 4 ? 2 : 1) for (const n of keys) piano(hz(n), t + k * b, 0.9 * b, out)
    for (let k = 0; k < s.meter * 2; k++) sleighBells(t + (k * b) / 2, k % 2 ? 0.5 : 1, out)
  }
  return start - at + nBars * s.meter * b
}

const KEY = 'ssc:sound'
export const soundOn = () => localStorage.getItem(KEY) === 'on'

let fxBus: GainNode | null = null
const fx = () => (fxBus ??= bus(0.9))
const now = () => ac().currentTime + 0.05

let loop: ReturnType<typeof setTimeout> | undefined, musicBus: GainNode | null = null, next = 0
function music() {
  const len = perform(SONGS[next++ % SONGS.length], musicBus!, now())
  loop = setTimeout(music, (len + 2.5) * 1000)
}

export function setSound(on: boolean) {
  localStorage.setItem(KEY, on ? 'on' : 'off')
  clearTimeout(loop)
  if (musicBus) { // fade out whatever is already scheduled
    const g = musicBus
    g.gain.setTargetAtTime(0, ac().currentTime, 0.15)
    setTimeout(() => g.disconnect(), 1000)
    musicBus = null
  }
  if (on) { ac().resume(); musicBus = bus(0.45); music() }
}

/** "Jingle bells, jingle bells, jingle all the way" with the band, for big moments. */
export const jingle = () => { if (soundOn()) perform(JINGLE, fx(), now(), 4) }
/** Two-note ding for incoming chat messages. */
export const chime = () => { if (soundOn()) { const t = now(); celesta(hz('G6'), t, 0.2, fx(), 0.1); celesta(hz('E6'), t + 0.15, 0.4, fx(), 0.1) } }

let lastTinkle = 0
/** A soft random note when you touch the snow. */
export function tinkle() {
  if (!soundOn() || performance.now() - lastTinkle < 90) return
  lastTinkle = performance.now()
  celesta(hz(['C6', 'D6', 'E6', 'G6', 'A6', 'C7'][Math.floor(Math.random() * 6)]), now(), 0.3, fx(), 0.06)
}

/** Sound track for Santa dropping a gift: rope zip, falling whistle, bump, sparkle. */
export function dropSound() {
  if (!soundOn()) return
  const t = now(), o = fx()
  tone('sine', 900, t + 0.25, 0.8, 0.025, o, 450)
  tone('sine', 1500, t + 1.5, 0.85, 0.04, o, 350)
  tone('sine', 170, t + 2.35, 0.3, 0.3, o, 50)
  ;['C6', 'E6', 'G6', 'C7'].forEach((n, i) => celesta(hz(n), t + 3.4 + i * 0.07, 0.3, o, 0.08))
}
