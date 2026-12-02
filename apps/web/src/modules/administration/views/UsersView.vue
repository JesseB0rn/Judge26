<script setup lang="ts">
import { t } from '@/i18n'
import { computed, onMounted, ref } from 'vue'
import { watchDebounced } from '@vueuse/core'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableEmpty,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import SortableTableHead from '@/shared/components/SortableTableHead.vue'
import PageHeader from '@/shared/components/PageHeader.vue'
import { useSessionStore } from '@/shared/auth/session'
import { useLoader, useSubmit } from '@/shared/composables/useSubmit'
import { useSort } from '@/shared/composables/useSort'
import { ROLE_LABELS, type RoleAssignmentRecord } from '@/shared/types/records'
import { assignRole, listRoleAssignments, listUsers, removeRole, type AdminUser } from '../api'

const session = useSessionStore()
const search = ref('')

const { data, loading, error, load } = useLoader(async () => {
  const users = await listUsers(search.value)
  const roles = await listRoleAssignments({ users: users.items.map((u) => u.id) })
  return { users: users.items, total: users.total, roles }
})

const rolesByUser = computed(() => {
  const map = new Map<string, RoleAssignmentRecord[]>()
  for (const r of data.value?.roles ?? []) map.set(r.user, [...(map.get(r.user) ?? []), r])
  return map
})
const adminAssignment = (user: AdminUser) =>
  rolesByUser.value.get(user.id)?.find((r) => r.role === 'admin')

// Sorts the loaded page of users; the search narrows the list on the server.
const { sorted, toggle, directionOf } = useSort(() => data.value?.users, {
  name: (user) => user.name,
  email: (user) => user.email,
  roles: (user) =>
    (rolesByUser.value.get(user.id) ?? [])
      .map((r) => ROLE_LABELS[r.role])
      .sort()
      .join(', '),
})

const toggleAdmin = useSubmit(async (user: AdminUser) => {
  const existing = adminAssignment(user)
  if (existing) await removeRole(existing.id)
  else await assignRole(user.id, 'admin')
  await load()
})

watchDebounced(search, load, { debounce: 300 })
onMounted(load)
</script>

<template>
  <PageHeader :title="t('shell.nav.users')" :description="t('administration.users.description')" />
  <Input
    v-model="search"
    type="search"
    :placeholder="t('administration.users.searchPlaceholder')"
    class="mb-4 max-w-sm"
    :aria-label="t('administration.users.search')"
  />
  <ErrorAlert :error="error ?? toggleAdmin.error.value" />
  <Table data-testid="users">
    <TableHeader>
      <TableRow>
        <SortableTableHead :direction="directionOf('name')" @toggle="toggle('name')">
          {{ t('common.name') }}
        </SortableTableHead>
        <!-- D4-07 (ANI-36): phones show email and roles under the name. -->
        <SortableTableHead
          class="hidden sm:table-cell"
          :direction="directionOf('email')"
          @toggle="toggle('email')"
        >
          {{ t('auth.email') }}
        </SortableTableHead>
        <SortableTableHead
          class="hidden sm:table-cell"
          :direction="directionOf('roles')"
          @toggle="toggle('roles')"
        >
          {{ t('administration.users.roles') }}
        </SortableTableHead>
        <TableHead class="w-0"
          ><span class="sr-only">{{ t('common.actions') }}</span></TableHead
        >
      </TableRow>
    </TableHeader>
    <TableBody>
      <TableRow v-for="user in sorted" :key="user.id">
        <TableCell class="whitespace-normal">
          {{ user.name || '–' }}
          <span class="block text-xs break-all text-muted-foreground sm:hidden">{{
            user.email
          }}</span>
          <span class="mt-1 flex flex-wrap gap-1 sm:hidden">
            <Badge v-for="r in rolesByUser.get(user.id)" :key="r.id" variant="secondary">
              {{ ROLE_LABELS[r.role] }}
            </Badge>
          </span>
        </TableCell>
        <TableCell class="hidden sm:table-cell">
          {{ user.email }}
          <Badge v-if="!user.verified" variant="outline">{{
            t('administration.users.unverified')
          }}</Badge>
        </TableCell>
        <TableCell class="hidden flex-wrap gap-1 sm:flex">
          <Badge v-for="r in rolesByUser.get(user.id)" :key="r.id" variant="secondary">
            {{ ROLE_LABELS[r.role] }}
          </Badge>
        </TableCell>
        <TableCell>
          <Button
            v-if="user.id !== session.user?.id"
            size="sm"
            variant="outline"
            :disabled="toggleAdmin.pending.value"
            @click="toggleAdmin.run(user)"
          >
            {{
              adminAssignment(user)
                ? t('administration.users.removeAdmin')
                : t('administration.users.makeAdmin')
            }}
          </Button>
        </TableCell>
      </TableRow>
      <TableEmpty v-if="!loading && !data?.users.length" :colspan="4">{{
        t('administration.users.empty')
      }}</TableEmpty>
    </TableBody>
  </Table>
  <p v-if="data && data.total > data.users.length" class="mt-2 text-sm text-muted-foreground">
    {{ t('administration.users.truncated', { shown: data.users.length, total: data.total }) }}
  </p>
</template>
