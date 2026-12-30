package com.campuspass.order.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;

public record StudentOrderView(
        Long id,
        String orderNo,
        Long activityId,
        String activityTitle,
        LocalDateTime activityStartTime,
        String activityLocation,
        Long ticketTypeId,
        String ticketTypeName,
        BigDecimal amount,
        String status,
        LocalDateTime createdAt,
        String ticketCode,
        String ticketStatus,
        Long refundRequestId,
        String refundStatus
) {
}
