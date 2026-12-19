<script setup>
defineOptions({ name: "ViewerAside" })
	import { useRoute } from "vue-router";
	import FileTree from "@/components/FileTree.vue";
	import FileTable from "@/components/FileTable.vue";

	const route = useRoute()
</script>

<template>
  <Transition
    class="transition"
    mode="out-in"
  >
    <FileTree :key="route.name" v-if="['AMDT', 'AIP'].includes(route.name)" />
    <FileTable v-else-if="['SUPs', 'AICs', 'NOTAM'].includes(route.name)" />
  </Transition>
</template>

<style scoped>
	.v-enter-active,
	.v-leave-active {
		transition: opacity 0.1s ease;
	}

	.v-enter-from,
	.v-leave-to {
		opacity: 0;
	}

	.transition {
		width: 100%;
		min-width: 0;
	}

</style>
