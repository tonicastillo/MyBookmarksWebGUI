<script setup lang="ts">
import { VueDraggable } from 'vue-draggable-plus'
import LayoutItem from './LayoutItem.vue'
import { GRID_COLUMNS, crearItem, type LayoutContainer } from '@/features/layout/mock'

const props = defineProps<{
  container: LayoutContainer
  editing: boolean
}>()

const emit = defineEmits<{
  remove: []
}>()

const spanOptions = Array.from({ length: GRID_COLUMNS }, (_, i) => i + 1)

// En el spike mutamos directamente el objeto reactivo (igual que el árbol de
// categorías con vue-draggable-plus). No hay persistencia: es estado local.
const setSpan = (value: number) => {
  props.container.span = value // eslint-disable-line vue/no-mutating-props
}

const addItem = () => {
  props.container.items.push(crearItem()) // eslint-disable-line vue/no-mutating-props
}

const removeItem = (itemId: string) => {
  const idx = props.container.items.findIndex((it) => it.id === itemId)
  if (idx !== -1) props.container.items.splice(idx, 1) // eslint-disable-line vue/no-mutating-props
}
</script>

<template>
  <article class="block" :class="{ 'is-editing': editing }" :style="{ '--span': container.span }">
    <header class="block-head">
      <span v-if="editing" class="block-handle" aria-label="Mover bloque" title="Mover">⋮⋮</span>
      <!-- eslint-disable vue/no-mutating-props -- edición directa intencional en el spike -->
      <input
        v-if="editing"
        v-model="container.title"
        class="block-title-input"
        type="text"
        aria-label="Título del bloque"
      />
      <!-- eslint-enable vue/no-mutating-props -->
      <h3 v-else class="block-title">{{ container.title }}</h3>

      <span class="block-count">{{ container.items.length }}</span>

      <button
        v-if="editing"
        type="button"
        class="block-remove"
        aria-label="Eliminar bloque"
        title="Eliminar bloque"
        @click="emit('remove')"
      >
        ×
      </button>
    </header>

    <div v-if="editing" class="block-cols" role="group" aria-label="Columnas que ocupa el bloque">
      <span class="block-cols-label">Columnas</span>
      <button
        v-for="n in spanOptions"
        :key="n"
        type="button"
        class="col-btn"
        :class="{ active: container.span === n }"
        @click="setSpan(n)"
      >
        {{ n }}
      </button>
    </div>

    <!-- eslint-disable vue/no-mutating-props -- v-model anidado intencional para el drag&drop -->
    <VueDraggable
      v-model="container.items"
      class="block-items"
      :animation="160"
      group="layout-items"
      handle=".li-handle"
      :disabled="!editing"
    >
      <LayoutItem
        v-for="item in container.items"
        :key="item.id"
        :item="item"
        :editing="editing"
        @remove="removeItem(item.id)"
      />
    </VueDraggable>
    <!-- eslint-enable vue/no-mutating-props -->

    <p v-if="container.items.length === 0" class="block-empty">Sin elementos</p>

    <button v-if="editing" type="button" class="block-add" @click="addItem">
      + Añadir elemento
    </button>
  </article>
</template>

<style scoped>
.block {
  grid-column: span var(--span);
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border-radius: 12px;
  background: var(--bg-soft, #f3f1ec);
  border: 0.5px solid var(--border, rgba(28, 26, 20, 0.08));
}
.block.is-editing {
  border-style: dashed;
  border-color: var(--border, rgba(28, 26, 20, 0.18));
}

.block-head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.block-handle {
  cursor: grab;
  color: var(--fg-faint, #a8a294);
  font-size: 13px;
  letter-spacing: -2px;
  user-select: none;
}
.block-handle:active {
  cursor: grabbing;
}
.block-title {
  flex: 1;
  min-width: 0;
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--fg, #1c1a14);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.block-title-input {
  flex: 1;
  min-width: 0;
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  color: var(--fg, #1c1a14);
  padding: 4px 8px;
  border-radius: 6px;
  border: 0.5px solid var(--border, rgba(28, 26, 20, 0.16));
  background: var(--bg-elev, #ffffff);
}
.block-count {
  font-size: 12px;
  color: var(--fg-faint, #a8a294);
  font-variant-numeric: tabular-nums;
}
.block-remove {
  width: 22px;
  height: 22px;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--fg-faint, #a8a294);
  font-size: 17px;
  line-height: 1;
  cursor: pointer;
  transition: background 120ms ease, color 120ms ease;
}
.block-remove:hover {
  background: oklch(0.95 0.05 25);
  color: oklch(0.55 0.18 25);
}

.block-cols {
  display: flex;
  align-items: center;
  gap: 4px;
}
.block-cols-label {
  font-size: 11px;
  color: var(--fg-faint, #a8a294);
  margin-right: 4px;
}
.col-btn {
  width: 24px;
  height: 24px;
  display: grid;
  place-items: center;
  border: 0.5px solid var(--border, rgba(28, 26, 20, 0.14));
  border-radius: 6px;
  background: var(--bg-elev, #ffffff);
  color: var(--fg-mid, #4a463c);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  transition: background 120ms ease, color 120ms ease, border-color 120ms ease;
}
.col-btn:hover {
  border-color: var(--fg-faint, #a8a294);
}
.col-btn.active {
  background: var(--fg, #1c1a14);
  border-color: var(--fg, #1c1a14);
  color: var(--bg, #faf9f7);
}

.block-items {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-height: 8px;
}

.block-empty {
  margin: 0;
  padding: 6px 2px;
  font-size: 12px;
  color: var(--fg-faint, #a8a294);
}

.block-add {
  align-self: flex-start;
  font: inherit;
  font-size: 12.5px;
  padding: 6px 10px;
  border-radius: 7px;
  border: 0.5px dashed var(--border, rgba(28, 26, 20, 0.2));
  background: transparent;
  color: var(--fg-mid, #4a463c);
  cursor: pointer;
  transition: background 120ms ease, color 120ms ease;
}
.block-add:hover {
  background: var(--bg-elev, #ffffff);
  color: var(--fg, #1c1a14);
}

/* Placeholder al arrastrar un bloque: hueco de destino con color plano */
.block.sortable-ghost {
  background: rgba(28, 26, 20, 0.05);
  border-style: dashed;
  border-color: var(--fg-faint, #a8a294);
}
.block.sortable-ghost > * {
  opacity: 0;
}
</style>
