export const STATUS_TEXT = {
  DRAFT: '草稿',
  PENDING: '待审核',
  APPROVED: '已通过',
  REJECTED: '已驳回',
}

export const STATUS_TAG = {
  DRAFT: 'info',
  PENDING: 'warning',
  APPROVED: 'success',
  REJECTED: 'danger',
}

export const ORDER_STATUS_TEXT = {
  PENDING_PAY: '待支付',
  PAID: '已支付',
  CANCELLED: '已取消',
  REFUNDED: '已退款',
}

export const ORDER_STATUS_TAG = {
  PENDING_PAY: 'warning',
  PAID: 'success',
  CANCELLED: 'info',
  REFUNDED: 'danger',
}

export const TICKET_STATUS_TEXT = {
  VALID: '有效',
  USED: '已核销',
  VOID: '已作废',
}

export const TICKET_STATUS_TAG = {
  VALID: 'success',
  USED: 'primary',
  VOID: 'info',
}

export const REFUND_STATUS_TEXT = {
  PENDING: '待审核',
  APPROVED: '已通过',
  REJECTED: '已驳回',
}

export const REFUND_STATUS_TAG = {
  PENDING: 'warning',
  APPROVED: 'success',
  REJECTED: 'danger',
}

export const GROUP_TEXT = {
  UPCOMING: '待参加',
  ATTENDED: '已参加',
  EXPIRED: '已失效',
}

export const GROUP_TAG = {
  UPCOMING: 'primary',
  ATTENDED: 'success',
  EXPIRED: 'info',
}

export function formatDateTime(value) {
  return value ? value.replace('T', ' ').slice(0, 16) : '-'
}

export function homeRoute(user) {
  const roles = user?.roles || []
  if (roles.includes('ADMIN')) return 'admin-activities'
  if (roles.includes('ORGANIZER')) return 'organizer-activities'
  return 'activities'
}
