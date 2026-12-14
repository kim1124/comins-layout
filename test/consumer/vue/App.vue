<script setup lang="ts">
import { shallowRef, ref } from "vue";
import { DashboardGrid, useDashboardGrid, mapDashboardGridOptions, type DashboardGridHandle } from "comins-grid-layout/vue";
const grid = shallowRef<DashboardGridHandle | null>(null);
const legacy = ref("");
function checkLegacy() {
  const engine = grid.value?.getGridStack();
  if (!engine) throw new Error("Engine not ready");
  const options = Object.freeze(mapDashboardGridOptions({ engineOptions: { float: true } }));
  const before = grid.value!.getFloat();
  engine.margin(8).float(true).updateOptions(options);
  const saved = engine.save(false, true);
  if (options.float !== true || !engine.getFloat() || !engine.engine.float || engine.opts.float !== true
    || Array.isArray(saved) || saved.float !== true || saved.mode !== undefined) throw new Error("Legacy engine contract changed");
  engine.float(before ?? false);
  legacy.value = "pass";
}
const { widgets, columns, commands } = useDashboardGrid<{ value: number }>({ initialWidgets: [{ id: "one", title: "One", layout: { id: "one", x: 0, y: 0, w: 6, h: 3 }, data: { value: 42 } }] });
</script>
<template>
  <button @click="checkLegacy">Check legacy engine</button><output data-legacy>{{ legacy }}</output>
  <button @click="commands.resizeWidget('one', { w: 8, h: 4 })">Resize One</button>
  <button @click="commands.maximizeWidget('one')">One 최대화</button>
  <button @click="commands.minimizeWidget('one')">One 최소화</button>
  <DashboardGrid ref="grid" :widgets="widgets" :columns="columns" @layout-commit="commands.applyLayoutSnapshot" @columns-change="commands.setColumns" @restore-widget="commands.restoreWidget" @remove-widget="commands.removeWidget">
    <template #default="{ widget }"><p data-value>{{ widget.data?.value.toFixed(0) }}</p></template>
  </DashboardGrid>
</template>
