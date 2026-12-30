<script setup>
import { onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import AppHeader from '../components/AppHeader.vue'
import { createActivity, fetchMyActivities, submitActivity, updateActivity } from '../api/activity'
import { STATUS_TAG, STATUS_TEXT, formatDateTime } from '../utils/format'

const loading = ref(false)
const list = ref([])

const dialogVisible = ref(false)
const creating = ref(false)
const editingId = ref(null)
const form = reactive({
  title: '',
  description: '',
  location: '',
  startTime: '',
  endTime: '',
  ticketTypes: [{ name: '普通票', price: 0, stock: 100 }],
})

async function load() {
  loading.value = true
  try {
    list.value = await fetchMyActivities()
  } catch {
    // 错误提示由 axios 拦截器统一处理
  } finally {
    loading.value = false
  }
}

function toInputTime(value) {
  return (value || '').replace('T', ' ').slice(0, 19)
}

function openCreate() {
  editingId.value = null
  form.title = ''
  form.description = ''
  form.location = ''
  form.startTime = ''
  form.endTime = ''
  form.ticketTypes = [{ name: '普通票', price: 0, stock: 100 }]
  dialogVisible.value = true
}

function openEdit(row) {
  editingId.value = row.id
  form.title = row.title
  form.description = row.description || ''
  form.location = row.location
  form.startTime = toInputTime(row.startTime)
  form.endTime = toInputTime(row.endTime)
  form.ticketTypes = (row.ticketTypes || []).map((t) => ({ name: t.name, price: t.price, stock: t.stock }))
  if (form.ticketTypes.length === 0) {
    form.ticketTypes = [{ name: '普通票', price: 0, stock: 100 }]
  }
  dialogVisible.value = true
}

function addTicketType() {
  form.ticketTypes.push({ name: '', price: 0, stock: 0 })
}

function removeTicketType(index) {
  form.ticketTypes.splice(index, 1)
}

async function onCreate() {
  if (
    !form.title.trim() ||
    !form.location.trim() ||
    !form.startTime ||
    !form.endTime ||
    form.ticketTypes.length === 0
  ) {
    ElMessage.warning('请填写标题、地点、起止时间，并至少保留一个票种')
    return
  }
  creating.value = true
  try {
    const payload = {
      title: form.title,
      description: form.description,
      location: form.location,
      startTime: form.startTime.replace(' ', 'T'),
      endTime: form.endTime.replace(' ', 'T'),
      ticketTypes: form.ticketTypes.map((t) => ({
        name: t.name,
        price: t.price,
        stock: t.stock,
      })),
    }
    if (editingId.value) {
      await updateActivity(editingId.value, payload)
      ElMessage.success('已保存修改')
    } else {
      await createActivity(payload)
      ElMessage.success('已创建草稿')
    }
    dialogVisible.value = false
    await load()
  } catch {
    // 后端校验失败时保持弹窗，错误由拦截器提示
  } finally {
    creating.value = false
  }
}

async function onSubmit(row) {
  const isResubmit = row.status === 'REJECTED'
  try {
    await ElMessageBox.confirm(
      `确认把「${row.title}」${isResubmit ? '重新提交审核' : '提交审核'}？`,
      isResubmit ? '重新提交审核' : '提交审核',
      { type: 'warning' },
    )
  } catch {
    return
  }
  try {
    await submitActivity(row.id)
    ElMessage.success(isResubmit ? '已重新提交审核' : '已提交审核')
    await load()
  } catch {
    // 错误提示由拦截器处理
  }
}

onMounted(load)
</script>

<template>
  <div class="page">
    <AppHeader />

    <main class="content">
      <div class="card">
        <div class="head">
          <h2>我的活动</h2>
          <el-button type="primary" @click="openCreate">新建活动</el-button>
        </div>

        <el-table v-loading="loading" :data="list" empty-text="还没有活动，点右上角新建一个">
          <el-table-column prop="id" label="ID" width="60" />
          <el-table-column prop="title" label="标题" min-width="150" />
          <el-table-column prop="location" label="地点" min-width="120" />
          <el-table-column label="开始时间" width="150">
            <template #default="{ row }">{{ formatDateTime(row.startTime) }}</template>
          </el-table-column>
          <el-table-column label="状态" width="90">
            <template #default="{ row }">
              <el-tag :type="STATUS_TAG[row.status]" effect="light">
                {{ STATUS_TEXT[row.status] || row.status }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="驳回原因" min-width="140">
            <template #default="{ row }">{{ row.rejectReason || '-' }}</template>
          </el-table-column>
          <el-table-column label="操作" width="180">
            <template #default="{ row }">
              <el-button
                v-if="row.status === 'DRAFT' || row.status === 'REJECTED'"
                link
                type="primary"
                @click="openEdit(row)"
              >
                编辑
              </el-button>
              <el-button
                v-if="row.status === 'DRAFT'"
                link
                type="primary"
                @click="onSubmit(row)"
              >
                提交审核
              </el-button>
              <el-button
                v-if="row.status === 'REJECTED'"
                link
                type="warning"
                @click="onSubmit(row)"
              >
                重新提交
              </el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>
    </main>

    <el-dialog v-model="dialogVisible" :title="editingId ? '编辑活动' : '新建活动'" width="620px">
      <el-form label-width="80px">
        <el-form-item label="标题">
          <el-input v-model="form.title" maxlength="100" placeholder="活动标题" />
        </el-form-item>
        <el-form-item label="地点">
          <el-input v-model="form.location" maxlength="200" placeholder="活动地点" />
        </el-form-item>
        <el-form-item label="开始时间">
          <el-date-picker
            v-model="form.startTime"
            type="datetime"
            value-format="YYYY-MM-DD HH:mm:ss"
            format="YYYY-MM-DD HH:mm"
            placeholder="选择开始时间"
          />
        </el-form-item>
        <el-form-item label="结束时间">
          <el-date-picker
            v-model="form.endTime"
            type="datetime"
            value-format="YYYY-MM-DD HH:mm:ss"
            format="YYYY-MM-DD HH:mm"
            placeholder="选择结束时间"
          />
        </el-form-item>
        <el-form-item label="简介">
          <el-input
            v-model="form.description"
            type="textarea"
            :rows="3"
            maxlength="2000"
            placeholder="活动简介（可选）"
          />
        </el-form-item>
        <el-form-item label="票种">
          <div class="tickets">
            <div v-for="(t, index) in form.ticketTypes" :key="index" class="ticket-row">
              <el-input v-model="t.name" placeholder="票种名称" maxlength="50" />
              <el-input-number v-model="t.price" :min="0" :precision="2" :step="1" controls-position="right" />
              <el-input-number v-model="t.stock" :min="0" :precision="0" :step="10" controls-position="right" />
              <el-button
                link
                type="danger"
                :disabled="form.ticketTypes.length === 1"
                @click="removeTicketType(index)"
              >
                删除
              </el-button>
            </div>
            <el-button link type="primary" @click="addTicketType">+ 添加票种</el-button>
            <p class="ticket-hint">依次为：名称 / 价格 / 库存</p>
          </div>
        </el-form-item>
      </el-form>

      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="creating" @click="onCreate">
          {{ editingId ? '保存修改' : '创建草稿' }}
        </el-button>
      </template>
    </el-dialog>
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
  width: min(1040px, 100%);
  padding: 28px 32px;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 12px 30px rgba(15, 23, 42, 0.06);
  align-self: flex-start;
}

.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 18px;
}

h2 {
  margin: 0;
  font-size: 20px;
}

.tickets {
  width: 100%;
}

.ticket-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}

.ticket-row .el-input {
  width: 150px;
}

.ticket-hint {
  margin: 0;
  color: #94a3b8;
  font-size: 12px;
}
</style>
