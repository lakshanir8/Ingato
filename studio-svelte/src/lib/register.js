/* One register read for the whole session, shared by every page that needs it.

   Register, Activity and the log all read the same two endpoints. Before this, each page fetched its
   own copy on mount, so moving between them read the register three times. A cache also means a page
   that mounts twice does not double a request.

   A failed read is NOT cached: the promise is dropped on rejection so the next page tries again. That
   keeps the unreachable state honest - it lasts until someone asks again, not for the whole session. */
import { getState, getLog } from './api.js';

let statePromise = null;
let logPromise = null;

export function registerState({ fresh = false } = {}) {
  if (fresh || !statePromise) {
    statePromise = getState().catch(err => { statePromise = null; throw err; });
  }
  return statePromise;
}

export function registerLog({ limit = 200, fresh = false } = {}) {
  if (fresh || !logPromise) {
    logPromise = getLog(limit).catch(err => { logPromise = null; throw err; });
  }
  return logPromise;
}

/* After a write, the next read must see it. */
export function forget() {
  statePromise = null;
  logPromise = null;
}
