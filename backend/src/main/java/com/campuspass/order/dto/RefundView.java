package com.campuspass.order.dto;

import java.time.LocalDateTime;

public record RefundView(
        Long id,
        Long orderId,
        Long activityId,
        Long userId,
        String status,
        Long reviewedBy,
        LocalDateTime reviewedAt,
        LocalDateTime createdAt
) {
}
