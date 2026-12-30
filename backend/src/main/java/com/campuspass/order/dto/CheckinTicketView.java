package com.campuspass.order.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;

public record CheckinTicketView(
        Long ticketId,
        String ticketCode,
        String ticketStatus,
        Long orderId,
        String orderNo,
        String orderStatus,
        Long ticketTypeId,
        BigDecimal amount,
        Long userId,
        String username,
        String nickname,
        LocalDateTime checkedAt
) {
}
