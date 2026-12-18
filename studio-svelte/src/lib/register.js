/* One register read at a time, shared by every page that needs it.

   Register, Activity and the log all read the same two endpoints, and before this each page fetched its
   own copy on mount. What this shares is the request IN FLIGHT, not the answer: a second page mounting
   while the first read is still open joins it instead of opening another. Once a read settles it is
   dropped, so the next page reads again.

   That is deliberate. A cache of results would keep showing the last good read while the register was
   unreachable, and a register that silently shows yesterday's keys is worse than one that says it
   cannot reach the register. */
import { getState, getLog } from './api.js';

let statePending = null;
let logPending = null;

export function registerState() {
  if (!statePending) {
    statePending = getState().finally(() => { statePending = null; });
  }
  return statePending;
}

export function registerLog({ limit = 200 } = {}) {
  if (!logPending) {
    logPending = getLog(limit).finally(() => { logPending = null; });
  }
  return logPending;
}
