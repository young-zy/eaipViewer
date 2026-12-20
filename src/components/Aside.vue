<script setup>
defineOptions({ name: "ViewerAside" })
	import { useRoute } from "vue-router";
	import FileTree from "@/components/FileTree.vue";
	import FileTable from "@/components/FileTable.vue";
	import { useCatalog } from "@/store/catalog.js"
	import { useSettingsStore } from "@/store/index.js"
	import { uiText } from "@/util/uiText.js"

	const route = useRoute()
	const catalog = useCatalog()
	const settings = useSettingsStore()
</script>

<template>
  <div class="catalog">
    <t-checkbox v-model="catalog.cachedOnly" class="cached-filter">
      {{ uiText[settings.currentLanguage].cachedOnly }}
    </t-checkbox>
    <Transition
      class="transition"
      mode="out-in"
    >
      <FileTree :key="route.name" v-if="['AMDT', 'AIP'].includes(route.name)" />
      <FileTable v-else-if="['SUPs', 'AICs', 'NOTAM'].includes(route.name)" />
    </Transition>
  </div>
</template>

<style scoped>
	.catalog { width: 100%; min-width: 0; }
	.cached-filter { height: 34px; padding-inline: 12px; }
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
