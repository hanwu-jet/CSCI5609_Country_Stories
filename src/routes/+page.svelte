<script lang="ts">
	import { redirect } from '@sveltejs/kit';
	import { resolve } from '$app/paths';

	redirect(307, resolve('/explorer'));
</script>
