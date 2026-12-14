import { promisify } from 'node:util'
import { gzip } from 'node:zlib'
import { encodeReplay } from './replays'
import type { ReplayArchive } from './replays'
import type { TournamentStore } from './tournament-store'

const compress = promisify(gzip)
const pause = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds))

/**
 * Stores replays outside the simulation loop. Frames arrive already serialized, compression runs on
 * the libuv thread pool and only the small INSERT touches the main thread. Writes are serialized so
 * replays of one match reach SQLite in the order the games ended.
 */
export class ReplayWriter {
  private tail: Promise<void> = Promise.resolve()
  private waiting = 0

  constructor(
    private readonly store: Pick<TournamentStore, 'insertReplay'>,
    private readonly log: (message: string) => void = (message) => process.stderr.write(message + '\n'),
    private readonly retryMs = 500,
  ) {}

  /** Replays queued or being written. */
  get pending() { return this.waiting }

  enqueue(archive: ReplayArchive) {
    this.waiting++
    this.tail = this.tail
      .then(() => this.write(archive))
      .catch(() => this.log(`Không lưu được bản phát lại ${archive.view.id} của trận ${archive.view.matchId}.`))
      .finally(() => { this.waiting-- })
  }

  /** Resolves once every replay queued so far has been stored or given up on. */
  flush() { return this.tail }

  private async write(archive: ReplayArchive) {
    const encoded = encodeReplay(archive)
    const [payload, trace] = await Promise.all([compress(encoded.payload), compress(encoded.trace)])
    for (let attempt = 1; ; attempt++) {
      try {
        this.store.insertReplay(archive.view, payload, trace)
        return
      } catch (error) {
        if (attempt >= 3) throw error
        await pause(this.retryMs * attempt)
      }
    }
  }
}
