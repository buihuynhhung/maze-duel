import { useEffect, useState } from 'react'
import { secondsRemaining } from '@maze-duel/core'
import type { RoundFrame, Side } from '@maze-duel/core'
import { createSound } from './sound'

export function useGameAudio(lobby: boolean, frame: Omit<RoundFrame, 'fog'> | null, roundNumber: number, side: Side) {
  const [sound] = useState(createSound)
  const [muted, setMuted] = useState(false)
  const [volume, setVolume] = useState(45)
  const [seen] = useState(() => ({ frame: null as Omit<RoundFrame, 'fog'> | null, round: 0, event: 0 }))

  useEffect(() => {
    window.addEventListener('pointerdown', sound.enable)
    window.addEventListener('keydown', sound.enable)
    return () => {
      window.removeEventListener('pointerdown', sound.enable)
      window.removeEventListener('keydown', sound.enable)
      sound.close()
    }
  }, [sound])

  useEffect(() => {
    sound.volume(muted ? 0 : volume / 100)
  }, [muted, volume, sound])

  useEffect(() => {
    if (!lobby) return
    sound.musicStep()
    const music = window.setInterval(sound.musicStep, 650)
    return () => window.clearInterval(music)
  }, [lobby, sound])

  useEffect(() => {
    const previous = seen.round === roundNumber ? seen.frame : null
    if (!frame) {
      seen.frame = null
      return
    }
    if (!previous) seen.event = frame.events.at(-1)?.id ?? 0
    if (frame.phase === 'COUNTDOWN' && (previous?.phase !== 'COUNTDOWN' ||
      secondsRemaining(previous) !== secondsRemaining(frame))) sound.play('count')
    if (frame.phase === 'PLAYING' && previous?.phase === 'COUNTDOWN') sound.play('go')
    if (previous && frame.own.keys !== previous.own.keys) {
      sound.play('key')
      if (frame.own.keys === 7) sound.play('gate')
    }
    for (const event of frame.events) {
      if (event.id <= seen.event) continue
      if (event.kind === 'pickup' || event.kind === 'used' || event.kind === 'switch' ||
        event.kind === 'slowed' || event.kind === 'shielded') sound.play(event.kind)
      seen.event = event.id
    }
    if (frame.result && previous?.phase === 'PLAYING') sound.play(frame.result.winner === side ? 'win' : 'end')
    seen.frame = frame
    seen.round = roundNumber
  }, [frame, roundNumber, side, sound, seen])

  return { muted, setMuted, volume, setVolume }
}
