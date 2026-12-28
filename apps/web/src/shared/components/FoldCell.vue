<script setup lang="ts">
import { TableCell } from '@/components/ui/table'

/**
 * The cell of a table row that opens under another one: the row unfolds instead of appearing over
 * the rows below. The row carries `j-fold-row`, in `<Transition name="j-row">` or a ranking's
 * TransitionGroup (main.css).
 */
</script>

<template>
  <TableCell>
    <div class="j-fold">
      <div>
        <div class="py-2"><slot /></div>
      </div>
    </div>
  </TableCell>
</template>
