<script setup lang="ts">
import { ref, watch } from 'vue'
import { VueDraggable } from 'vue-draggable-plus'
import LayoutGroup from '@/components/layout/LayoutGroup.vue'
import {
  GRID_COLUMNS,
  crearGrupo,
  layoutInicial,
  type LayoutGroup as LayoutGroupModel
} from '@/features/layout/mock'

// Spike: estado puramente local con espejo en localStorage para que la
// disposición sobreviva a recargas mientras se prueba.
const STORAGE_KEY = 'layout-spike-v2'

const cargar = (): LayoutGroupModel[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return JSON.parse(raw) as LayoutGroupModel[]
  } catch {
    // ignoramos datos corruptos en el prototipo
  }
  return layoutInicial()
}

const groups = ref<LayoutGroupModel[]>(cargar())
const editing = ref(false)

watch(
  groups,
  (next) => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  },
  { deep: true }
)

const addGroup = () => {
  groups.value.push(crearGrupo())
}

const removeGroup = (id: string) => {
  groups.value = groups.value.filter((g) => g.id !== id)
}

const reset = () => {
  if (!confirm('¿Restablecer el layout de prueba?')) return
  groups.value = layoutInicial()
}
</script>

<template>
  <div class="lb">
    <header class="lb-head">
      <div class="lb-title">
        <h1>Layouts</h1>
        <span class="lb-tag">spike</span>
      </div>
      <div class="lb-actions">
        <button v-if="editing" type="button" class="btn ghost" @click="reset">Restablecer</button>
        <button
          type="button"
          class="btn"
          :class="{ primary: editing }"
          @click="editing = !editing"
        >
          {{ editing ? 'Hecho' : 'Editar' }}
        </button>
      </div>
    </header>

    <p class="lb-hint">
      Grupos con título y línea divisoria opcional. Dentro, cajas en grid de hasta
      {{ GRID_COLUMNS }} columnas. En modo edición arrastras grupos (↑↓), cajas entre grupos
      e items entre cajas. Datos de prueba, sin conexión con bookmarks reales.
    </p>

    <VueDraggable
      v-model="groups"
      class="lb-groups"
      :animation="160"
      group="layout-groups"
      handle=".group-handle"
      :disabled="!editing"
    >
      <LayoutGroup
        v-for="group in groups"
        :key="group.id"
        :group="group"
        :editing="editing"
        @remove="removeGroup(group.id)"
      />
    </VueDraggable>

    <button v-if="editing" type="button" class="lb-add-group" @click="addGroup">
      + Añadir grupo
    </button>
  </div>
</template>

<style scoped>
.lb {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.lb-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.lb-title {
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.lb-title h1 {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--fg, #1c1a14);
}
.lb-tag {
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  padding: 2px 6px;
  border-radius: 5px;
  color: var(--fg-mid, #4a463c);
  background: var(--bg-soft, #f3f1ec);
}
.lb-actions {
  display: flex;
  gap: 6px;
}
.btn {
  font: inherit;
  font-size: 13px;
  padding: 7px 14px;
  border-radius: 8px;
  border: 0.5px solid var(--border, rgba(28, 26, 20, 0.16));
  background: var(--bg-elev, #ffffff);
  color: var(--fg, #1c1a14);
  cursor: pointer;
  transition: background 120ms ease, color 120ms ease, border-color 120ms ease;
}
.btn:hover {
  background: var(--bg-soft, #f3f1ec);
}
.btn.primary {
  background: var(--fg, #1c1a14);
  border-color: var(--fg, #1c1a14);
  color: var(--bg, #faf9f7);
}
.btn.primary:hover {
  background: var(--fg-mid, #4a463c);
}
.btn.ghost {
  background: transparent;
  color: var(--fg-mid, #4a463c);
}

.lb-hint {
  margin: 0;
  font-size: 13px;
  line-height: 1.5;
  color: var(--fg-faint, #a8a294);
}

.lb-groups {
  display: flex;
  flex-direction: column;
  gap: 28px;
}

.lb-add-group {
  align-self: flex-start;
  font: inherit;
  font-size: 13px;
  padding: 10px 16px;
  border-radius: 10px;
  border: 0.5px dashed var(--border, rgba(28, 26, 20, 0.22));
  background: transparent;
  color: var(--fg-mid, #4a463c);
  cursor: pointer;
  transition: background 120ms ease, color 120ms ease;
}
.lb-add-group:hover {
  background: var(--bg-soft, #f3f1ec);
  color: var(--fg, #1c1a14);
}
</style>
