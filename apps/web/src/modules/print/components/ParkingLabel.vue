<script setup lang="ts">
import { t } from '@/i18n'
import { computed } from 'vue'
import QrCode from '@/shared/components/QrCode.vue'

/**
 * A robot parking label as event collateral (E4-02, ANI-80): a category band readable across
 * the hall, the team name as large as it fits, and a QR code to the team's row in the live
 * ranking. `compact` is one half of a folded table card.
 */
const props = defineProps<{
  team: { name: string; organization?: string }
  category?: { name: string; code: string }
  event: string
  /** The team's live ranking link, or "" while the event is not public. */
  qr: string
  compact?: boolean
}>()

/** Larger type for shorter names, so a label is readable from 2 m (M10-32). */
const nameSize = computed(() => {
  const n = props.team.name.length
  if (props.compact) return n <= 18 ? 'text-[48pt]' : n <= 36 ? 'text-[36pt]' : 'text-[28pt]'
  return n <= 18 ? 'text-[72pt]' : n <= 36 ? 'text-[54pt]' : 'text-[40pt]'
})
</script>

<template>
  <div class="flex h-full flex-col" data-testid="parking-label">
    <!-- The band: black on white paper, the category code first. -->
    <div
      class="flex items-baseline gap-[6mm] bg-black text-white"
      :class="compact ? 'px-[12mm] py-[5mm]' : 'px-[18mm] py-[8mm]'"
      data-testid="category-band"
    >
      <span class="font-bold tracking-tight" :class="compact ? 'text-[32pt]' : 'text-[48pt]'">{{
        category?.code
      }}</span>
      <span class="min-w-0 truncate" :class="compact ? 'text-[14pt]' : 'text-[18pt]'">{{
        category?.name
      }}</span>
    </div>

    <div
      class="flex flex-1 flex-col justify-center text-center"
      :class="compact ? 'gap-[3mm] px-[12mm]' : 'gap-[8mm] px-[18mm]'"
    >
      <p
        class="tracking-wide text-gray-600 uppercase"
        :class="compact ? 'text-[12pt]' : 'text-[20pt]'"
      >
        {{ t('print.parking.heading') }}
      </p>
      <h2 class="leading-tight font-bold break-words hyphens-auto" :class="nameSize">
        {{ team.name }}
      </h2>
      <p v-if="team.organization" :class="compact ? 'text-[16pt]' : 'text-[26pt]'">
        {{ team.organization }}
      </p>
    </div>

    <footer
      class="flex items-end gap-[6mm] border-t border-gray-300"
      :class="compact ? 'mx-[12mm] py-[5mm]' : 'mx-[18mm] py-[8mm]'"
    >
      <QrCode
        v-if="qr"
        :class="compact ? 'size-[26mm]' : 'size-[38mm]'"
        :value="qr"
        :label="t('print.parking.scan')"
        data-testid="label-qr"
      />
      <p class="flex-1 text-gray-600" :class="compact ? 'text-[10pt]' : 'text-[12pt]'">
        <span v-if="qr" class="block font-semibold text-black">{{ t('print.parking.scan') }}</span>
        {{ event }}
      </p>
      <img src="/icon.svg" alt="" :class="compact ? 'size-[8mm]' : 'size-[11mm]'" />
    </footer>
  </div>
</template>
