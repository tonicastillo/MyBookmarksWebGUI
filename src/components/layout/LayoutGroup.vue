<script setup lang="ts">
import { VueDraggable } from 'vue-draggable-plus'
import LayoutContainer from './LayoutContainer.vue'
import { crearBloque, type LayoutGroup } from '@/features/layout/mock'

const props = defineProps<{
  group: LayoutGroup
  editing: boolean
}>()

const emit = defineEmits<{
  remove: []
}>()

// Mutación directa del objeto reactivo (patrón del spike, igual que el árbol
// de categorías con vue-draggable-plus).
const addCaja = () => {
  props.group.cajas.push(crearBloque()) // eslint-disable-line vue/no-mutating-props
}

const removeCaja = (cajaId: string) => {
  const idx = props.group.cajas.findIndex((c) => c.id === cajaId)
  if (idx === -1) return
  const caja = props.group.cajas[idx]
  if (!confirm(`¿Eliminar la caja "${caja.title}" y sus ${caja.items.length} elemento(s)?`)) return
  props.group.cajas.splice(idx, 1) // eslint-disable-line vue/no-mutating-props
}

const toggleDivider = () => {
  props.group.divider = !props.group.divider // eslint-disable-line vue/no-mutating-props
}

const confirmRemoveGroup = () => {
  if (!confirm(`¿Eliminar el grupo "${props.group.title}" y sus ${props.group.cajas.length} caja(s)?`)) return
  emit('remove')
}
</script>

<template>
  <section class="group" :class="{ 'is-editing': editing }">
    <header class="group-head">
      <span v-if="editing" class="group-handle" aria-label="Mover grupo" title="Mover grupo">⋮⋮</span>
      <!-- eslint-disable vue/no-mutating-props -- edición directa intencional en el spike -->
      <input
        v-if="editing"
        v-model="group.title"
        class="group-title-input"
        type="text"
        aria-label="Título del grupo"
      />
      <!-- eslint-enable vue/no-mutating-props -->
      <h2 v-else class="group-title">{{ group.title }}</h2>

      <span class="group-count">{{ group.cajas.length }}</span>

      <template v-if="editing">
        <button
          type="button"
          class="group-tool"
          :class="{ active: group.divider }"
          :aria-pressed="group.divider"
          aria-label="Mostrar línea divisoria"
          title="Línea divisoria"
          @click="toggleDivider"
        >
          Línea
        </button>
        <button
          type="button"
          class="group-remove"
          aria-label="Eliminar grupo"
          title="Eliminar grupo"
          @click="confirmRemoveGroup"
        >
          ×
        </button>
      </template>
    </header>

    <hr v-if="group.divider" class="group-divider" />

    <!-- eslint-disable vue/no-mutating-props -- v-model anidado intencional para el drag&drop -->
    <VueDraggable
      v-model="group.cajas"
      class="group-grid"
      :animation="160"
      group="layout-cajas"
      handle=".block-handle"
      :disabled="!editing"
    >
      <LayoutContainer
        v-for="caja in group.cajas"
        :key="caja.id"
        :container="caja"
        :editing="editing"
        @remove="removeCaja(caja.id)"
      />
    </VueDraggable>
    <!-- eslint-enable vue/no-mutating-props -->

    <p v-if="group.cajas.length === 0" class="group-empty">Grupo sin cajas</p>

    <button v-if="editing" type="button" class="group-add-caja" @click="addCaja">
      + Añadir caja
    </button>
  </section>
</template>

<style scoped>
.group {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.group.is-editing {
  padding: 8px;
  border-radius: 12px;
  outline: 1px dashed var(--border, rgba(28, 26, 20, 0.18));
  outline-offset: 0;
}

.group-head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.group-handle {
  cursor: grab;
  color: var(--fg-faint, #a8a294);
  font-size: 14px;
  letter-spacing: -2px;
  user-select: none;
}
.group-handle:active {
  cursor: grabbing;
}
.group-title {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  letter-spacing: -0.015em;
  color: var(--fg, #1c1a14);
}
.group-title-input {
  flex: 0 1 auto;
  min-width: 0;
  font: inherit;
  font-size: 16px;
  font-weight: 700;
  color: var(--fg, #1c1a14);
  padding: 4px 8px;
  border-radius: 6px;
  border: 0.5px solid var(--border, rgba(28, 26, 20, 0.16));
  background: var(--bg-elev, #ffffff);
}
.group-count {
  font-size: 12px;
  color: var(--fg-faint, #a8a294);
  font-variant-numeric: tabular-nums;
  margin-right: auto;
}
.group-tool {
  font: inherit;
  font-size: 11.5px;
  padding: 4px 9px;
  border-radius: 6px;
  border: 0.5px solid var(--border, rgba(28, 26, 20, 0.16));
  background: var(--bg-elev, #ffffff);
  color: var(--fg-mid, #4a463c);
  cursor: pointer;
  transition: background 120ms ease, color 120ms ease, border-color 120ms ease;
}
.group-tool:hover {
  border-color: var(--fg-faint, #a8a294);
}
.group-tool.active {
  background: var(--fg, #1c1a14);
  border-color: var(--fg, #1c1a14);
  color: var(--bg, #faf9f7);
}
.group-remove {
  width: 24px;
  height: 24px;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--fg-faint, #a8a294);
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
  transition: background 120ms ease, color 120ms ease;
}
.group-remove:hover {
  background: oklch(0.95 0.05 25);
  color: oklch(0.55 0.18 25);
}

.group-divider {
  width: 100%;
  border: 0;
  border-top: 0.5px solid var(--border, rgba(28, 26, 20, 0.12));
  margin: 0;
}

.group-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 12px;
  align-items: start;
  min-height: 8px;
}

.group-empty {
  margin: 0;
  font-size: 12.5px;
  color: var(--fg-faint, #a8a294);
}

.group-add-caja {
  align-self: flex-start;
  font: inherit;
  font-size: 12.5px;
  padding: 7px 12px;
  border-radius: 9px;
  border: 0.5px dashed var(--border, rgba(28, 26, 20, 0.22));
  background: transparent;
  color: var(--fg-mid, #4a463c);
  cursor: pointer;
  transition: background 120ms ease, color 120ms ease;
}
.group-add-caja:hover {
  background: var(--bg-soft, #f3f1ec);
  color: var(--fg, #1c1a14);
}

/* Placeholder al arrastrar un grupo: hueco de destino con color plano */
.group.sortable-ghost {
  background: rgba(28, 26, 20, 0.05);
  border-radius: 12px;
  outline-color: var(--fg-faint, #a8a294);
}
.group.sortable-ghost > * {
  opacity: 0;
}

@media (max-width: 900px) {
  .group-grid {
    grid-template-columns: repeat(2, 1fr);
  }
}
@media (max-width: 480px) {
  .group-grid {
    grid-template-columns: 1fr;
  }
}
</style>
