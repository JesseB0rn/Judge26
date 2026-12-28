<script setup lang="ts">
import { t } from '@/i18n'
import { computed, markRaw, onBeforeUnmount, ref, watch } from 'vue'
import { FilesIcon, FolderOpenIcon } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { errorDetails, toAppError } from '@/shared/api/errors'
import type { CategoryRecord, TeamRecord } from '@/shared/types/records'
import {
  DOCUMENT_ACCEPT,
  PURPOSE_LIMITS,
  uploadTeamDocument,
  type DocumentPurpose,
} from '../documents'
import {
  fileProblem,
  guessPurpose,
  importTitle,
  isAttached,
  isSystemFile,
  matchTeam,
  type ExistingDocument,
} from '../import/documents'

/**
 * Attaches many files to the teams of an event at once (M1-14). Teams are proposed from folder
 * and file names; the manager reviews them, then the files are uploaded one after the other.
 */
const props = defineProps<{
  categories: CategoryRecord[]
  teams: TeamRecord[]
  /** Documents the teams already have, to leave them out when an import is repeated. */
  existing: ExistingDocument[]
}>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ imported: [count: number] }>()

interface Row {
  path: string
  file: File
  team: string
  purpose: DocumentPurpose
  include: boolean
  state: 'waiting' | 'uploading' | 'done' | 'failed'
  error: string
}

const ACCEPT = `${DOCUMENT_ACCEPT},${PURPOSE_LIMITS.video.accept}`

const rows = ref<Row[]>([])
const pending = ref(false)
const stopped = ref(false)
const progress = ref({ done: 0, total: 0 })
const filesInput = ref<HTMLInputElement>()
const folderInput = ref<HTMLInputElement>()

const categoryById = computed(() => new Map(props.categories.map((c) => [c.id, c])))
const teamById = computed(() => new Map(props.teams.map((team) => [team.id, team])))

function isJudged(teamId: string) {
  const team = teamById.value.get(teamId)
  return !!team && categoryById.value.get(team.category)?.format === 'judged'
}

function teamLabel(team: TeamRecord) {
  const code = categoryById.value.get(team.category)?.code
  return code ? `${team.name} (${code})` : team.name
}

/** After the team is proposed or chosen: the kinds it allows, and not the same document twice. */
function setTeam(row: Row, teamId: string) {
  row.team = teamId
  row.purpose = guessPurpose(row.file.name, isJudged(teamId))
  row.include = !!teamId && !isAttached(props.existing, teamId, row.file.name)
}

function problem(row: Row): string {
  const reason = fileProblem(row.file, row.purpose)
  if (reason === 'size') {
    return t('teams.documents.tooLarge', { max: PURPOSE_LIMITS[row.purpose].maxMb })
  }
  // Before a team is chosen, a video may still turn out to be allowed.
  if (reason === 'type' && (row.team || fileProblem(row.file, 'video') === 'type')) {
    return t('teams.documentImport.wrongType')
  }
  return ''
}

const ready = computed(() =>
  rows.value.filter((r) => r.include && r.team && r.state !== 'done' && !problem(r)),
)
const unassigned = computed(() => rows.value.filter((r) => !r.team).length)

function addFiles(event: Event) {
  const input = event.target as HTMLInputElement
  const known = new Set(rows.value.map((r) => r.path))
  for (const file of input.files ?? []) {
    const path = file.webkitRelativePath || file.name
    if (known.has(path) || isSystemFile(path)) continue
    known.add(path)
    const row: Row = {
      path,
      file: markRaw(file),
      team: '',
      purpose: 'other',
      include: false,
      state: 'waiting',
      error: '',
    }
    setTeam(row, matchTeam(path, props.teams, props.categories)?.id ?? '')
    rows.value.push(row)
  }
  // The same folder can be chosen again, e.g. after adding a file to it.
  input.value = ''
}

/** One request per file: large files do not fit into one batch, and one failure spares the rest. */
async function run() {
  const queue = [...ready.value]
  if (pending.value || !queue.length) return
  pending.value = true
  stopped.value = false
  progress.value = { done: 0, total: queue.length }
  let imported = 0
  for (const row of queue) {
    if (stopped.value) break
    row.state = 'uploading'
    row.error = ''
    try {
      await uploadTeamDocument(row.team, importTitle(row.file.name), row.file, row.purpose)
      row.state = 'done'
      imported++
    } catch (e) {
      const error = toAppError(e)
      row.state = 'failed'
      row.error = errorDetails(error).join(' ') || error.message
    }
    progress.value.done++
  }
  pending.value = false
  if (imported) emit('imported', imported)
  if (imported === queue.length) open.value = false
}

/** Closing would hide a running upload; it is stopped first. */
function onOpenChange(value: boolean) {
  if (!pending.value) open.value = value
}

watch(open, (isOpen) => {
  if (isOpen) rows.value = []
})
onBeforeUnmount(() => (stopped.value = true))
</script>

<template>
  <Dialog :open="open" @update:open="onOpenChange">
    <DialogContent class="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
      <DialogHeader>
        <DialogTitle>{{ t('teams.documentImport.title') }}</DialogTitle>
        <DialogDescription>{{ t('teams.documentImport.description') }}</DialogDescription>
      </DialogHeader>

      <div class="flex min-w-0 flex-col gap-4">
        <div class="flex flex-wrap gap-2">
          <Button variant="outline" :disabled="pending" @click="folderInput?.click()">
            <FolderOpenIcon /> {{ t('teams.documentImport.chooseFolder') }}
          </Button>
          <Button variant="outline" :disabled="pending" @click="filesInput?.click()">
            <FilesIcon /> {{ t('teams.documentImport.chooseFiles') }}
          </Button>
          <input
            ref="folderInput"
            type="file"
            webkitdirectory
            multiple
            hidden
            data-testid="document-import-folder"
            @change="addFiles"
          />
          <input
            ref="filesInput"
            type="file"
            multiple
            hidden
            :accept="ACCEPT"
            data-testid="document-import-files"
            @change="addFiles"
          />
        </div>

        <template v-if="rows.length">
          <p class="text-sm" role="status" data-testid="document-import-summary">
            {{
              pending
                ? t('teams.documentImport.progress', progress)
                : t('teams.documentImport.summary', {
                    ready: ready.length,
                    total: rows.length,
                    unassigned,
                  })
            }}
          </p>
          <Table data-testid="document-import-rows">
            <TableHeader>
              <TableRow>
                <TableHead class="w-8"
                  ><span class="sr-only">{{ t('teams.documentImport.include') }}</span></TableHead
                >
                <TableHead>{{ t('teams.documentImport.file') }}</TableHead>
                <TableHead>{{ t('teams.team') }}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow v-for="row in rows" :key="row.path" :data-file="row.path">
                <TableCell>
                  <input
                    v-model="row.include"
                    type="checkbox"
                    class="size-4 accent-primary"
                    :aria-label="t('teams.documentImport.includeFile', { file: row.path })"
                    :disabled="pending || row.state === 'done' || !row.team || !!problem(row)"
                  />
                </TableCell>
                <TableCell class="whitespace-normal">
                  <span class="break-all">{{ row.path }}</span>
                  <span
                    v-if="row.error || problem(row)"
                    class="block text-xs text-destructive"
                    data-testid="document-import-problem"
                    >{{ row.error || problem(row) }}</span
                  >
                  <span
                    v-else-if="row.state === 'uploading' || row.state === 'done'"
                    class="block text-xs text-muted-foreground"
                    >{{ t(`teams.documentImport.${row.state}`) }}</span
                  >
                  <span
                    v-else-if="row.team && isAttached(existing, row.team, row.file.name)"
                    class="block text-xs text-muted-foreground"
                    >{{ t('teams.documentImport.attached') }}</span
                  >
                </TableCell>
                <TableCell>
                  <div class="flex flex-col gap-1.5">
                    <NativeSelect
                      class="w-56"
                      :model-value="row.team"
                      :aria-label="t('teams.documentImport.teamOf', { file: row.path })"
                      :disabled="pending || row.state === 'done'"
                      @update:model-value="setTeam(row, String($event))"
                    >
                      <NativeSelectOption value="">{{
                        t('teams.documentImport.noTeam')
                      }}</NativeSelectOption>
                      <NativeSelectOption v-for="team in teams" :key="team.id" :value="team.id">{{
                        teamLabel(team)
                      }}</NativeSelectOption>
                    </NativeSelect>
                    <NativeSelect
                      v-if="isJudged(row.team)"
                      v-model="row.purpose"
                      class="w-56"
                      :aria-label="t('teams.documentImport.kindOf', { file: row.path })"
                      :disabled="pending || row.state === 'done'"
                    >
                      <NativeSelectOption
                        v-for="k in ['report', 'video', 'other'] as const"
                        :key="k"
                        :value="k"
                        >{{ t(`judged.documents.kinds.${k}`) }}</NativeSelectOption
                      >
                    </NativeSelect>
                  </div>
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </template>
      </div>

      <DialogFooter>
        <Button v-if="pending" variant="outline" :disabled="stopped" @click="stopped = true">
          {{ t('teams.documentImport.stop') }}
        </Button>
        <Button v-else variant="outline" @click="open = false">{{ t('common.cancel') }}</Button>
        <Button :disabled="!ready.length || pending" @click="run">
          {{ t('teams.documentImport.submit', ready.length) }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
