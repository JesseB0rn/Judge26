<script setup lang="ts">
import { t } from '@/i18n'
import { computed, onMounted, ref } from 'vue'
import {
  DownloadIcon,
  ExternalLinkIcon,
  FileIcon,
  FileTextIcon,
  ImageIcon,
  Trash2Icon,
  UploadIcon,
} from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import { useFileToken } from '@/shared/composables/useFileToken'
import { useLoader, useSubmit } from '@/shared/composables/useSubmit'
import { formatDateTime } from '@/shared/format'
import type { TeamDocumentRecord } from '@/shared/types/records'
import {
  defaultTitle,
  deleteTeamDocument,
  documentKind,
  isLate,
  PURPOSE_LIMITS,
  type DocumentPurpose,
  documentUrl,
  listTeamDocuments,
  uploadTeamDocument,
} from '../documents'
import { confirmAction } from '@/shared/confirm'

/**
 * Documents of a team (M1-13): managers upload and delete them; event staff
 * open and download them.
 */
const props = defineProps<{
  teamId: string
  editable: boolean
  /** M13-10: a Future Innovators team: report and video, due by the category's date. */
  judged?: boolean
  due?: string
}>()
const purpose = ref<DocumentPurpose>('other')
const limit = computed(() => PURPOSE_LIMITS[purpose.value])

const { token } = useFileToken()
const { data, loading, error, load } = useLoader(() => listTeamDocuments([props.teamId]))
const docs = computed(() => data.value ?? [])

const file = ref<File | null>(null)
const title = ref('')
const input = ref<HTMLInputElement>()
const sizeError = ref('')

function onFile(event: Event) {
  const picked = (event.target as HTMLInputElement).files?.[0] ?? null
  sizeError.value =
    picked && picked.size > limit.value.maxMb * 1024 * 1024
      ? t('teams.documents.tooLarge', { max: limit.value.maxMb })
      : ''
  file.value = sizeError.value ? null : picked
  if (picked && !title.value) title.value = defaultTitle(picked.name)
}

const upload = useSubmit(
  async () => {
    if (!file.value) return
    await uploadTeamDocument(props.teamId, title.value.trim(), file.value, purpose.value)
    file.value = null
    title.value = ''
    if (input.value) input.value.value = ''
    await load()
  },
  { success: () => t('teams.documents.uploaded') },
)

const remove = useSubmit(
  async (doc: TeamDocumentRecord) => {
    if (
      !(await confirmAction({
        title: t('common.confirmDeleteItem', { item: doc.title }),
        confirmLabel: t('common.deleteItem', { item: doc.title }),
        destructive: true,
      }))
    )
      return
    await deleteTeamDocument(doc.id)
    await load()
  },
  { success: () => t('teams.documents.deleted') },
)

const icons = { image: ImageIcon, pdf: FileTextIcon, other: FileIcon }

onMounted(load)
</script>

<template>
  <Card id="documents" class="max-w-3xl scroll-mt-4" data-testid="team-documents">
    <CardHeader>
      <CardTitle>{{ t('teams.documents.title') }}</CardTitle>
      <CardDescription>{{ t('teams.documents.visibility') }}</CardDescription>
      <p v-if="judged && due" class="text-sm font-medium" data-testid="documents-due">
        {{ t('judged.documents.due', { date: formatDateTime(due) }) }}
      </p>
    </CardHeader>
    <CardContent class="flex flex-col gap-4">
      <ErrorAlert :error="error ?? remove.error.value" />

      <ul v-if="docs.length" class="flex flex-col divide-y rounded-lg border">
        <li
          v-for="doc in docs"
          :key="doc.id"
          class="flex items-center gap-3 px-3 py-2"
          :data-document="doc.title"
        >
          <component
            :is="icons[documentKind(doc.file)]"
            class="size-5 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <span class="min-w-0 flex-1">
            <a
              :href="documentUrl(doc, token)"
              target="_blank"
              rel="noopener"
              class="block truncate font-medium hover:underline"
              >{{ doc.title }}</a
            >
            <span class="block truncate text-xs text-muted-foreground"
              ><template v-if="doc.kind === 'report' || doc.kind === 'video'"
                >{{ t(`judged.documents.kinds.${doc.kind}`) }} · </template
              >{{ doc.file }} · {{ formatDateTime(doc.created)
              }}<span v-if="isLate(doc, due)" class="text-destructive" data-testid="document-late">
                · {{ t('judged.documents.late') }}</span
              ></span
            >
          </span>
          <Button as-child size="icon" variant="ghost">
            <a
              :href="documentUrl(doc, token)"
              target="_blank"
              rel="noopener"
              :aria-label="t('common.openItem', { item: doc.title })"
              ><ExternalLinkIcon
            /></a>
          </Button>
          <Button as-child size="icon" variant="ghost">
            <a
              :href="documentUrl(doc, token, true)"
              :aria-label="t('common.downloadItem', { item: doc.title })"
              ><DownloadIcon
            /></a>
          </Button>
          <Button
            v-if="editable"
            size="icon"
            variant="ghost"
            :aria-label="t('common.deleteItem', { item: doc.title })"
            :disabled="remove.pending.value"
            @click="remove.run(doc)"
          >
            <Trash2Icon />
          </Button>
        </li>
      </ul>
      <p
        v-else-if="!loading"
        class="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground"
      >
        {{ t('teams.documents.empty') }}
      </p>

      <form
        v-if="editable"
        class="flex flex-col gap-3 sm:flex-row sm:items-end"
        data-testid="document-upload"
        @submit.prevent="upload.run()"
      >
        <div v-if="judged" class="flex flex-col gap-1.5">
          <Label for="document-kind">{{ t('judged.documents.kind') }}</Label>
          <NativeSelect
            id="document-kind"
            v-model="purpose"
            data-testid="document-kind"
            @update:model-value="file = null"
          >
            <NativeSelectOption
              v-for="k in ['report', 'video', 'other'] as const"
              :key="k"
              :value="k"
              >{{ t(`judged.documents.kinds.${k}`) }}</NativeSelectOption
            >
          </NativeSelect>
        </div>
        <div class="flex min-w-0 flex-1 flex-col gap-1.5">
          <Label for="document-file">{{ t('teams.documents.file', { max: limit.maxMb }) }}</Label>
          <input
            id="document-file"
            ref="input"
            type="file"
            :accept="limit.accept"
            class="text-sm file:mr-3 file:rounded-md file:border file:bg-background file:px-3 file:py-1.5 file:text-sm file:font-medium pointer-coarse:min-h-11 pointer-coarse:file:min-h-11"
            required
            @change="onFile"
          />
        </div>
        <div class="flex min-w-0 flex-1 flex-col gap-1.5">
          <Label for="document-title">{{ t('common.title') }}</Label>
          <Input id="document-title" v-model="title" required maxlength="100" />
        </div>
        <Button type="submit" :disabled="!file || !title.trim() || upload.pending.value">
          <UploadIcon /> {{ t('teams.documents.upload') }}
        </Button>
      </form>
      <p v-if="sizeError" class="text-sm text-destructive" role="alert">{{ sizeError }}</p>
      <ErrorAlert :error="upload.error.value" />
    </CardContent>
  </Card>
</template>
