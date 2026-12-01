import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},

			// a static site (prerendered pages), published on GitHub Pages by the Pages workflow
			adapter: adapter({ fallback: '404.html' }),
			// GitHub Pages serves the site under /<repository>/; the Pages workflow sets BASE_PATH, locally it is empty
			paths: { base: (process.env.BASE_PATH ?? '') as '' | `/${string}` }
		})
	]
});
