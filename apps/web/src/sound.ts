const notes = {
  count: [380],
  go: [640, 840],
  key: [550, 780],
  gate: [480, 640, 960],
  pickup: [660, 890, 1100],
  used: [390, 720],
  switch: [310, 470, 615],
  slowed: [480, 240],
  shielded: [420, 840],
  win: [520, 660, 790, 1050],
  end: [440, 370, 294],
} as const

export type Cue = keyof typeof notes

export function createSound() {
  let context: AudioContext | undefined
  let master: GainNode | undefined
  let volume = 0.45
  let music = 0
  const melody = [196, 246.94, 293.66, 246.94, 174.61, 220, 261.63, 220]
  function tone(frequency: number, at: number, level: number, length: number) {
    if (!context || !master) return
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.frequency.value = frequency
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(level, at + 0.018)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length)
    oscillator.connect(gain).connect(master)
    oscillator.start(at)
    oscillator.stop(at + length + 0.01)
  }
  return {
    enable() {
      if (!window.AudioContext) return
      if (!context) {
        context = new AudioContext()
        master = context.createGain()
        master.gain.value = volume
        master.connect(context.destination)
      }
      if (context.state === 'suspended') void context.resume().catch(() => undefined)
    },
    volume(value: number) {
      volume = value
      if (master && context) master.gain.setTargetAtTime(value, context.currentTime, 0.015)
    },
    play(cue: Cue) {
      if (context?.state !== 'running' || volume <= 0) return
      const at = context.currentTime
      notes[cue].forEach((frequency, i) => tone(frequency, at + 0.075 * i, 0.23, 0.17))
    },
    musicStep() {
      if (context?.state !== 'running' || volume <= 0) return
      tone(melody[music % melody.length], context.currentTime, 0.13, 0.56)
      if (music % 4 === 0) tone(melody[music % melody.length] / 2, context.currentTime, 0.085, 0.85)
      music++
    },
    close() {
      if (context && context.state !== 'closed') void context.close().catch(() => undefined)
      context = undefined
      master = undefined
    },
  }
}
