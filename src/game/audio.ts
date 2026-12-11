// Zero-asset audio: every SFX is synthesized with WebAudio, and the
// soundtrack is a chiptune scheduler playing "Korobeiniki" (public-domain
// Russian folk melody, the classic Tetris theme).

export interface AudioSettings {
  sound: boolean
  music: boolean
}

export type SfxName =
  | 'move' | 'rotate' | 'hold' | 'lock' | 'harddrop' | 'clear'
  | 'tspin' | 'combo' | 'perfect' | 'levelup' | 'gameover' | 'ui' | 'start'

type NoteName =
  | 'REST' | 'G3' | 'GS3' | 'A3' | 'B3' | 'C4' | 'D4' | 'E4' | 'F4' | 'FS4'
  | 'G4' | 'GS4' | 'A4' | 'B4' | 'C5' | 'CS5' | 'D5' | 'DS5' | 'E5' | 'F5'
  | 'FS5' | 'G5' | 'GS5' | 'A5'

const NOTE_FREQS: Record<NoteName, number> = {
  REST: 0,
  G3: 196.0, GS3: 207.65, A3: 220.0, B3: 246.94,
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, FS4: 369.99, G4: 392.0,
  GS4: 415.3, A4: 440.0, B4: 493.88,
  C5: 523.25, CS5: 554.37, D5: 587.33, DS5: 622.25, E5: 659.25, F5: 698.46,
  FS5: 739.99, G5: 783.99, GS5: 830.61, A5: 880.0,
}

/** [note, durationInBeats] — arrangement based on flutetunes.com/tunes.php?id=192 */
const MELODY: [NoteName, number][] = [
  ['E5',1],['B4',0.5],['C5',0.5],['D5',1],['C5',0.5],['B4',0.5],
  ['A4',1],['A4',0.5],['C5',0.5],['E5',1],['D5',0.5],['C5',0.5],
  ['B4',1.5],['C5',0.5],['D5',1],['E5',1],
  ['C5',1],['A4',1],['A4',2],['REST',1],
  ['REST',0.5],['D5',1],['F5',0.5],['A5',1],['G5',0.5],['F5',0.5],
  ['E5',1.5],['C5',0.5],['E5',1],['D5',0.5],['C5',0.5],
  ['B4',1],['B4',0.5],['C5',0.5],['D5',1],['E5',1],
  ['C5',1],['A4',1],['A4',2],['REST',1],
  // B section
  ['E5',2],['C5',2],
  ['D5',2],['B4',2],
  ['C5',2],['A4',2],
  ['GS4',2],['B4',1],['REST',1],
  ['E5',2],['C5',2],
  ['D5',2],['B4',2],
  ['C5',1],['E5',1],['A5',2],
  ['GS5',2],['REST',2],
]

// Bassline: one root per measure of the A section, pumped as eighths.
const BASS_ROOTS: NoteName[] = [
  'A3','A3','A3','A3', 'D4','C4','B3','A3',
  'A3','A3','E4','A3', 'D4','C4','B3','A3',
]

const TEMPO_BPM = 150
const BEAT_SEC = 60 / TEMPO_BPM

let ctx: AudioContext | null = null
let master: GainNode | null = null
let sfxBus: GainNode | null = null
let musicBus: GainNode | null = null
let noiseBuf: AudioBuffer | null = null

let settings: AudioSettings = { sound: true, music: true }
let musicTimer: number | null = null
let musicStopFn: (() => void) | null = null

export function initAudio(): void {
  if (ctx) {
    if (ctx.state === 'suspended') void ctx.resume()
    return
  }
  const AC: typeof AudioContext | undefined =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AC) return
  ctx = new AC()
  master = ctx.createGain()
  master.gain.value = 0.9
  master.connect(ctx.destination)
  sfxBus = ctx.createGain()
  sfxBus.gain.value = 0.5
  sfxBus.connect(master)
  musicBus = ctx.createGain()
  musicBus.gain.value = 0.16
  musicBus.connect(master)

  // Shared noise buffer for percussive SFX.
  const len = Math.floor(ctx.sampleRate * 0.5)
  noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate)
  const data = noiseBuf.getChannelData(0)
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1
}

export function setAudioSettings(next: Partial<AudioSettings>): void {
  settings = { ...settings, ...next }
  if (musicBus) musicBus.gain.value = settings.music ? 0.16 : 0
}

interface BlipOpts {
  freq?: number
  end?: number
  type?: OscillatorType
  dur?: number
  vol?: number
  at?: number
}

function env(gainNode: GainNode, t0: number, peak: number, attack: number, decay: number): void {
  const g = gainNode.gain
  g.setValueAtTime(0.0001, t0)
  g.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t0 + attack)
  g.exponentialRampToValueAtTime(0.0001, t0 + attack + decay)
}

function blip(opts: BlipOpts = {}): void {
  if (!ctx || !sfxBus) return
  const { freq = 440, type = 'square', dur = 0.08, vol = 0.5, at = 0 } = opts
  const end = opts.end ?? freq
  const t0 = ctx.currentTime + at
  const osc = ctx.createOscillator()
  const g = ctx.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, t0)
  if (end !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(end, 1), t0 + dur)
  env(g, t0, vol, 0.005, dur)
  osc.connect(g).connect(sfxBus)
  osc.start(t0)
  osc.stop(t0 + dur + 0.1)
}

interface NoiseOpts {
  dur?: number
  vol?: number
  at?: number
  hp?: number
}

function noise(opts: NoiseOpts = {}): void {
  if (!ctx || !sfxBus || !noiseBuf) return
  const { dur = 0.1, vol = 0.3, at = 0, hp = 800 } = opts
  const t0 = ctx.currentTime + at
  const src = ctx.createBufferSource()
  src.buffer = noiseBuf
  const filter = ctx.createBiquadFilter()
  filter.type = 'highpass'
  filter.frequency.value = hp
  const g = ctx.createGain()
  env(g, t0, vol, 0.003, dur)
  src.connect(filter).connect(g).connect(sfxBus)
  src.start(t0)
  src.stop(t0 + dur + 0.1)
}

interface ChordOpts {
  type?: OscillatorType
  dur?: number
  vol?: number
  spread?: number
}

function chord(freqs: number[], opts: ChordOpts = {}): void {
  const { type = 'square', dur = 0.3, vol = 0.25, spread = 0.03 } = opts
  freqs.forEach((f, i) =>
    blip({ freq: f, type, dur, vol: vol / Math.sqrt(freqs.length), at: i * spread }),
  )
}

export function play(name: SfxName, param = 0): void {
  if (!ctx || !settings.sound) return
  if (ctx.state === 'suspended') void ctx.resume()
  switch (name) {
    case 'move':
      blip({ freq: 220, end: 190, type: 'square', dur: 0.03, vol: 0.12 })
      break
    case 'rotate':
      blip({ freq: 330, end: 520, type: 'square', dur: 0.06, vol: 0.16 })
      break
    case 'hold':
      blip({ freq: 400, end: 800, type: 'triangle', dur: 0.12, vol: 0.3 })
      break
    case 'lock':
      blip({ freq: 140, end: 90, type: 'triangle', dur: 0.07, vol: 0.4 })
      noise({ dur: 0.04, vol: 0.12, hp: 2000 })
      break
    case 'harddrop':
      blip({ freq: 180, end: 55, type: 'sawtooth', dur: 0.12, vol: 0.4 })
      noise({ dur: 0.09, vol: 0.3, hp: 500 })
      break
    case 'clear': {
      // Rising arpeggio; more lines = more notes + brighter.
      const steps = [0, 4, 7, 12, 16, 19, 24]
      const count = Math.min(3 + param, steps.length)
      for (let i = 0; i < count; i++) {
        blip({
          freq: 440 * Math.pow(2, steps[i] / 12),
          type: 'square', dur: 0.09, vol: 0.22, at: i * 0.05,
        })
      }
      if (param >= 3) noise({ dur: 0.25, vol: 0.15, hp: 3000, at: 0.1 })
      break
    }
    case 'tspin':
      blip({ freq: 900, end: 200, type: 'sawtooth', dur: 0.25, vol: 0.2 })
      blip({ freq: 1350, end: 300, type: 'square', dur: 0.25, vol: 0.12, at: 0.02 })
      break
    case 'combo': {
      const f = 500 + Math.min(param, 12) * 70
      blip({ freq: f, end: f * 1.5, type: 'square', dur: 0.07, vol: 0.2 })
      break
    }
    case 'perfect':
      chord([523.25, 659.25, 783.99, 1046.5], { type: 'square', dur: 0.5, vol: 0.5, spread: 0.07 })
      noise({ dur: 0.5, vol: 0.12, hp: 4000 })
      break
    case 'levelup':
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) =>
        blip({ freq: f, type: 'square', dur: 0.1, vol: 0.25, at: i * 0.07 }),
      )
      break
    case 'gameover':
      blip({ freq: 440, end: 55, type: 'sawtooth', dur: 1.1, vol: 0.35 })
      blip({ freq: 220, end: 40, type: 'square', dur: 1.2, vol: 0.2, at: 0.1 })
      break
    case 'ui':
      blip({ freq: 660, end: 880, type: 'triangle', dur: 0.05, vol: 0.2 })
      break
    case 'start':
      chord([261.63, 329.63, 392.0, 523.25], { type: 'square', dur: 0.35, vol: 0.4 })
      break
    default:
      break
  }
}

// ----- Chiptune scheduler -----

export function startMusic(): void {
  if (!ctx || !musicBus || musicTimer !== null) return
  if (ctx.state === 'suspended') void ctx.resume()
  const audioCtx = ctx
  const bus = musicBus

  let melodyIndex = 0
  let melodyTime = audioCtx.currentTime + 0.1
  let bassIndex = 0
  let bassTime = audioCtx.currentTime + 0.1
  let stopped = false

  const LOOKAHEAD = 0.4
  const tick = (): void => {
    if (stopped) return
    while (melodyTime < audioCtx.currentTime + LOOKAHEAD) {
      const [note, beats] = MELODY[melodyIndex] as [NoteName, number]
      const dur = beats * BEAT_SEC
      const freq = NOTE_FREQS[note]
      if (freq) {
        for (const detune of [-7, 7]) {
          const osc = audioCtx.createOscillator()
          const g = audioCtx.createGain()
          osc.type = 'square'
          osc.frequency.value = freq
          osc.detune.value = detune
          const t0 = melodyTime
          const noteDur = dur * 0.92
          g.gain.setValueAtTime(0.0001, t0)
          g.gain.exponentialRampToValueAtTime(0.55, t0 + 0.012)
          g.gain.setValueAtTime(0.4, t0 + Math.max(noteDur - 0.06, 0.02))
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + noteDur)
          osc.connect(g).connect(bus)
          osc.start(t0)
          osc.stop(t0 + noteDur + 0.05)
        }
      }
      melodyTime += dur
      melodyIndex = (melodyIndex + 1) % MELODY.length
    }
    while (bassTime < audioCtx.currentTime + LOOKAHEAD) {
      const root = NOTE_FREQS[BASS_ROOTS[bassIndex % BASS_ROOTS.length] as NoteName] / 2
      for (let e = 0; e < 4; e++) {
        const t0 = bassTime + e * BEAT_SEC * 0.5
        const osc = audioCtx.createOscillator()
        const g = audioCtx.createGain()
        osc.type = 'triangle'
        osc.frequency.value = e % 2 === 0 ? root : root * 1.5
        g.gain.setValueAtTime(0.0001, t0)
        g.gain.exponentialRampToValueAtTime(0.7, t0 + 0.01)
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + BEAT_SEC * 0.45)
        osc.connect(g).connect(bus)
        osc.start(t0)
        osc.stop(t0 + BEAT_SEC * 0.5)
      }
      bassTime += BEAT_SEC * 2
      bassIndex++
    }
  }

  tick()
  musicTimer = window.setInterval(tick, 100)
  musicStopFn = () => {
    stopped = true
    if (musicTimer !== null) window.clearInterval(musicTimer)
    musicTimer = null
  }
}

export function stopMusic(): void {
  if (musicStopFn) musicStopFn()
  musicStopFn = null
}

export function syncMusic(shouldPlay: boolean): void {
  if (shouldPlay && settings.music) startMusic()
  else stopMusic()
}