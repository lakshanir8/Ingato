
// this file is generated — do not edit it


/// <reference types="@sveltejs/kit" />

/**
 * Environment variables [loaded by Vite](https://vitejs.dev/guide/env-and-mode.html#env-files) from `.env` files and `process.env`. Like [`$env/dynamic/private`](https://svelte.dev/docs/kit/$env-dynamic-private), this module cannot be imported into client-side code. This module only includes variables that _do not_ begin with [`config.kit.env.publicPrefix`](https://svelte.dev/docs/kit/configuration#env) _and do_ start with [`config.kit.env.privatePrefix`](https://svelte.dev/docs/kit/configuration#env) (if configured).
 * 
 * _Unlike_ [`$env/dynamic/private`](https://svelte.dev/docs/kit/$env-dynamic-private), the values exported from this module are statically injected into your bundle at build time, enabling optimisations like dead code elimination.
 * 
 * ```ts
 * import { API_KEY } from '$env/static/private';
 * ```
 * 
 * Note that all environment variables referenced in your code should be declared (for example in an `.env` file), even if they don't have a value until the app is deployed:
 * 
 * ```
 * MY_FEATURE_FLAG=""
 * ```
 * 
 * You can override `.env` values from the command line like so:
 * 
 * ```bash
 * MY_FEATURE_FLAG="enabled" npm run dev
 * ```
 */
declare module '$env/static/private' {
	export const INSTINCT_OUTER_TOOL_USE_STARTED_AT: string;
	export const PIP_ROOT_USER_ACTION: string;
	export const PIP_DEFAULT_TIMEOUT: string;
	export const USER: string;
	export const npm_config_user_agent: string;
	export const PYTHONHASHSEED: string;
	export const MODAL_CONTAINER_ARGUMENTS_PATH: string;
	export const npm_node_execpath: string;
	export const OPENBLAS_NUM_THREADS: string;
	export const INSTINCT_OUTER_TOOL_USE_TIMEOUT_SECONDS: string;
	export const SHLVL: string;
	export const npm_config_noproxy: string;
	export const HOME: string;
	export const BLIS_NUM_THREADS: string;
	export const OLDPWD: string;
	export const npm_package_json: string;
	export const npm_config_userconfig: string;
	export const npm_config_local_prefix: string;
	export const MODAL_CLOUD_PROVIDER: string;
	export const MODAL_TASK_ID: string;
	export const COLOR: string;
	export const LOGNAME: string;
	export const PIP_DISABLE_PIP_VERSION_CHECK: string;
	export const _: string;
	export const npm_config_prefix: string;
	export const npm_config_npm_version: string;
	export const GIT_CONFIG_PARAMETERS: string;
	export const TERM: string;
	export const npm_config_cache: string;
	export const npm_config_node_gyp: string;
	export const PATH: string;
	export const MODAL_IMAGE_ID: string;
	export const DEBIAN_PRIORITY: string;
	export const NODE: string;
	export const npm_package_name: string;
	export const PIP_NO_CACHE_DIR: string;
	export const SOURCE_DATE_EPOCH: string;
	export const SSL_CERT_DIR: string;
	export const npm_lifecycle_script: string;
	export const INSTINCT_OUTER_TOOL_USE_ID: string;
	export const DEBIAN_FRONTEND: string;
	export const npm_lifecycle_event: string;
	export const BASH_ENV: string;
	export const npm_config_globalconfig: string;
	export const npm_config_init_module: string;
	export const PWD: string;
	export const npm_execpath: string;
	export const ORT_INTRA_OP_NUM_THREADS: string;
	export const MKL_NUM_THREADS: string;
	export const npm_config_global_prefix: string;
	export const UV_BREAK_SYSTEM_PACKAGES: string;
	export const PYTHONPATH: string;
	export const OMP_NUM_THREADS: string;
	export const npm_command: string;
	export const TZ: string;
	export const MODAL_SANDBOX_ID: string;
	export const ORT_INTER_OP_NUM_THREADS: string;
	export const MODAL_REGION: string;
	export const INIT_CWD: string;
	export const EDITOR: string;
	export const NODE_ENV: string;
}

/**
 * Similar to [`$env/static/private`](https://svelte.dev/docs/kit/$env-static-private), except that it only includes environment variables that begin with [`config.kit.env.publicPrefix`](https://svelte.dev/docs/kit/configuration#env) (which defaults to `PUBLIC_`), and can therefore safely be exposed to client-side code.
 * 
 * Values are replaced statically at build time.
 * 
 * ```ts
 * import { PUBLIC_BASE_URL } from '$env/static/public';
 * ```
 */
declare module '$env/static/public' {
	
}

/**
 * This module provides access to runtime environment variables, as defined by the platform you're running on. For example if you're using [`adapter-node`](https://github.com/sveltejs/kit/tree/main/packages/adapter-node) (or running [`vite preview`](https://svelte.dev/docs/kit/cli)), this is equivalent to `process.env`. This module only includes variables that _do not_ begin with [`config.kit.env.publicPrefix`](https://svelte.dev/docs/kit/configuration#env) _and do_ start with [`config.kit.env.privatePrefix`](https://svelte.dev/docs/kit/configuration#env) (if configured).
 * 
 * This module cannot be imported into client-side code.
 * 
 * Dynamic environment variables cannot be used during prerendering.
 * 
 * ```ts
 * import { env } from '$env/dynamic/private';
 * console.log(env.DEPLOYMENT_SPECIFIC_VARIABLE);
 * ```
 * 
 * > In `dev`, `$env/dynamic` always includes environment variables from `.env`. In `prod`, this behavior will depend on your adapter.
 */
declare module '$env/dynamic/private' {
	export const env: {
		INSTINCT_OUTER_TOOL_USE_STARTED_AT: string;
		PIP_ROOT_USER_ACTION: string;
		PIP_DEFAULT_TIMEOUT: string;
		USER: string;
		npm_config_user_agent: string;
		PYTHONHASHSEED: string;
		MODAL_CONTAINER_ARGUMENTS_PATH: string;
		npm_node_execpath: string;
		OPENBLAS_NUM_THREADS: string;
		INSTINCT_OUTER_TOOL_USE_TIMEOUT_SECONDS: string;
		SHLVL: string;
		npm_config_noproxy: string;
		HOME: string;
		BLIS_NUM_THREADS: string;
		OLDPWD: string;
		npm_package_json: string;
		npm_config_userconfig: string;
		npm_config_local_prefix: string;
		MODAL_CLOUD_PROVIDER: string;
		MODAL_TASK_ID: string;
		COLOR: string;
		LOGNAME: string;
		PIP_DISABLE_PIP_VERSION_CHECK: string;
		_: string;
		npm_config_prefix: string;
		npm_config_npm_version: string;
		GIT_CONFIG_PARAMETERS: string;
		TERM: string;
		npm_config_cache: string;
		npm_config_node_gyp: string;
		PATH: string;
		MODAL_IMAGE_ID: string;
		DEBIAN_PRIORITY: string;
		NODE: string;
		npm_package_name: string;
		PIP_NO_CACHE_DIR: string;
		SOURCE_DATE_EPOCH: string;
		SSL_CERT_DIR: string;
		npm_lifecycle_script: string;
		INSTINCT_OUTER_TOOL_USE_ID: string;
		DEBIAN_FRONTEND: string;
		npm_lifecycle_event: string;
		BASH_ENV: string;
		npm_config_globalconfig: string;
		npm_config_init_module: string;
		PWD: string;
		npm_execpath: string;
		ORT_INTRA_OP_NUM_THREADS: string;
		MKL_NUM_THREADS: string;
		npm_config_global_prefix: string;
		UV_BREAK_SYSTEM_PACKAGES: string;
		PYTHONPATH: string;
		OMP_NUM_THREADS: string;
		npm_command: string;
		TZ: string;
		MODAL_SANDBOX_ID: string;
		ORT_INTER_OP_NUM_THREADS: string;
		MODAL_REGION: string;
		INIT_CWD: string;
		EDITOR: string;
		NODE_ENV: string;
		[key: `PUBLIC_${string}`]: undefined;
		[key: `${string}`]: string | undefined;
	}
}

/**
 * Similar to [`$env/dynamic/private`](https://svelte.dev/docs/kit/$env-dynamic-private), but only includes variables that begin with [`config.kit.env.publicPrefix`](https://svelte.dev/docs/kit/configuration#env) (which defaults to `PUBLIC_`), and can therefore safely be exposed to client-side code.
 * 
 * Note that public dynamic environment variables must all be sent from the server to the client, causing larger network requests — when possible, use `$env/static/public` instead.
 * 
 * Dynamic environment variables cannot be used during prerendering.
 * 
 * ```ts
 * import { env } from '$env/dynamic/public';
 * console.log(env.PUBLIC_DEPLOYMENT_SPECIFIC_VARIABLE);
 * ```
 */
declare module '$env/dynamic/public' {
	export const env: {
		[key: `PUBLIC_${string}`]: string | undefined;
	}
}
