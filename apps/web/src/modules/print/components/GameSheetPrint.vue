<script setup lang="ts">
import { t } from '@/i18n'
import type { GameSheetPage } from '../lib'

// M12-17: a printed RoboSports game sheet, the paper fallback of the digital sheet: per match the
// balls left on each team's half, the decisive case, the ball scores and the winner; the game
// result; and signature lines for both teams and the judge (rule 7.8: teams verify and sign the sheet).

defineProps<{ page: GameSheetPage; event: string; category: string }>()

/** The sides' names and the boxes to mark: symbols, the same in every language. */
const A = 'A'
const B = 'B'
const WINNER_CHOICES = 'A / B / ='
const CHECKBOX = '☐'
</script>

<template>
  <div class="flex h-full flex-col gap-5 text-[11pt]">
    <header class="border-b-2 border-black pb-3">
      <p class="text-[11pt] tracking-wide text-gray-600 uppercase">
        {{ event }} · {{ t('print.gameSheet.heading') }}
      </p>
      <h2 class="text-[24pt] leading-tight font-bold break-words">
        {{ t('headToHead.vs', { a: page.teamA.name, b: page.teamB.name }) }}
      </h2>
      <p class="text-[13pt]">
        {{ category }} · {{ page.round.key }} · {{ page.round.name }}
        <template v-if="page.table"> · {{ page.table }}</template>
        <template v-if="page.sequence">
          · {{ t('print.gameSheet.game', { n: page.sequence }) }}</template
        >
      </p>
    </header>

    <table class="w-full border-collapse" data-testid="game-sheet-matches">
      <thead>
        <tr class="text-left">
          <th class="border border-black px-2 py-1" rowspan="2">
            {{ t('print.gameSheet.match') }}
          </th>
          <th class="border border-black px-2 py-1 text-center" :colspan="page.balls.length + 1">
            {{ A }} · {{ page.teamA.name }}
          </th>
          <th class="border border-black px-2 py-1 text-center" :colspan="page.balls.length + 1">
            {{ B }} · {{ page.teamB.name }}
          </th>
          <th class="border border-black px-2 py-1" rowspan="2">
            {{ t('print.gameSheet.case') }}
          </th>
          <th class="border border-black px-2 py-1" rowspan="2">
            {{ t('print.gameSheet.winner') }}
          </th>
        </tr>
        <tr>
          <template v-for="side in ['a', 'b']" :key="side">
            <th
              v-for="ball in page.balls"
              :key="`${side}-${ball.id}`"
              class="border border-black px-2 py-1 text-[9pt] font-normal"
            >
              {{ ball.label }} ({{ ball.value > 0 ? '+' : '' }}{{ ball.value }})
            </th>
            <th class="border border-black px-2 py-1 text-[9pt]">
              {{ t('print.gameSheet.score') }}
            </th>
          </template>
        </tr>
      </thead>
      <tbody>
        <tr v-for="n in page.matches" :key="n" class="h-14">
          <td class="border border-black px-2 text-center font-semibold">{{ n }}</td>
          <td
            v-for="i in (page.balls.length + 1) * 2"
            :key="i"
            class="w-[9%] border border-black"
          />
          <td class="w-[18%] border border-black" />
          <td class="w-[10%] border border-black px-2 text-center text-gray-500">
            {{ WINNER_CHOICES }}
          </td>
        </tr>
      </tbody>
    </table>
    <p class="text-[9pt] text-gray-600">{{ t('print.gameSheet.scoreHint') }}</p>

    <table class="w-full border-collapse" data-testid="game-sheet-result">
      <tbody>
        <tr class="h-10">
          <th class="w-1/3 border border-black px-2 text-left">
            {{ t('print.gameSheet.result') }}
          </th>
          <td class="border border-black px-2">{{ A }} · {{ page.teamA.name }}</td>
          <td class="w-[12%] border border-black" />
          <td class="border border-black px-2">{{ B }} · {{ page.teamB.name }}</td>
          <td class="w-[12%] border border-black" />
        </tr>
        <tr class="h-10">
          <th class="border border-black px-2 text-left">
            {{ t('print.gameSheet.violations') }}
          </th>
          <td class="border border-black px-2">{{ A }}</td>
          <td class="border border-black" />
          <td class="border border-black px-2">{{ B }}</td>
          <td class="border border-black" />
        </tr>
        <tr class="h-10">
          <th class="border border-black px-2 text-left">{{ t('print.gameSheet.robotCheck') }}</th>
          <td class="border border-black px-2" colspan="2">{{ A }} {{ CHECKBOX }}</td>
          <td class="border border-black px-2" colspan="2">{{ B }} {{ CHECKBOX }}</td>
        </tr>
      </tbody>
    </table>

    <div class="mt-auto grid grid-cols-3 gap-6 pt-6" data-testid="game-sheet-signatures">
      <div
        v-for="who in [
          `${A} · ${page.teamA.name}`,
          `${B} · ${page.teamB.name}`,
          t('print.gameSheet.referee'),
        ]"
        :key="who"
        class="flex flex-col gap-1"
      >
        <div class="h-16 border-b border-black" />
        <p class="text-[10pt]">{{ t('print.gameSheet.signature') }} · {{ who }}</p>
      </div>
    </div>
  </div>
</template>
