import adapter from '@sveltejs/adapter-static';
/* Static output only: the port replaces the static assets, never the Functions bundle. The register,
   the relay, the alerts and the gate stub stay exactly where they are. */
export default {
  kit: {
    adapter: adapter({ pages: 'build', assets: 'build', fallback: 'index.html', precompress: false, strict: false }),
    paths: { relative: false },
    prerender: { entries: [] },
  },
};
