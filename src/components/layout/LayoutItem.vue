<script setup lang="ts">
import type { LayoutItem } from '@/features/layout/mock'

defineProps<{
  item: LayoutItem
  editing: boolean
}>()

const emit = defineEmits<{
  remove: []
}>()

const kindLabel: Record<LayoutItem['kind'], string> = {
  bookmark: 'Bookmark',
  note: 'Nota',
  placeholder: 'Vacío'
}
</script>

<template>
  <div class="li" :class="{ 'is-editing': editing }">
    <span v-if="editing" class="li-handle" aria-label="Mover elemento" title="Mover">⋮⋮</span>
    <span class="li-kind" :data-kind="item.kind">{{ kindLabel[item.kind] }}</span>
    <span class="li-label">{{ item.label }}</span>
    <button
      v-if="editing"
      type="button"
      class="li-remove"
      aria-label="Eliminar elemento"
      title="Eliminar"
      @click="emit('remove')"
    >
      ×
    </button>
  </div>
</template>

<style scoped>
.li {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--bg-elev, #ffffff);
  border: 0.5px solid var(--border, rgba(28, 26, 20, 0.1));
  font-size: 13px;
  color: var(--fg, #1c1a14);
}
.li.is-editing {
  cursor: default;
}
.li-handle {
  flex-shrink: 0;
  cursor: grab;
  color: var(--fg-faint, #a8a294);
  font-size: 12px;
  letter-spacing: -2px;
  user-select: none;
}
.li-handle:active {
  cursor: grabbing;
}
.li-kind {
  flex-shrink: 0;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.02em;
  text-transform: uppercase;
  padding: 2px 6px;
  border-radius: 5px;
  color: var(--fg-mid, #4a463c);
  background: var(--bg-soft, #f3f1ec);
}
.li-kind[data-kind='bookmark'] {
  color: oklch(0.5 0.13 250);
  background: oklch(0.95 0.03 250);
}
.li-kind[data-kind='note'] {
  color: oklch(0.5 0.12 90);
  background: oklch(0.95 0.04 90);
}
.li-label {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.li-remove {
  flex-shrink: 0;
  width: 20px;
  height: 20px;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--fg-faint, #a8a294);
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
  transition: background 120ms ease, color 120ms ease;
}
.li-remove:hover {
  background: oklch(0.95 0.05 25);
  color: oklch(0.55 0.18 25);
}

/* Placeholder al arrastrar: hueco de destino con color plano, sin contenido */
.li.sortable-ghost {
  background: var(--bg-soft, #f3f1ec);
  border-style: dashed;
  border-color: var(--fg-faint, #a8a294);
}
.li.sortable-ghost > * {
  opacity: 0;
}
</style>
