import http from './http'

export const fetchRoster = (activityId, status) =>
  http.get(`/organizer/activities/${activityId}/roster`, {
    params: status ? { status } : {},
  })
export const previewCheckin = (ticketCode) =>
  http.get(`/organizer/checkins/${encodeURIComponent(ticketCode)}`)
export const verifyCheckin = (ticketCode) =>
  http.post('/organizer/checkins/verify', { ticketCode })

export const fetchOrganizerRefunds = (status) =>
  http.get('/organizer/refunds', { params: status ? { status } : {} })
export const approveOrganizerRefund = (id) => http.post(`/organizer/refunds/${id}/approve`)
export const rejectOrganizerRefund = (id) => http.post(`/organizer/refunds/${id}/reject`)

export const fetchAdminRefunds = (status) =>
  http.get('/admin/refunds', { params: status ? { status } : {} })
export const approveAdminRefund = (id) => http.post(`/admin/refunds/${id}/approve`)
export const rejectAdminRefund = (id) => http.post(`/admin/refunds/${id}/reject`)
