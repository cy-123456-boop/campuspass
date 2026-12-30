package com.campuspass.order.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;

public record OrderView(
        Long id,
        String orderNo,
        Long activityId,
        Long ticketTypeId,
        BigDecimal amount,
        String status,
        LocalDateTime createdAt
) {
}
