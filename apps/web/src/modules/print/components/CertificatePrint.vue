<script setup lang="ts">
import { computed } from 'vue'
import { t } from '@/i18n'
import type { CertificatePage } from '../lib'

// M13-14: a Future Innovators certificate (rule 9.3): gold, silver or bronze by the team's place
// in the published official ranking. A plain A4 page; the event's own design can use the
// custom template instead.

const props = defineProps<{
  page: CertificatePage
  event: string
  season: number
  category: string
}>()
/** M15-23: the season, unless the event's name says it already. */
const eventLine = computed(() =>
  props.event.includes(String(props.season)) ? props.event : `${props.event} ${props.season}`,
)

const RIBBON = {
  gold: 'border-[#b8860b] text-[#8a6508]',
  silver: 'border-[#8a8d91] text-[#5f6266]',
  bronze: 'border-[#a0612c] text-[#7a4a20]',
} as const
</script>

<template>
  <div
    class="flex h-full flex-col items-center justify-center gap-8 border-[12px] p-12 text-center"
    :class="RIBBON[page.certificate]"
    :data-certificate="page.certificate"
  >
    <p class="text-[16pt] tracking-[0.3em] uppercase">{{ eventLine }}</p>
    <h2 class="text-[40pt] leading-tight font-bold">
      {{ t(`print.certificate.title.${page.certificate}`) }}
    </h2>
    <p class="text-[14pt] text-gray-700">{{ t('print.certificate.awardedTo') }}</p>
    <p class="text-[34pt] leading-tight font-bold break-words text-black">{{ page.team.name }}</p>
    <p v-if="page.team.organization" class="text-[16pt] text-gray-700">
      {{ page.team.organization }}
    </p>
    <p class="text-[16pt] text-gray-700">{{ category }}</p>
    <div class="mt-16 grid w-full grid-cols-2 gap-16 text-[11pt] text-gray-700">
      <div class="border-t border-black pt-2">{{ t('print.certificate.headJudge') }}</div>
      <div class="border-t border-black pt-2">{{ t('print.certificate.organizer') }}</div>
    </div>
  </div>
</template>
