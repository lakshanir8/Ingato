import * as universal from '../entries/pages/_layout.js';

export const index = 0;
let component_cache;
export const component = async () => component_cache ??= (await import('../entries/pages/_layout.svelte.js')).default;
export { universal };
export const universal_id = "src/routes/+layout.js";
export const imports = ["_app/immutable/nodes/0.CfcSJucE.js","_app/immutable/chunks/disclose-version.BDH-ecUV.js","_app/immutable/chunks/effects.CjnZ6e3h.js","_app/immutable/chunks/legacy.D6xrgguf.js","_app/immutable/chunks/render.ClfCJFuZ.js","_app/immutable/chunks/api.BIyhhFin.js","_app/immutable/chunks/attributes.C1gXj9gq.js","_app/immutable/chunks/class.Bvena8yX.js","_app/immutable/chunks/lifecycle.CIKOhu0V.js","_app/immutable/chunks/store.BKMJQgpS.js","_app/immutable/chunks/index-client.C58YoxCK.js","_app/immutable/chunks/stores.CY7YgvOo.js","_app/immutable/chunks/entry.IaEts8rm.js"];
export const stylesheets = [];
export const fonts = [];
