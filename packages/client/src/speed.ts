// Speed buttons that react instantly: show the clicked speed straight away,
// then settle on whatever the server confirms (or undo it if refused).
export class SpeedControl {
  confirmed = 1;
  private pending: { speed: number; id: number; at: number } | null = null;
  private nextId = 1;

  /** The speed to highlight right now. */
  displayed(): number {
    return this.pending ? this.pending.speed : this.confirmed;
  }

  /** The player clicked a speed. Returns the request id to send with it. */
  click(speed: number, now: number): number {
    const id = this.nextId++;
    this.pending = { speed, id, at: now };
    return id;
  }

  /** The server answered. Returns an error message if the change was refused. */
  onReply(reply: { id?: number; ok: boolean; speed: number; error?: string }): string | null {
    this.confirmed = reply.speed;
    if (this.pending && reply.id === this.pending.id) this.pending = null;
    return reply.ok ? null : (reply.error ?? 'Speed change refused.');
  }

  /** A regular state update arrived. A request with no answer after 3 s is dropped. */
  onSnapshot(speed: number, now: number): void {
    this.confirmed = speed;
    if (this.pending && now - this.pending.at > 3000) this.pending = null;
  }
}
