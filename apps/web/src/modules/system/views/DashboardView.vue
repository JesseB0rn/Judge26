<script setup lang="ts">
import { t } from '@/i18n'
import PageHeader from '@/shared/components/PageHeader.vue'
import DashboardStatus from '../components/DashboardStatus.vue'
import { useSessionStore } from '@/shared/auth/session'

/**
 * Home (E3-01, ANI-78): led by state, not by links. Today's events with their rounds and the
 * next gate, a judge's next game, sheets waiting; the navigation above holds the ways in.
 */
const session = useSessionStore()
</script>

<template>
  <PageHeader
    :title="
      session.user?.name
        ? t('system.dashboard.welcomeName', { name: session.user.name })
        : t('system.dashboard.welcome')
    "
  />
  <DashboardStatus />
</template>
