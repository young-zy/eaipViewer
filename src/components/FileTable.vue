<script setup>
	import { sections, useCatalog } from "@/store/catalog.js"
	import {computed} from "vue"
	import { useRoute, useRouter } from "vue-router";
	import { useSettingsStore } from "@/store/index.js";
	import { uiText } from '@/util/uiText.js'

	const route = useRoute()

	const router = useRouter()

	const catalog = useCatalog()
	const data = computed(() => catalog.visibleRows(route.name) ?? [])

	const settingsStore = useSettingsStore()
	const text = computed(() => uiText[settingsStore.currentLanguage])

	const rowKey = computed(() => sections[route.name]?.key)
	const active = computed(() => {
		const row = catalog.data[route.name]?.index.get(route.params.id)
		return row ? [row[rowKey.value]] : []
	})
	const selectChange = (_, { currentRowKey }) => {
		router.push({ name: route.name, params: { id: currentRowKey } })
	}

	const config = {
		NOTAM: {
			columns: [
				{
					colKey: 'SeriesName',
					titleKey: 'name',
				},
				{
					colKey: 'GenerateTime',
					titleKey: 'generatedAt'
				}
			]
		},
		AICs: {
			columns: [
				{
					colKey: 'Serial',
					titleKey: 'numberYear',
					width: '56px',
				},
				{
					colKey: 'Pub_Date',
					titleKey: 'publishedOn'
				},
				{
					colKey: 'Subject',
					titleKey: 'subject'
				}
			]
		},
		SUPs: {
			columns: [
				{
					colKey: 'Serial',
					titleKey: 'numberYear',
					width: '56px',
				},
				{
					colKey: 'Subject',
					titleKey: 'subject'
				},
				{
					colKey: 'period',
					titleKey: 'validity'
				},
			]
		}
	}
	const columns = computed(() => (config[route.name]?.columns ?? []).map(({ titleKey, ...column }) => ({
		...column,
		title: text.value[titleKey],
	})))

</script>

<template>
  <t-table
    :active-row-keys="active"
    class="table"
    :row-key="rowKey"
    :data="data"
    :foot-data="[{}]"
    :columns="columns"
    :max-height="'calc(100vh - 91px)'"
    :select-on-row-click="true"
    :active-row-type="'single'"
    :border="false"
    row-selection-type="single"
    @select-change="selectChange"
  >
    <template #period="{ row }">
      <p>{{ text.from }} {{ row.Effective_Time }}(UTC)</p>
      <p v-if="row.Out_Date">
        {{ text.to }} {{ row.Out_Date }}(UTC)
      </p>
    </template>
  </t-table>
</template>

<style scoped>
	.table {
		min-height: calc(100vh - 166px);
		width: 100%;
	}

	:deep(.t-table-demo__select-without-handler) {
		.t-table .t-table__row--selected {
			> td {
				color: var(--td-brand-color);
				font-weight: bold;
			}
		}
	}
</style>
