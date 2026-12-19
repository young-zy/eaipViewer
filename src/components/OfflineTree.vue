<script setup>
import { computed, ref, watch } from 'vue'
import { Cell, CellGroup } from 'tdesign-mobile-vue'
import { ChevronRightIcon } from 'tdesign-icons-vue-next'

const props = defineProps({
  mobile: Boolean,
  nodes: { type: Array, required: true },
  isOpen: { type: Function, required: true },
})
const emit = defineEmits(['toggle'])
const keys = { value: 'id', label: 'title' }

// Both layouts use the same expanded folder IDs, including during a search.
const visible = computed(() => {
  const rows = []
  function visit(nodes, depth) {
    for (const node of nodes) {
      const open = !node.path && props.isOpen(node.id)
      rows.push({ node, depth, open })
      if (open) visit(node.children, depth + 1)
    }
  }
  visit(props.nodes, 0)
  return rows
})
const expanded = computed(() => visible.value.filter(row => row.open).map(row => row.node.id))

// Desktop Tree handles its own virtual rows. Mobile CellGroup needs a fixed-size window.
const scroll = { type: 'virtual', rowHeight: 46, threshold: 60, bufferSize: 8 }
const viewport = ref(null)
const offset = ref(0)
const mobileHeight = 52
const start = computed(() => Math.max(0, Math.min(offset.value - 8, visible.value.length - 32)))
const windowRows = computed(() => visible.value.slice(start.value, start.value + 32))
watch(() => props.nodes, () => {
  offset.value = 0
  if (viewport.value) viewport.value.scrollTop = 0
})
</script>

<template>
  <div v-if="mobile" ref="viewport" class="mobile-window"
       @scroll.passive="offset = Math.floor($event.target.scrollTop / mobileHeight)">
    <CellGroup class="mobile-tree" :style="{
      paddingTop: start * mobileHeight + 'px',
      paddingBottom: (visible.length - start - windowRows.length) * mobileHeight + 'px',
    }">
      <Cell v-for="{ node, depth, open } in windowRows" :key="node.id" align="middle"
            :style="{ height: mobileHeight + 'px', paddingLeft: (12 + Math.min(depth, 5) * 10) + 'px' }"
            @click="!node.path && emit('toggle', node.id)">
        <template #title>
          <div class="tree-row">
            <ChevronRightIcon v-if="!node.path" :class="{ rotated: open }" />
            <slot :node="node" />
          </div>
        </template>
      </Cell>
    </CellGroup>
  </div>
  <t-tree v-else class="desktop-tree" :data="nodes" :keys="keys" :expanded="expanded"
          :scroll="scroll" :max-height="520" line expand-on-click-node :transition="false"
          @expand="(_, { node }) => emit('toggle', node.value)">
    <template #label="{ node }">
      <div class="tree-row"><slot :node="node.data" /></div>
    </template>
  </t-tree>
</template>

<style scoped>
.tree-row { display: flex; align-items: center; gap: 8px; width: 100%; min-width: 0; font-size: 14px; }
.rotated { transform: rotate(90deg); }
.desktop-tree :deep(.t-tree__label) { flex: 1; min-width: 0; }
.desktop-tree :deep(.t-tree__item) { height: 46px; box-sizing: border-box; }
.mobile-window { max-height: min(520px, 50dvh); overflow-y: auto; overflow-anchor: none; }
.mobile-tree { --td-cell-vertical-padding: 8px; --td-cell-horizontal-padding: 12px; }
.mobile-tree :deep(.t-cell__title) { min-width: 0; margin-right: 0; }
.mobile-tree .tree-row { gap: 5px; font-size: 13px; }
</style>
