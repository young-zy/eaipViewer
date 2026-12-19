<script setup>
	import { ref, watch, computed, nextTick } from "vue";
	import { useCatalog, documentInfo } from "@/store/catalog.js";
	import { useSettingsStore } from "@/store/index.js";
	import { uiText } from '@/util/uiText.js'
	import { useRoute, useRouter } from "vue-router";
	import { CaretDownSmallIcon, CaretRightSmallIcon, FilePdfIcon, Html5Icon } from "tdesign-icons-vue-next";
	import { SearchIcon } from 'tdesign-icons-vue-next';

	const filterStr = ref("");

	const catalog = useCatalog()
	const data = computed(() => catalog.data[route.name]?.rows ?? [])

	const settingsStore = useSettingsStore()
	const text = computed(() => uiText[settingsStore.currentLanguage])

	const route = useRoute();

	const router = useRouter();

	const expanded = ref([]);
	const scroll = { type: 'virtual', rowHeight: 34, threshold: 80, bufferSize: 8 }

	const treeInstance = ref(null);

	const loading = computed(() => catalog.status[route.name] === 'loading')
	const activeId = computed(() => route.params.id ? [route.params.id] : [])
	const onActive = (_, { node }) => {
		if (documentInfo(node.data)) router.push({ name: route.name, params: { id: node.data.id } })
	}

	function visibleIndex(tree, rows, id) {
		let index = 0
		function visit(nodes) {
			for (const node of nodes) {
				if (String(node.id) === id) return true
				index++
				if (node.children?.length && tree.getItem(node.id)?.expanded && visit(node.children)) return true
			}
			return false
		}
		return visit(rows) ? index : -1
	}

	watch([data, activeId, treeInstance], async ([, ids]) => {
		await nextTick()
		const tree = treeInstance.value
		const id = ids[0]
		if (!id || !tree?.getItem(id)) return
		const parents = tree.getParents(id).map(item => item.data.id)
		expanded.value = [...new Set([...expanded.value, ...parents])]
		await nextTick()
		const el = tree.$el
		const target = el?.querySelector?.('[data-value="' + CSS.escape(id) + '"]')
		if (target) target.scrollIntoView({ block: 'nearest' })
		else if (!filter.value && el?.classList.contains('t-tree__vscroll')) {
			// Only rows in the viewport have DOM elements.
			const index = visibleIndex(tree, data.value, id)
			if (index >= 0) el.scrollTop = index * scroll.rowHeight
		}
	}, { immediate: true, flush: 'post' })

	let filter = ref(null)

	const filterChange = () => {
		if (filterStr.value) {
			filter.value = (node) => {
				return (node.data.name_cn || '').toUpperCase().includes(filterStr.value.toUpperCase()) ||
						(node.data.name || '').toUpperCase().includes(filterStr.value.toUpperCase())
			}
		} else {
			filter.value = null;
		}
	}

	const inputKeyPress = (value, ctx) => {
		if (ctx.e.keyCode === 13) {
			filterChange()
		}
	}

</script>

<template>
  <t-loading
    v-if="loading"
    class="loading"
  />
  <div v-else>
    <t-input-adornment :prepend="text.filter">
      <t-input
        v-model="filterStr"
        placeholder=""
        style="width: 100%;"
        :clearable="true"
        @blur="filterChange"
        @clear="filterChange"
        @keypress="inputKeyPress"
      >
        <template #suffixIcon>
          <search-icon :style="{ cursor: 'pointer' }" />
        </template>
      </t-input>
    </t-input-adornment>
    <t-tree
      ref="treeInstance"
      v-model:expanded="expanded"
      :scroll="scroll"
      :expand-parent="true"
      :actived="activeId"
      :data="data"
      :activable="true"
      :keys="{ value: 'id' }"
      :expand-level="1"
      :line="true"
      :max-height="'calc(calc(100vh - 58px) - 32px)'"
      :height="'calc(100vh - 58px)'"
      :filter="filter"
      :allow-fold-node-on-filter="true"
      class="tree"
      @active="onActive"
    >
      <template #icon="{ node }">
        <CaretRightSmallIcon
          v-if="node.getChildren() && !node.expanded"
        />
        <CaretDownSmallIcon
          v-else-if="node.getChildren() && node.expanded"
        />
        <Html5Icon
          v-if="documentInfo(node.data)?.type === 'html'"
        />
        <FilePdfIcon
          v-else-if="documentInfo(node.data)?.type === 'pdf'"
        />
      </template>
      <template #label="{ node }">
        <t-popup
          :content="settingsStore.currentLanguage === 'cn' ? node.data.name_cn : node.data.name"
          placement="bottom"
          trigger="hover"
        >
          <span
            :class="{modified: node.data.Is_Modified === 'Y'}"
            style="width: 100%"
          > {{ settingsStore.currentLanguage === 'cn' ? node.data.name_cn : node.data.name }} </span>
        </t-popup>
      </template>
    </t-tree>
  </div>
</template>

<style scoped lang="less">
	.tree {
		width: 100%;
		min-width: 0;
	}
	.loading {
		width: 100%;
	}

  :deep(.t-tree__item) { height: 34px; box-sizing: border-box; }

  :deep(.t-tree__label) {
    overflow: unset !important;
  }

	.modified {
		color: #ff2a2a;
		[theme-mode=dark] &{
			color: #ff6060;
		}
	}

</style>
