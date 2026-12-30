import http from './http'

export const fetchMyOrders = (params) => http.get('/student/orders', { params })
export const fetchStudentActivities = (params) => http.get('/student/activities', { params })
export const createOrder = (ticketTypeId, idemKey) =>
  http.post(
    '/student/orders',
    { ticketTypeId },
    idemKey ? { headers: { 'Idempotency-Key': idemKey } } : undefined,
  )
export const payOrder = (orderId, idemKey) =>
  http.post(
    `/student/orders/${orderId}/pay`,
    undefined,
    idemKey ? { headers: { 'Idempotency-Key': idemKey } } : undefined,
  )
export const cancelOrder = (orderId) => http.post(`/student/orders/${orderId}/cancel`)
export const applyRefund = (orderId) => http.post(`/student/orders/${orderId}/refund`)
