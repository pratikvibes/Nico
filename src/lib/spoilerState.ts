/** Tap-to-reveal spoiler state.
 *  In-memory ONLY — refresh or reopen requires re-tap (matches request). */
const revealed = new Set<string>();

export const isSpoilerRevealed = (msgId: string) => revealed.has(msgId);
export const revealSpoiler = (msgId: string) => { revealed.add(msgId); };
export const hideSpoiler = (msgId: string) => { revealed.delete(msgId); };
