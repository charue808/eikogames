import devtoolsJson from 'vite-plugin-devtools-json';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [sveltekit(), devtoolsJson()],
	server: {
		// Allow tunnel hosts so phones can reach the dev server during testing
		allowedHosts: ['.trycloudflare.com', '.ngrok-free.app']
	}
});
