<script setup lang="ts">
import { computed } from 'vue'
import { EyeIcon, IdCardIcon, LanguagesIcon, LogOutIcon } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { LOCALE_CODES, LOCALES, isLocale, locale, t } from '@/i18n'
import { useSessionStore } from '@/shared/auth/session'

/**
 * Language, View as and Sign out in one menu (D2-02, ANI-10), so the header is a single row on
 * phones and tablets. Wide screens show them as separate header buttons instead.
 */
const emit = defineEmits<{ viewAs: []; signOut: []; details: [] }>()
const session = useSessionStore()

const name = computed(() => session.user?.name || session.user?.email || '')
const initials = computed(
  () =>
    name.value
      .split(/[\s@.]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]!.toUpperCase())
      .join('') || '?',
)

function choose(value: unknown) {
  if (isLocale(value)) void session.setLanguage(value)
}
</script>

<template>
  <DropdownMenu>
    <DropdownMenuTrigger as-child>
      <Button
        variant="ghost"
        size="icon"
        class="rounded-full"
        :aria-label="t('shell.account', { name })"
        data-testid="account-menu"
      >
        <span
          class="flex size-8 items-center justify-center rounded-full bg-muted text-xs font-semibold"
          aria-hidden="true"
          >{{ initials }}</span
        >
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" class="min-w-56">
      <DropdownMenuLabel class="truncate font-normal text-muted-foreground">{{
        name
      }}</DropdownMenuLabel>
      <DropdownMenuSeparator />
      <DropdownMenuSub>
        <DropdownMenuSubTrigger>
          <LanguagesIcon />
          {{ t('shell.language') }}
          <span class="ml-auto pl-2 text-muted-foreground uppercase">{{ locale }}</span>
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent>
          <DropdownMenuRadioGroup :model-value="locale" @update:model-value="choose">
            <DropdownMenuRadioItem
              v-for="code in LOCALE_CODES"
              :key="code"
              :value="code"
              :lang="LOCALES[code].tag"
            >
              {{ LOCALES[code].name }}
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      <DropdownMenuItem
        v-if="session.canViewAs"
        data-testid="view-as-open"
        @select="emit('viewAs')"
      >
        <EyeIcon />
        {{ t('shell.viewAs.open') }}
      </DropdownMenuItem>
      <DropdownMenuItem data-testid="my-details-open" @select="emit('details')">
        <IdCardIcon />
        {{ t('shell.details.title') }}
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem @select="emit('signOut')">
        <LogOutIcon />
        {{ t('shell.signOut') }}
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
</template>
