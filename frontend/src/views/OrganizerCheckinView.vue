<script setup>
import { onMounted, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import AppHeader from '../components/AppHeader.vue'
import { fetchMyActivities } from '../api/activity'
import { fetchRoster, previewCheckin, verifyCheckin } from '../api/organizer'
import {
  ORDER_STATUS_TAG,
  ORDER_STATUS_TEXT,
  TICKET_STATUS_TAG,
  TICKET_STATUS_TEXT,
  formatDateTime,
} from '../utils/format'

const activities = ref([])
const selectedActivityId = ref(null)
const rosterStatus = ref('')
const roster = ref([])
const loadingRoster = ref(false)

const ticketCode = ref('')
const preview = ref(null)
const previewing = ref(false)
const verifying = ref(false)

async function loadActivities() {
  try {
    const data = await fetchMyActivities()
    activities.value = data
    if (!selectedActivityId.value && data.length) {
      const approved = data.find((a) => a.status === 'APPROVED')
      selectedActivityId.value = (approved || data[0]).id
    }
  } catch {
    // 错误提示由拦截器处理
  }
}

async function loadRoster() {
  if (!selectedActivityId.value) {
    roster.value = []
    return
  }
  loadingRoster.value = true
  try {
    roster.value = await fetchRoster(selectedActivityId.value, rosterStatus.value)
  } catch {
    roster.value = []
  } finally {
    loadingRoster.value = false
  }
}

async function onPreview() {
  const code = ticketCode.value.trim()
  if (!code) {
    ElMessage.warning('请输入票码')
    return
  }
  previewing.value = true
  try {
    preview.value = await previewCheckin(code)
  } catch {
    preview.value = null
  } finally {
    previewing.value = false
  }
}

async function onVerify(codeArg) {
  const code = (codeArg || ticketCode.value).trim()
  if (!code) {
    ElMessage.warning('请输入票码')
    return
  }
  try {
    await ElMessageBox.confirm(`确认核销票码 ${code}？`, '核销确认', { type: 'warning' })
  } catch {
    return
  }
  verifying.value = true
  try {
    const result = await verifyCheckin(code)
    preview.value = result
    ElMessage.success(`核销成功（${result.username || '学生'}）`)
    await loadRoster()
  } catch {
    // 错误提示由拦截器处理
  } finally {
    verifying.value = false
  }
}

watch(selectedActivityId, async () => {
  preview.value = null
  ticketCode.value = ''
  await loadRoster()
})

watch(rosterStatus, loadRoster)

onMounted(async () => {
  await loadActivities()
  await loadRoster()
})
</script>

<template>
  <div class="page">
    <AppHeader />

    <main class="content">
      <div class="card">
        <h2>核销台</h2>

        <div class="toolbar">
          <span class="label">活动</span>
          <el-select v-model="selectedActivityId" placeholder="选择活动" style="width: 260px">
            <el-option v-for="a in activities" :key="a.id" :label="`${a.id} · ${a.title}`" :value="a.id" />
          </el-select>
          <span class="label">名单筛选</span>
          <el-select v-model="rosterStatus" style="width: 130px">
            <el-option label="全部" value="" />
            <el-option label="未核销 VALID" value="VALID" />
            <el-option label="已核销 USED" value="USED" />
            <el-option label="已作废 VOID" value="VOID" />
          </el-select>
        </div>

        <div class="verify-box">
          <el-input
            v-model="ticketCode"
            placeholder="输入或粘贴票码（TK...）"
            clearable
            style="flex: 1"
            @keyup.enter="onPreview"
          />
          <el-button :loading="previewing" @click="onPreview">校验</el-button>
          <el-button type="primary" :loading="verifying" @click="onVerify()">核销</el-button>
        </div>

        <el-alert
          v-if="preview"
          class="preview"
          :type="preview.ticketStatus === 'VALID' ? 'success' : 'warning'"
          :closable="false"
          show-icon
        >
          <template #title>
            票码 {{ preview.ticketCode }} ·
            {{ TICKET_STATUS_TEXT[preview.ticketStatus] || preview.ticketStatus }}
            · {{ preview.nickname }}（{{ preview.username }}）
            · 订单 {{ preview.orderNo }}（{{ ORDER_STATUS_TEXT[preview.orderStatus] || preview.orderStatus }}）
            <template v-if="preview.checkedAt"> · 核销时间 {{ formatDateTime(preview.checkedAt) }}</template>
          </template>
        </el-alert>

        <el-table v-loading="loadingRoster" :data="roster" empty-text="该活动暂无票">
          <el-table-column prop="ticketCode" label="票码" min-width="230" />
          <el-table-column label="票状态" width="90">
            <template #default="{ row }">
              <el-tag :type="TICKET_STATUS_TAG[row.ticketStatus]" effect="light" size="small">
                {{ TICKET_STATUS_TEXT[row.ticketStatus] || row.ticketStatus }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="订单状态" width="90">
            <template #default="{ row }">
              <el-tag :type="ORDER_STATUS_TAG[row.orderStatus]" effect="light" size="small">
                {{ ORDER_STATUS_TEXT[row.orderStatus] || row.orderStatus }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="学生" width="150">
            <template #default="{ row }">{{ row.nickname }}（{{ row.username }}）</template>
          </el-table-column>
          <el-table-column label="金额" width="90">
            <template #default="{ row }">¥{{ Number(row.amount).toFixed(2) }}</template>
          </el-table-column>
          <el-table-column label="核销时间" width="140">
            <template #default="{ row }">{{ row.checkedAt ? formatDateTime(row.checkedAt) : '-' }}</template>
          </el-table-column>
          <el-table-column label="操作" width="90">
            <template #default="{ row }">
              <el-button v-if="row.ticketStatus === 'VALID'" link type="primary" @click="onVerify(row.ticketCode)">
                核销
              </el-button>
              <span v-else class="sub">-</span>
            </template>
          </el-table-column>
        </el-table>
      </div>
    </main>
  </div>
</template>

<style scoped>
.page {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

.content {
  flex: 1;
  padding: 36px 28px;
  display: flex;
  justify-content: center;
}

.card {
  width: min(1120px, 100%);
  padding: 28px 32px;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 12px 30px rgba(15, 23, 42, 0.06);
  align-self: flex-start;
}

h2 {
  margin: 0 0 18px;
  font-size: 20px;
}

.toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}

.label {
  color: #64748b;
  font-size: 13px;
}

.verify-box {
  display: flex;
  gap: 10px;
  margin-bottom: 14px;
}

.preview {
  margin-bottom: 14px;
}

.sub {
  color: #94a3b8;
  font-size: 12px;
}
</style>
